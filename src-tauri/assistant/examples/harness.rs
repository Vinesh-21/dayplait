//! The assistant for the browser tests: the real rules, with pretend key storage and a pretend model
//! service. Not part of the app.
//!
//!     harness SETTINGS_FOLDER
//!
//! Reads one command per line, `{"id": 1, "command": "assistant_state", "args": {}}`, and answers
//! each on one line with `value` or `error`. Commands starting with `harness_` set the scene; all
//! others are the app's own.

#[path = "../tests/support/mod.rs"]
mod support;

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use dayplait_assistant::config::{Id, Provider};
use dayplait_assistant::errors::Result as Outcome;
use dayplait_assistant::models::Entry;
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::Assistant;
use dayplait_assistant::session::RequestState;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};
use support::fixtures::{Behaviour, Environment, Pretend};
use support::mock::{End, Reply, Server};

#[derive(Deserialize)]
struct Command {
    id: u64,
    command: String,
    #[serde(default)]
    args: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Piece {
    #[serde(default)]
    after_ms: u64,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Scripted {
    status: u16,
    #[serde(default)]
    after_ms: u64,
    #[serde(default)]
    headers: Vec<(String, String)>,
    #[serde(default)]
    pieces: Vec<Piece>,
    #[serde(default)]
    cut: bool,
}

impl From<Scripted> for Reply {
    fn from(scripted: Scripted) -> Self {
        let mut reply = Reply::new(scripted.status).after(Duration::from_millis(scripted.after_ms));
        reply.headers = scripted.headers;
        for piece in scripted.pieces {
            reply = reply.piece(Duration::from_millis(piece.after_ms), &piece.text);
        }
        if scripted.cut {
            reply = reply.end(End::Cut);
        }
        reply
    }
}

struct Harness {
    settings: PathBuf,
    system: Pretend,
    environment: Environment,
    assistant: Assistant,
    server: Option<Server>,
    runtime: tokio::runtime::Runtime,
}

impl Harness {
    fn new(folder: &Path) -> Self {
        let system = Pretend::new(Behaviour::Works);
        let environment = Environment::default();
        let keys = Keys::new(
            Box::new(system.clone()),
            None,
            Box::new(environment.clone()),
        );
        Self {
            settings: folder.join("assistant.json"),
            system,
            environment,
            assistant: Assistant::new(folder, keys),
            server: None,
            runtime: tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .expect("a runtime for requests"),
        }
    }

    fn run(&mut self, command: &str, args: Value) -> Result<Value, Value> {
        let text = |name: &str| args.get(name).and_then(Value::as_str);
        let answer = |value: &dyn erased::Serialize| value.value();
        let id = || argument::<Id>(&args, "id");
        let flag = |name: &str| argument::<bool>(&args, name);
        let entry = || argument::<Entry>(&args, "entry");
        match command {
            "assistant_state" => Ok(answer(&self.assistant.state())),
            "assistant_set_enabled" => done(self.assistant.set_enabled(flag("enabled")?)),
            "assistant_new_session" => done(self.assistant.new_session()),
            "model_add" => done(self.assistant.add_model(entry()?)),
            "model_update" => done(self.assistant.update_model(&id()?, entry()?)),
            "model_remove" => done(self.assistant.remove_model(&id()?)),
            "model_select" => done(self.assistant.select_model(&id()?, flag("carryOver")?)),
            "consent_describe" => done(self.assistant.describe_consent(&id()?)),
            "consent_give" => done(self.assistant.give_consent(&id()?)),
            "consent_withdraw" => done(self.assistant.withdraw_consent(&id()?)),
            "model_list_remote" => {
                let id = id()?;
                done(self.runtime.block_on(self.assistant.list_remote(&id)))
            }
            "model_test" => {
                let id = id()?;
                done(self.runtime.block_on(self.assistant.test_model(&id)))
            }
            // which accounts of the pretend secure storage hold something
            "harness_stored" => Ok(json!(self.system.accounts())),
            // a request in the conversation, waiting for approval
            "harness_request" => {
                self.assistant.add_request_for_tests(
                    text("text").ok_or_else(|| wrong("text?"))?,
                    RequestState::Ready,
                );
                Ok(Value::Null)
            }
            // requests for a provider with a fixed address go to a server on this computer
            "harness_redirect" => done(self.assistant.redirect_for_tests(
                argument::<Provider>(&args, "provider")?,
                text("address").ok_or_else(|| wrong("address?"))?,
            )),
            // the settings file, written as given, or removed
            "harness_settings" => {
                match text("text") {
                    Some(text) => std::fs::write(&self.settings, text),
                    None => std::fs::remove_file(&self.settings),
                }
                .map_err(|e| wrong(&e.to_string()))?;
                Ok(Value::Null)
            }
            "harness_read_settings" => {
                Ok(std::fs::read_to_string(&self.settings).map_or(Value::Null, Value::String))
            }
            "harness_keys" => {
                self.system.set(match text("system") {
                    Some("works") => Behaviour::Works,
                    Some("locked") => Behaviour::Locked,
                    Some("blocked") => Behaviour::Blocked,
                    _ => return Err(wrong("system?")),
                });
                Ok(Value::Null)
            }
            "harness_variable" => {
                let name = text("name").ok_or_else(|| wrong("name?"))?;
                match text("value") {
                    Some(value) => self.environment.set(name, value),
                    None => self.environment.unset(name),
                }
                Ok(Value::Null)
            }
            // a pretend model service giving these replies; says where it is
            "harness_provider" => {
                let replies: Vec<Scripted> = serde_json::from_value(args["replies"].clone())
                    .map_err(|e| wrong(&e.to_string()))?;
                let server = Server::start(replies.into_iter().map(Reply::from).collect());
                let address = server.address.clone();
                self.server = Some(server);
                Ok(json!({ "address": address }))
            }
            // what that service was asked
            "harness_received" => Ok(self
                .server
                .iter()
                .flat_map(Server::received)
                .map(|r| {
                    json!({ "method": r.method, "path": r.path, "headers": r.headers,
                            "body": String::from_utf8_lossy(&r.body) })
                })
                .collect()),
            _ => Err(wrong(&format!("unknown command: {command}"))),
        }
    }
}

/// A mistake in a test.
fn wrong(what: &str) -> Value {
    json!({ "code": "harness", "message": what, "next": "Fix the test." })
}

/// One argument of a command, as the app would read it.
fn argument<T: DeserializeOwned>(args: &Value, name: &str) -> Result<T, Value> {
    serde_json::from_value(args[name].clone()).map_err(|e| wrong(&format!("{name}: {e}")))
}

/// What the app would answer.
fn done<T: serde::Serialize>(result: Outcome<T>) -> Result<Value, Value> {
    use erased::Serialize;
    match result {
        Ok(value) => Ok(value.value()),
        Err(error) => Err(error.value()),
    }
}

/// Turns anything the app would send to the page into JSON.
mod erased {
    pub trait Serialize {
        fn value(&self) -> serde_json::Value;
    }

    impl<T: serde::Serialize> Serialize for T {
        fn value(&self) -> serde_json::Value {
            serde_json::to_value(self).expect("what the page is sent is always JSON")
        }
    }
}

fn main() {
    let folder = std::env::args()
        .nth(1)
        .expect("usage: harness SETTINGS_FOLDER");
    let mut harness = Harness::new(Path::new(&folder));
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let reply = match serde_json::from_str::<Command>(&line) {
            Ok(command) => match harness.run(&command.command, command.args) {
                Ok(value) => json!({ "id": command.id, "value": value }),
                Err(error) => json!({ "id": command.id, "error": error }),
            },
            Err(error) => json!({ "id": null, "error": error.to_string() }),
        };
        if writeln!(out, "{reply}").and_then(|()| out.flush()).is_err() {
            break;
        }
    }
}
