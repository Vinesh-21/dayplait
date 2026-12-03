//! A pretend company network: a provider that can be reached only as `provider.test`, proxies in
//! front of it, and certificates that are or are not trusted.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use dayplait_assistant::config::Id;
use dayplait_assistant::models::Entry;
use dayplait_assistant::net::proxy::Computer;
use dayplait_assistant::net::Timeouts;
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::{Assistant, TestResult};

use super::certs::Authority;
use super::fixtures::{Behaviour, Environment, Folder, Pretend, MARKER};
use super::mock::{Reply, Server};
use super::proxy::{Mode, Proxy};

pub const HOST: &str = "provider.test";

pub struct Lab {
    pub folder: Folder,
    pub store: Pretend,
    pub environment: Environment,
    pub assistant: Assistant,
    /// Signs what the provider presents.
    pub provider: Arc<Authority>,
    /// Signs what an inspecting proxy presents.
    pub company: Arc<Authority>,
}

impl Lab {
    pub fn new() -> Self {
        let folder = Folder::new();
        let store = Pretend::new(Behaviour::Works);
        let environment = Environment::default();
        let keys = Keys::new(Box::new(store.clone()), None, Box::new(environment.clone()));
        let assistant = Assistant::new(folder.path(), keys);
        // what this computer says about proxies must not matter to a test
        assistant.set_computer_proxy_for_tests(Computer::default());
        assistant.set_timeouts_for_tests(Timeouts {
            connect: Duration::from_secs(5),
            idle: Duration::from_millis(600),
            whole: Duration::from_secs(2),
            overall: Duration::from_secs(4),
        });
        Self {
            folder,
            store,
            environment,
            assistant,
            provider: Arc::new(Authority::new("Provider Test Authority")),
            company: Arc::new(Authority::new("Company Test Authority")),
        }
    }

    /// The provider, behind a secure connection signed by its authority.
    pub fn backend(&self, replies: Vec<Reply>) -> Server {
        Server::start_secure(replies, self.provider.server(HOST))
    }

    /// A proxy in front of it.
    pub fn proxy(&self, mode: Mode, backend: &Server) -> Proxy {
        let routes = HashMap::from([(format!("{HOST}:443"), backend.socket())]);
        Proxy::start(mode, routes)
    }

    /// A compatible service at `https://provider.test/v1`, agreed to.
    pub fn model(&self) -> Id {
        let entry: Entry = serde_json::from_value(serde_json::json!({
            "name": "Company",
            "provider": "compatible",
            "model": "example-model",
            "address": format!("https://{HOST}/v1"),
            "credential": { "kind": "token", "value": MARKER },
        }))
        .unwrap();
        let id = self.assistant.add_model(entry).unwrap().id;
        self.assistant.give_consent(&id).unwrap();
        id
    }

    /// Writes an authority's certificate to a file, as a person would have one.
    pub fn file(&self, name: &str, text: &str) -> PathBuf {
        let path = self.folder.path().join(name);
        std::fs::write(&path, text).unwrap();
        path
    }

    pub fn trust(&self, authority: &Authority) {
        let file = self.file("trusted.pem", authority.pem());
        self.assistant.add_certificate(&file).unwrap();
    }

    pub fn use_proxy(&self, proxy: &Proxy) {
        self.assistant
            .set_network(
                serde_json::from_value(serde_json::json!({ "proxy": proxy.url() })).unwrap(),
            )
            .unwrap();
    }

    pub async fn test(&self, id: &Id) -> TestResult {
        self.assistant.test_model(id).await.unwrap()
    }
}

/// What the provider says to a question about its models.
pub fn listing() -> Reply {
    Reply::ok(r#"{"data":[{"id":"example-model"}]}"#).header("content-type", "application/json")
}
