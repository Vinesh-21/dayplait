//! Claude (research.md R5). A refusal is reported as one: no other model is asked in its place, so
//! the service's own fallback to another model is not requested.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

use futures_util::future::BoxFuture;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;
use url::Url;

use super::sse::Events;
use super::{
    broken, join, not_understood, read_json, send, text_of, Attempt, Completion, Deltas, Failed,
    Link, Provider, Refusal, RemoteModel, Stop,
};
use crate::errors::{Code, Error, Result};
use crate::net::{Outgoing, Reply};

const VERSION: &str = "2026-10-21";
/// More pages than any list of models has.
const MAX_PAGES: usize = 10;

pub struct Anthropic<'a> {
    link: Link<'a>,
    /// Whether each model accepts an effort setting.
    effort: &'a Mutex<HashMap<String, bool>>,
}

fn supports(model: &Value, ability: &str) -> bool {
    model["capabilities"][ability]["supported"] == json!(true)
}

fn meaning(refusal: &Refusal) -> Error {
    match (refusal.status, refusal.field("type")) {
        (_, "billing_error") => Error::new(Code::Billing),
        _ => refusal.error(),
    }
}

fn stop(reason: Option<&str>) -> Stop {
    match reason {
        Some("end_turn" | "stop_sequence") => Stop::Complete,
        Some("refusal") => Stop::Refused,
        _ => Stop::CutOff,
    }
}

impl<'a> Anthropic<'a> {
    pub fn new(link: Link<'a>, effort: &'a Mutex<HashMap<String, bool>>) -> Self {
        Self { link, effort }
    }

    fn request(&self, request: Outgoing) -> Result<Outgoing> {
        let key = self
            .link
            .secrets
            .credential
            .as_ref()
            .ok_or_else(|| Error::new(Code::NoKey))?;
        request
            .secret_header("x-api-key", key.expose())?
            .header("anthropic-version", VERSION)
    }

    async fn get(&self, url: Url, cancel: &CancellationToken) -> Result<Value> {
        let request = self.request(Outgoing::get(url))?;
        let mut response = send(&self.link, request, Reply::Whole, cancel)
            .await
            .map_err(|failed| failed.read_as(meaning))?;
        read_json(&mut response, cancel).await
    }

    fn remember(&self, name: &str, model: &Value) -> bool {
        let accepts = supports(model, "effort")
            && model["capabilities"]["effort"]["low"]["supported"] == json!(true);
        self.effort
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(name.to_owned(), accepts);
        accepts
    }

    /// What the service says about one model.
    async fn about(&self, name: &str, cancel: &CancellationToken) -> Result<Value> {
        let url = join(&self.link.base, &["v1", "models", name]);
        let model = self.get(url, cancel).await?;
        if model["id"].as_str().is_none() {
            return Err(not_understood());
        }
        self.remember(name, &model);
        Ok(model)
    }

    async fn accepts_effort(&self, name: &str, cancel: &CancellationToken) -> Result<bool> {
        let known = self
            .effort
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(name)
            .copied();
        match known {
            Some(accepts) => Ok(accepts),
            None => {
                let model = self.about(name, cancel).await?;
                Ok(self.remember(name, &model))
            }
        }
    }

    async fn listed(&self, cancel: &CancellationToken) -> Result<Vec<RemoteModel>> {
        let mut found = Vec::new();
        let mut after: Option<String> = None;
        for _ in 0..MAX_PAGES {
            let mut url = join(&self.link.base, &["v1", "models"]);
            url.query_pairs_mut().append_pair("limit", "1000");
            if let Some(after) = &after {
                url.query_pairs_mut().append_pair("after_id", after);
            }
            let page = self.get(url, cancel).await?;
            for model in page["data"].as_array().ok_or_else(not_understood)? {
                let Some(id) = model["id"].as_str() else {
                    continue;
                };
                // only a model that can answer in a given shape is of use
                if supports(model, "structured_outputs") {
                    self.remember(id, model);
                    found.push(RemoteModel {
                        id: id.to_owned(),
                        context_tokens: model["max_input_tokens"]
                            .as_u64()
                            .and_then(|n| u32::try_from(n).ok())
                            .filter(|&n| n > 0),
                    });
                }
            }
            after = page["last_id"].as_str().map(str::to_owned);
            if page["has_more"] != json!(true) || after.is_none() {
                break;
            }
        }
        Ok(found)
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
        let mut output = json!({
            "format": { "type": "json_schema", "schema": completion.schema },
        });
        if self.accepts_effort(completion.model, cancel).await? {
            output["effort"] = json!("low");
        }
        let body = text_of(&json!({
            "model": completion.model,
            "max_tokens": completion.max_output,
            "system": completion.instructions,
            "messages": [{ "role": "user", "content": completion.data }],
            "stream": stream,
            "output_config": output,
        }));
        bodies.push(body.clone());
        let url = join(&self.link.base, &["v1", "messages"]);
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
            .map_err(|failed: Failed| failed.read_as(meaning))?;

        if !stream {
            let message = read_json(&mut response, cancel).await?;
            let blocks = message["content"].as_array().ok_or_else(not_understood)?;
            let text: String = blocks
                .iter()
                .filter(|block| block["type"] == json!("text"))
                .filter_map(|block| block["text"].as_str())
                .collect();
            if !text.is_empty() {
                deltas(&text);
            }
            return Ok(stop(message["stop_reason"].as_str()));
        }

        let mut events = Events::new(response);
        let mut reason: Option<String> = None;
        while let Some(data) = events.next(cancel).await? {
            let event: Value = serde_json::from_str(&data).map_err(|_| broken())?;
            match event["type"].as_str() {
                Some("content_block_delta") => {
                    // thinking is not part of the answer
                    if event["delta"]["type"] == json!("text_delta") {
                        if let Some(text) = event["delta"]["text"].as_str() {
                            deltas(text);
                        }
                    }
                }
                Some("message_delta") => {
                    if let Some(given) = event["delta"]["stop_reason"].as_str() {
                        reason = Some(given.to_owned());
                    }
                }
                Some("message_stop") => return Ok(stop(reason.as_deref())),
                Some("error") => {
                    return Err(Error::new(match event["error"]["type"].as_str() {
                        Some("rate_limit_error") => Code::Rate,
                        Some("overloaded_error" | "api_error") => Code::Service,
                        _ => Code::StreamBroken,
                    }))
                }
                _ => {}
            }
        }
        Err(broken())
    }
}

impl Provider for Anthropic<'_> {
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
        Box::pin(async move {
            let found = self.about(model, cancel).await?;
            if supports(&found, "structured_outputs") {
                Ok(())
            } else {
                Err(Error::because(
                    Code::Invalid,
                    "This model cannot answer in the form Dayplait needs.",
                ))
            }
        })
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
