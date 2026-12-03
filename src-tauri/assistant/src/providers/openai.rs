//! Chat Completions, for OpenAI, for services that offer a compatible connection (a company gateway
//! among them) and for Azure OpenAI (research.md R6).

use futures_util::future::BoxFuture;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;
use url::Url;

use super::sse::Events;
use super::{
    broken, join, not_understood, read_json, send, text_of, Attempt, Completion, Deltas, Failed,
    Link, Provider, Refusal, RemoteModel, Stop,
};
use crate::config::{self, Credential};
use crate::errors::{Code, Error, Result};
use crate::net::{Outgoing, Reply, Response};

/// The only words of the smallest request, which tests a model that no list can.
const CHECK_TEXT: &str = "Reply with the word OK.";
/// Enough for a model that thinks before it says OK.
const CHECK_ROOM: u32 = 1000;
/// Words by which a service says it does not take the reply format asked for.
const FORMAT_WORDS: [&str; 6] = [
    "response_format",
    "response format",
    "json_schema",
    "json_object",
    "structured output",
    "guided",
];

/// How the shape of the answer is asked for, strongest first.
#[derive(Clone, Copy)]
enum Format {
    Schema,
    Object,
    Unsaid,
}

pub struct OpenAi<'a> {
    link: Link<'a>,
    kind: config::Provider,
    api_version: Option<String>,
    credential: Credential,
    header_names: Vec<String>,
}

/// An Azure deployment's address, without its query.
pub(super) fn azure_path(base: &Url, deployment: &str) -> Url {
    join(
        base,
        &["openai", "deployments", deployment, "chat", "completions"],
    )
}

fn meaning(refusal: &Refusal) -> Error {
    let (code, kind) = (refusal.field("code"), refusal.field("type"));
    let no_money = kind == "insufficient_quota"
        || code == "insufficient_quota"
        || code == "credit_balance_exhausted"
        || code.ends_with("spend_limit_exceeded")
        || code.ends_with("usage_limit_exceeded");
    match refusal.status {
        429 if no_money => Error::new(Code::Billing),
        400 if code == "context_length_exceeded" => Error::new(Code::TooLarge),
        _ => refusal.error(),
    }
}

/// Whether a refusal is about the reply format, so that a weaker one may do.
fn rejects_format(refusal: &Refusal) -> bool {
    if !matches!(refusal.status, 400 | 422) {
        return false;
    }
    let said = refusal.body.to_string().to_lowercase();
    FORMAT_WORDS.iter().any(|word| said.contains(word))
}

fn stop(reason: &str, refused: bool) -> Stop {
    match reason {
        _ if refused => Stop::Refused,
        "stop" => Stop::Complete,
        "content_filter" => Stop::Refused,
        _ => Stop::CutOff,
    }
}

impl<'a> OpenAi<'a> {
    pub fn new(
        link: Link<'a>,
        kind: config::Provider,
        api_version: Option<String>,
        credential: Credential,
        header_names: Vec<String>,
    ) -> Self {
        Self {
            link,
            kind,
            api_version,
            credential,
            header_names,
        }
    }

    fn chat_url(&self, model: &str) -> Url {
        match self.kind {
            config::Provider::Azure => {
                let mut url = azure_path(&self.link.base, model);
                if let Some(version) = &self.api_version {
                    url.query_pairs_mut().append_pair("api-version", version);
                }
                url
            }
            config::Provider::OpenAi => join(&self.link.base, &["v1", "chat", "completions"]),
            _ => join(&self.link.base, &["chat", "completions"]),
        }
    }

    fn models_url(&self) -> Url {
        match self.kind {
            config::Provider::OpenAi => join(&self.link.base, &["v1", "models"]),
            _ => join(&self.link.base, &["models"]),
        }
    }

    /// Adds the key or token and the extra headers.
    fn request(&self, mut request: Outgoing) -> Result<Outgoing> {
        let secrets = &self.link.secrets;
        if self.credential != Credential::None {
            let key = secrets
                .credential
                .as_ref()
                .ok_or_else(|| Error::new(Code::NoKey))?
                .expose();
            request = match self.kind {
                config::Provider::Azure => request.secret_header("api-key", key)?,
                _ => request.secret_header("authorization", &format!("Bearer {key}"))?,
            };
        }
        for name in &self.header_names {
            let value = secrets
                .headers
                .get(name)
                .ok_or_else(|| Error::new(Code::NoKey))?;
            request = request.secret_header(name, value.expose())?;
        }
        Ok(request)
    }

    fn body(&self, model: &str, messages: Value, format: Value, room: u32, stream: bool) -> String {
        let mut body = json!({ "messages": messages, "stream": stream });
        // Azure takes the deployment from the address
        if self.kind != config::Provider::Azure {
            body["model"] = json!(model);
        }
        if !format.is_null() {
            body["response_format"] = format;
        }
        let limit = match self.kind {
            config::Provider::Compatible => "max_tokens",
            _ => "max_completion_tokens",
        };
        body[limit] = json!(room);
        text_of(&body)
    }

    async fn post(
        &self,
        model: &str,
        body: String,
        reply: Reply,
        cancel: &CancellationToken,
    ) -> std::result::Result<Response, Failed> {
        let request = self
            .request(Outgoing::post(self.chat_url(model), body.into_bytes()))?
            .header("content-type", "application/json")?;
        send(&self.link, request, reply, cancel).await
    }

    async fn get(
        &self,
        url: Url,
        cancel: &CancellationToken,
    ) -> std::result::Result<Value, Failed> {
        let request = self.request(Outgoing::get(url))?;
        let mut response = send(&self.link, request, Reply::Whole, cancel).await?;
        Ok(read_json(&mut response, cancel).await?)
    }

    async fn listed(&self, cancel: &CancellationToken) -> Result<Vec<RemoteModel>> {
        if self.kind == config::Provider::Azure {
            return Err(Error::because(
                Code::Invalid,
                "Azure gives no list: enter the model deployment name.",
            ));
        }
        let page = self
            .get(self.models_url(), cancel)
            .await
            .map_err(|failed| failed.read_as(meaning))?;
        Ok(page["data"]
            .as_array()
            .ok_or_else(not_understood)?
            .iter()
            .filter_map(|model| model["id"].as_str())
            .map(|id| RemoteModel {
                id: id.to_owned(),
                context_tokens: None,
            })
            .collect())
    }

    async fn smallest_request(&self, model: &str, cancel: &CancellationToken) -> Result<()> {
        let messages = json!([{ "role": "user", "content": CHECK_TEXT }]);
        let body = self.body(model, messages, Value::Null, CHECK_ROOM, false);
        let mut response = self
            .post(model, body, Reply::Whole, cancel)
            .await
            .map_err(|failed| failed.read_as(meaning))?;
        let reply = read_json(&mut response, cancel).await?;
        reply["choices"]
            .as_array()
            .map(|_| ())
            .ok_or_else(not_understood)
    }

    async fn checked(&self, model: &str, cancel: &CancellationToken) -> Result<()> {
        match self.kind {
            config::Provider::OpenAi => {
                let url = join(&self.models_url(), &[model]);
                let found = self
                    .get(url, cancel)
                    .await
                    .map_err(|failed| failed.read_as(meaning))?;
                found["id"].as_str().map(|_| ()).ok_or_else(not_understood)
            }
            config::Provider::Compatible => match self.get(self.models_url(), cancel).await {
                Ok(page)
                    if page["data"]
                        .as_array()
                        .is_some_and(|all| all.iter().any(|m| m["id"] == json!(model))) =>
                {
                    Ok(())
                }
                // no list, or a list without this model: only a request can tell
                Ok(_) => self.smallest_request(model, cancel).await,
                Err(Failed::Refused(refusal)) if matches!(refusal.status, 404 | 405) => {
                    self.smallest_request(model, cancel).await
                }
                Err(Failed::Error(error)) if error.code == Code::Service => {
                    self.smallest_request(model, cancel).await
                }
                Err(failed) => Err(failed.read_as(meaning)),
            },
            _ => self.smallest_request(model, cancel).await,
        }
    }

    async fn answer(
        &self,
        completion: Completion<'_>,
        bodies: &mut Vec<String>,
        deltas: Deltas<'_>,
        cancel: &CancellationToken,
    ) -> Result<Stop> {
        // a setting for proxies that break replies in pieces turns them off
        let stream = completion.stream && self.link.streaming;
        let formats: &[Format] = match self.kind {
            config::Provider::Compatible => &[Format::Schema, Format::Object, Format::Unsaid],
            _ => &[Format::Schema],
        };
        let reply = if stream {
            Reply::Streamed
        } else {
            Reply::Whole
        };
        for (number, format) in formats.iter().enumerate() {
            let format = match format {
                Format::Schema => json!({
                    "type": "json_schema",
                    "json_schema": {
                        "name": "answer",
                        "strict": true,
                        "schema": completion.schema,
                    },
                }),
                Format::Object => json!({ "type": "json_object" }),
                Format::Unsaid => Value::Null,
            };
            let messages = json!([
                { "role": "system", "content": completion.instructions },
                { "role": "user", "content": completion.data },
            ]);
            let body = self.body(
                completion.model,
                messages,
                format,
                completion.max_output,
                stream,
            );
            bodies.push(body.clone());
            match self.post(completion.model, body, reply, cancel).await {
                Ok(response) if stream => return streamed(response, deltas, cancel).await,
                Ok(response) => return whole(response, deltas, cancel).await,
                Err(Failed::Refused(refusal))
                    if number + 1 < formats.len() && rejects_format(&refusal) => {}
                // Azure refuses a question its content filter stops
                Err(Failed::Refused(refusal)) if refusal.field("code") == "content_filter" => {
                    return Ok(Stop::Refused)
                }
                Err(failed) => return Err(failed.read_as(meaning)),
            }
        }
        Err(Error::new(Code::Service))
    }
}

async fn whole(
    mut response: Response,
    deltas: Deltas<'_>,
    cancel: &CancellationToken,
) -> Result<Stop> {
    let reply = read_json(&mut response, cancel).await?;
    let choice = reply["choices"].get(0).ok_or_else(not_understood)?;
    let message = &choice["message"];
    if let Some(text) = message["content"].as_str().filter(|text| !text.is_empty()) {
        deltas(text);
    }
    let refused = message["refusal"]
        .as_str()
        .is_some_and(|text| !text.is_empty());
    Ok(stop(
        choice["finish_reason"].as_str().unwrap_or_default(),
        refused,
    ))
}

async fn streamed(
    response: Response,
    deltas: Deltas<'_>,
    cancel: &CancellationToken,
) -> Result<Stop> {
    let mut events = Events::new(response);
    let mut reason: Option<String> = None;
    let mut refused = false;
    while let Some(data) = events.next(cancel).await? {
        if data.trim() == "[DONE]" {
            break;
        }
        let event: Value = serde_json::from_str(&data).map_err(|_| broken())?;
        if !event["error"].is_null() {
            return Err(Error::new(match event["error"]["type"].as_str() {
                Some("insufficient_quota") => Code::Billing,
                Some("rate_limit_error") => Code::Rate,
                Some("server_error") => Code::Service,
                _ => Code::StreamBroken,
            }));
        }
        // a piece without choices carries only figures
        let Some(choice) = event["choices"].get(0) else {
            continue;
        };
        if let Some(text) = choice["delta"]["content"]
            .as_str()
            .filter(|text| !text.is_empty())
        {
            deltas(text);
        }
        refused |= choice["delta"]["refusal"]
            .as_str()
            .is_some_and(|text| !text.is_empty());
        if let Some(given) = choice["finish_reason"].as_str() {
            reason = Some(given.to_owned());
        }
    }
    // some services send no closing line; the reason for stopping is what shows the end
    match reason {
        Some(reason) => Ok(stop(&reason, refused)),
        None => Err(broken()),
    }
}

impl Provider for OpenAi<'_> {
    fn list_models<'a>(
        &'a self,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Result<Vec<RemoteModel>>> {
        Box::pin(self.listed(cancel))
    }

    fn check<'a>(
        &'a self,
        model: &'a str,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Result<()>> {
        Box::pin(self.checked(model, cancel))
    }

    fn complete<'a>(
        &'a self,
        completion: Completion<'a>,
        deltas: Deltas<'a>,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Attempt> {
        Box::pin(async move {
            let mut bodies = Vec::new();
            let result = self.answer(completion, &mut bodies, deltas, cancel).await;
            Attempt { bodies, result }
        })
    }
}
