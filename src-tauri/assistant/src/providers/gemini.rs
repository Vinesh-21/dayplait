//! Google Gemini (research.md R7). The key goes in a header, never in the address.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;
use url::Url;

use super::sse::Events;
use super::{
    broken, join, not_understood, read_json, send, text_of, Attempt, Completion, Deltas, Link,
    Provider, Refusal, RemoteModel, Stop,
};
use crate::errors::{Code, Error, Result};
use crate::net::{Outgoing, Reply};

const ANSWERS: &str = "generateContent";
/// More pages than any list of models has.
const MAX_PAGES: usize = 10;

pub struct Gemini<'a> {
    link: Link<'a>,
}

/// The name as it goes into an address: Google writes it with `models/` in front.
fn plain(model: &str) -> &str {
    model.strip_prefix("models/").unwrap_or(model)
}

fn meaning(refusal: &Refusal) -> Error {
    let bad_key = refusal.body["error"]["details"]
        .as_array()
        .is_some_and(|all| all.iter().any(|d| d["reason"] == json!("API_KEY_INVALID")));
    let said = refusal.field("message").to_lowercase();
    match (refusal.status, refusal.field("status")) {
        (400, _) if bad_key => Error::new(Code::Auth),
        (400, "FAILED_PRECONDITION") => Error::new(Code::Billing),
        (400, _) if said.contains("token") && said.contains("exceed") => Error::new(Code::TooLarge),
        _ => refusal.error(),
    }
}

fn answers(model: &Value) -> bool {
    model["supportedGenerationMethods"]
        .as_array()
        .is_some_and(|all| all.contains(&json!(ANSWERS)))
}

/// Passes on the text of one reply, or of one piece of it, and says how it ended if it did.
fn take(reply: &Value, deltas: &mut Deltas<'_>) -> Option<Stop> {
    if reply["promptFeedback"]["blockReason"].is_string() {
        return Some(Stop::Refused);
    }
    let candidate = reply["candidates"].get(0)?;
    if let Some(parts) = candidate["content"]["parts"].as_array() {
        let text: String = parts
            .iter()
            // thoughts are not part of the answer
            .filter(|part| part["thought"] != json!(true))
            .filter_map(|part| part["text"].as_str())
            .collect();
        if !text.is_empty() {
            deltas(&text);
        }
    }
    match candidate["finishReason"].as_str() {
        None | Some("FINISH_REASON_UNSPECIFIED") => None,
        Some("STOP") => Some(Stop::Complete),
        Some("MAX_TOKENS") => Some(Stop::CutOff),
        Some(_) => Some(Stop::Refused),
    }
}

impl<'a> Gemini<'a> {
    pub fn new(link: Link<'a>) -> Self {
        Self { link }
    }

    fn request(&self, request: Outgoing) -> Result<Outgoing> {
        let key = self
            .link
            .secrets
            .credential
            .as_ref()
            .ok_or_else(|| Error::new(Code::NoKey))?;
        request.secret_header("x-goog-api-key", key.expose())
    }

    async fn get(&self, url: Url, cancel: &CancellationToken) -> Result<Value> {
        let request = self.request(Outgoing::get(url))?;
        let mut response = send(&self.link, request, Reply::Whole, cancel)
            .await
            .map_err(|failed| failed.read_as(meaning))?;
        read_json(&mut response, cancel).await
    }

    async fn listed(&self, cancel: &CancellationToken) -> Result<Vec<RemoteModel>> {
        let mut found = Vec::new();
        let mut next: Option<String> = None;
        for _ in 0..MAX_PAGES {
            let mut url = join(&self.link.base, &["v1beta", "models"]);
            url.query_pairs_mut().append_pair("pageSize", "1000");
            if let Some(next) = &next {
                url.query_pairs_mut().append_pair("pageToken", next);
            }
            let page = self.get(url, cancel).await?;
            for model in page["models"].as_array().ok_or_else(not_understood)? {
                let Some(name) = model["name"].as_str() else {
                    continue;
                };
                if answers(model) {
                    found.push(RemoteModel {
                        id: plain(name).to_owned(),
                        context_tokens: model["inputTokenLimit"]
                            .as_u64()
                            .and_then(|n| u32::try_from(n).ok())
                            .filter(|&n| n > 0),
                    });
                }
            }
            next = page["nextPageToken"].as_str().map(str::to_owned);
            if next.is_none() {
                break;
            }
        }
        Ok(found)
    }

    async fn checked(&self, model: &str, cancel: &CancellationToken) -> Result<()> {
        let url = join(&self.link.base, &["v1beta", "models", plain(model)]);
        let found = self.get(url, cancel).await?;
        if found["name"].as_str().is_none() {
            return Err(not_understood());
        }
        if answers(&found) {
            Ok(())
        } else {
            Err(Error::because(
                Code::Invalid,
                "This model cannot answer in the form Dayplait needs.",
            ))
        }
    }

    async fn answer(
        &self,
        completion: Completion<'_>,
        bodies: &mut Vec<String>,
        mut deltas: Deltas<'_>,
        cancel: &CancellationToken,
    ) -> Result<Stop> {
        // a setting for proxies that break replies in pieces turns them off
        let stream = completion.stream && self.link.streaming;
        let body = text_of(&json!({
            "system_instruction": { "parts": [{ "text": completion.instructions }] },
            "contents": [{ "role": "user", "parts": [{ "text": completion.data }] }],
            "generationConfig": {
                "responseFormat": {
                    "text": { "mimeType": "APPLICATION_JSON", "schema": completion.schema },
                },
                "maxOutputTokens": completion.max_output,
            },
        }));
        bodies.push(body.clone());
        let method = if stream {
            "streamGenerateContent"
        } else {
            ANSWERS
        };
        let named = format!("{}:{method}", plain(completion.model));
        let mut url = join(&self.link.base, &["v1beta", "models", &named]);
        if stream {
            url.query_pairs_mut().append_pair("alt", "sse");
        }
        let request = self
            .request(Outgoing::post(url, body.into_bytes()))?
            .header("content-type", "application/json")?;
        let reply = if stream {
            Reply::Streamed
        } else {
            Reply::Whole
        };
        let mut response = send(&self.link, request, reply, cancel)
            .await
            .map_err(|failed| failed.read_as(meaning))?;

        if !stream {
            let reply = read_json(&mut response, cancel).await?;
            // a reply asked for whole has ended, whether or not it says why
            return match take(&reply, &mut deltas) {
                Some(stop) => Ok(stop),
                None if reply["candidates"].is_array() => Ok(Stop::CutOff),
                None => Err(not_understood()),
            };
        }

        let mut events = Events::new(response);
        let mut ended = None;
        while let Some(data) = events.next(cancel).await? {
            let event: Value = serde_json::from_str(&data).map_err(|_| broken())?;
            if !event["error"].is_null() {
                return Err(Error::new(match event["error"]["code"].as_u64() {
                    Some(429) => Code::Rate,
                    Some(500..=599) => Code::Service,
                    _ => Code::StreamBroken,
                }));
            }
            ended = take(&event, &mut deltas).or(ended);
        }
        ended.ok_or_else(broken)
    }
}

impl Provider for Gemini<'_> {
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
