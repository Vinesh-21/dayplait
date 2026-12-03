//! The model providers (contracts/providers.md). Each one turns a [`Completion`] into its own
//! request and reads its own reply. A provider knows nothing about tasks or approval.
//!
//! One is made for a single piece of work, from a [`Permit`], which only an agreed model gets, and
//! that model's secrets, which it drops afterwards. It sends the Completion's content, the model's
//! name and fixed settings, and nothing about the user, the computer or the app but the client name.

mod anthropic;
mod gemini;
mod openai;
mod sse;

use std::collections::{BTreeMap, HashMap};
use std::sync::{Mutex, PoisonError};

use futures_util::future::BoxFuture;
use serde::Serialize;
use serde_json::Value;
use tokio_util::sync::CancellationToken;
use url::Url;

use crate::config::{self, Credential};
use crate::consent::Permit;
use crate::errors::{Code, Error, Result};
use crate::net::{address, diagnose, Net, Outgoing, Reply, Response, Way};
use crate::secrets::SecretBundle;

/// One question to a model.
#[derive(Clone, Copy)]
pub struct Completion<'a> {
    pub model: &'a str,
    /// The fixed instruction text.
    pub instructions: &'a str,
    /// What the question is about, as one JSON object in text.
    pub data: &'a str,
    /// The shape the answer must have.
    pub schema: &'a Value,
    /// The most the model may write.
    pub max_output: u32,
    /// Whether the answer is wanted in pieces.
    pub stream: bool,
}

/// How the model's answer ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stop {
    Complete,
    /// It ran out of room.
    CutOff,
    /// The model or the service would not answer.
    Refused,
}

/// What came of a [`Completion`].
#[derive(Debug)]
pub struct Attempt {
    /// Every body sent, in order, without headers: what "What was sent" shows.
    pub bodies: Vec<String>,
    pub result: Result<Stop>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteModel {
    pub id: String,
    /// How much it can read, where the provider says.
    pub context_tokens: Option<u32>,
}

/// Receives the pieces of the answer's text, in order.
pub type Deltas<'a> = &'a mut (dyn FnMut(&str) + Send);

pub trait Provider: Send + Sync {
    /// The models the service offers.
    fn list_models<'a>(
        &'a self,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Result<Vec<RemoteModel>>>;

    /// Whether the model answers. No workspace data is sent.
    fn check<'a>(
        &'a self,
        model: &'a str,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Result<()>>;

    fn complete<'a>(
        &'a self,
        completion: Completion<'a>,
        deltas: Deltas<'a>,
        cancel: &'a CancellationToken,
    ) -> BoxFuture<'a, Attempt>;
}

/// What providers share between pieces of work.
pub struct Connector {
    net: Net,
    /// Whether a Claude model accepts an effort setting, by model name, once asked.
    effort: Mutex<HashMap<String, bool>>,
    /// Stand-ins for the fixed addresses, in tests only.
    redirects: Mutex<BTreeMap<config::Provider, Url>>,
}

impl Connector {
    pub fn new(net: Net) -> Self {
        Self {
            net,
            effort: Mutex::default(),
            redirects: Mutex::default(),
        }
    }

    /// Sends a fixed provider's requests to a server on this computer instead, so that tests can
    /// stand in for it. Not part of the app.
    #[cfg(feature = "test-endpoints")]
    pub fn redirect_for_tests(&self, provider: config::Provider, server: &str) -> Result<()> {
        let server = address::parse(server)?;
        if !server.is_this_computer() {
            return Err(Error::new(Code::BadAddress));
        }
        self.redirects
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(provider, server.url().clone());
        Ok(())
    }

    /// The address a model's requests are sent to, before any path: its provider's own, or the one
    /// entered. Refused unless it leads to the server the key was entered for.
    pub fn base_url(&self, permit: &Permit, secrets: &SecretBundle) -> Result<Url> {
        let model = permit.model();
        match model.provider.fixed_server() {
            Some(server) => {
                let redirected = self
                    .redirects
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .get(&model.provider)
                    .cloned();
                match redirected {
                    Some(url) => Ok(url),
                    None => Ok(address::parse(server)?.url().clone()),
                }
            }
            None => {
                let entered = secrets
                    .address
                    .as_ref()
                    .map(|address| address.expose())
                    .or(model.address.as_deref())
                    .ok_or_else(|| Error::new(Code::NoKey))?;
                let entered = address::parse(entered)?;
                // an address read from a variable must still lead where the key was meant to go
                if Some(entered.server_name()) != model.server {
                    return Err(Error::because(
                        Code::NoKey,
                        "The address is not on the server the key was entered for.",
                    ));
                }
                Ok(entered.url().clone())
            }
        }
    }

    /// The provider of an agreed model, ready for one piece of work. `way` is how to reach it, and
    /// `streaming` whether replies may come in pieces.
    pub fn connect(
        &self,
        permit: Permit,
        secrets: SecretBundle,
        way: Way,
        streaming: bool,
    ) -> Result<Box<dyn Provider + '_>> {
        let model = permit.model();
        let base = self.base_url(&permit, &secrets)?;
        if model.credential != Credential::None && secrets.credential.is_none() {
            return Err(Error::new(Code::NoKey));
        }
        let link = Link {
            net: &self.net,
            way,
            streaming,
            base,
            secrets,
        };
        Ok(match model.provider {
            config::Provider::Anthropic => Box::new(anthropic::Anthropic::new(link, &self.effort)),
            config::Provider::Gemini => Box::new(gemini::Gemini::new(link)),
            kind @ (config::Provider::OpenAi
            | config::Provider::Azure
            | config::Provider::Compatible) => Box::new(openai::OpenAi::new(
                link,
                kind,
                model.api_version.clone(),
                model.credential,
                model.header_names.clone(),
            )),
            config::Provider::Ollama => {
                return Err(Error::because(
                    Code::Invalid,
                    "Models on this computer are not available yet.",
                ))
            }
        })
    }
}

/// The server and path a model's data goes to, as an agreement names it: no query, and no model
/// name except Azure's deployment.
pub(crate) fn destination(model: &config::Model) -> String {
    let server = model.bound_server().unwrap_or_default();
    let base = if model.secret_address {
        // nothing of a secret address but its server may be named
        Url::parse(&server).ok()
    } else {
        Url::parse(model.address.as_deref().unwrap_or(&server)).ok()
    };
    let Some(mut base) = base else {
        return server;
    };
    base.set_query(None);
    let url = match model.provider {
        config::Provider::Anthropic => join(&base, &["v1", "messages"]),
        config::Provider::Gemini => join(&base, &["v1beta", "models"]),
        config::Provider::OpenAi => join(&base, &["v1", "chat", "completions"]),
        config::Provider::Azure => openai::azure_path(&base, &model.model),
        config::Provider::Compatible if model.secret_address => return server,
        config::Provider::Compatible => join(&base, &["chat", "completions"]),
        config::Provider::Ollama => base,
    };
    url.to_string()
}

/// The address with further parts of the path; a query stays at the end.
fn join(base: &Url, parts: &[&str]) -> Url {
    let mut url = base.clone();
    if let Ok(mut path) = url.path_segments_mut() {
        path.pop_if_empty().extend(parts);
    }
    url
}

/// One model's way to its service.
struct Link<'a> {
    net: &'a Net,
    /// Through which proxy, trusting which added certificates.
    way: Way,
    /// Whether the answer may come in pieces; turned off for proxies that break them (FR-054).
    streaming: bool,
    /// May hold a key: never put into a message or a record.
    base: Url,
    secrets: SecretBundle,
}

/// A reply that did not succeed, for the provider to read its reason.
struct Refusal {
    status: u16,
    /// What the service said, if it was JSON. Never shown or kept.
    body: Value,
}

impl Refusal {
    /// The meaning of the status alone; a provider looks at the body first.
    fn error(&self) -> Error {
        Error::new(match self.status {
            401 | 403 => Code::Auth,
            402 => Code::Billing,
            404 => Code::ModelMissing,
            413 => Code::TooLarge,
            429 => Code::Rate,
            _ => Code::Service,
        })
    }

    /// The text of a field of `error`, or an empty one.
    fn field(&self, name: &str) -> &str {
        self.body["error"][name].as_str().unwrap_or_default()
    }
}

/// A request that failed: no reply, or a reply saying no.
enum Failed {
    Error(Error),
    Refused(Refusal),
}

impl From<Error> for Failed {
    fn from(error: Error) -> Self {
        Self::Error(error)
    }
}

impl Failed {
    /// Reads a refusal as the provider does.
    fn read_as(self, meaning: impl FnOnce(&Refusal) -> Error) -> Error {
        match self {
            Self::Error(error) => error,
            Self::Refused(refusal) => meaning(&refusal),
        }
    }
}

/// Whether the reply is a web page, which no service gives for what is asked here: a network that
/// blocks an address answers with one.
fn is_web_page(response: &Response) -> bool {
    response
        .header("content-type")
        .is_some_and(|kind| kind.to_ascii_lowercase().contains("text/html"))
}

/// Sends once and returns a reply that succeeded.
async fn send(
    link: &Link<'_>,
    request: Outgoing,
    reply: Reply,
    cancel: &CancellationToken,
) -> std::result::Result<Response, Failed> {
    let mut response = link
        .net
        .send_by(&link.way, request, reply, cancel)
        .await
        .map_err(|failure| diagnose::failure(failure, &link.way.route))?;
    let status = response.status();
    if is_web_page(&response) && matches!(status, 200 | 403 | 407) {
        return Err(Error::new(Code::Blocked).into());
    }
    if (200..300).contains(&status) {
        return Ok(response);
    }
    // the reason is only read if it comes whole; the status speaks for itself otherwise
    let body = match read(&mut response, cancel).await {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        Err(error) if error.code == Code::Cancelled => return Err(error.into()),
        Err(_) => Value::Null,
    };
    Err(Failed::Refused(Refusal { status, body }))
}

async fn read(response: &mut Response, cancel: &CancellationToken) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    while let Some(piece) = response.chunk(cancel).await? {
        bytes.extend_from_slice(&piece);
    }
    Ok(bytes)
}

/// A reply that is one JSON object.
async fn read_json(response: &mut Response, cancel: &CancellationToken) -> Result<Value> {
    let bytes = read(response, cancel).await?;
    serde_json::from_slice(&bytes)
        .ok()
        .filter(Value::is_object)
        .ok_or_else(not_understood)
}

/// A reply that is not in the provider's shape.
fn not_understood() -> Error {
    Error::because(Code::Service, "Its reply was not in the expected form.")
}

fn broken() -> Error {
    Error::new(Code::StreamBroken)
}

/// A body as it is sent, and as it is recorded.
fn text_of(body: &Value) -> String {
    body.to_string()
}
