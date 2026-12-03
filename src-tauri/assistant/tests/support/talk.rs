//! What the tests of the providers share: agreed models pointed at the pretend service, and a way
//! to ask them something.

use std::collections::BTreeSet;
use std::time::{Duration, Instant};

use dayplait_assistant::config::{Model, Provider};
use dayplait_assistant::consent;
use dayplait_assistant::errors::{Code, Error};
use dayplait_assistant::net::{Net, Timeouts, Way};
use dayplait_assistant::providers::{Attempt, Completion, Connector, Provider as Service, Stop};
use dayplait_assistant::secrets::{Secret, SecretBundle};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::fixtures::{bundle, gateway, model, MARKER};
use super::mock::{End, Reply, Server};

/// The value of an extra header in tests.
pub const HEADER_MARKER: &str = "marker-HEADER-52d0b8e6a1f94c37";
pub const INSTRUCTIONS: &str = "Answer in JSON.";
pub const DATA: &str = "{\"request\":\"invented\"}";
const PAUSE: Duration = Duration::from_millis(5);

fn connector_with(idle: Duration) -> Connector {
    Connector::new(
        Net::new(Timeouts {
            connect: Duration::from_secs(10),
            idle,
            whole: idle * 2,
            overall: idle * 4,
        })
        .unwrap(),
    )
}

/// With limits no test should meet.
pub fn connector() -> Connector {
    connector_with(Duration::from_secs(20))
}

/// With limits a test can wait for.
pub fn impatient() -> Connector {
    connector_with(Duration::from_millis(400))
}

/// A model of a fixed provider, with the marker as its key, and its requests sent to `server`.
pub fn fixed(connector: &Connector, kind: Provider, server: &Server) -> (Model, SecretBundle) {
    let mut chosen = model("Example");
    chosen.provider = kind;
    chosen.model = "example-model".to_owned();
    connector.redirect_for_tests(kind, &server.address).unwrap();
    let secrets = bundle(&chosen, kind.fixed_server().unwrap());
    (chosen, secrets)
}

/// A compatible service on this computer.
pub fn compatible(server: &Server) -> (Model, SecretBundle) {
    let mut chosen = gateway("Gateway");
    chosen.model = "example-model".to_owned();
    chosen.address = Some(server.url("/v1"));
    chosen.server = Some(server.address.clone());
    let secrets = bundle(&chosen, &server.address);
    (chosen, secrets)
}

/// An Azure OpenAI deployment on this computer.
pub fn azure(server: &Server) -> (Model, SecretBundle) {
    let (mut chosen, _) = compatible(server);
    chosen.provider = Provider::Azure;
    chosen.model = "my-deployment".to_owned();
    chosen.address = Some(server.url(""));
    chosen.api_version = Some("2024-10-21".to_owned());
    let secrets = bundle(&chosen, &server.address);
    (chosen, secrets)
}

pub fn with_header(chosen: &mut Model, secrets: &mut SecretBundle, name: &str) {
    chosen.header_names.push(name.to_owned());
    secrets
        .headers
        .insert(name.to_owned(), Secret::new(HEADER_MARKER));
}

/// The provider of the model, agreed to.
pub fn provider<'a>(
    connector: &'a Connector,
    mut chosen: Model,
    secrets: SecretBundle,
) -> Box<dyn Service + 'a> {
    consent::give(&mut chosen);
    let permit = consent::permit(&chosen, &BTreeSet::new()).unwrap();
    connector
        .connect(permit, secrets, Way::plain(), true)
        .unwrap()
}

pub fn schema() -> Value {
    json!({
        "type": "object",
        "properties": { "message": { "type": "string" } },
        "required": ["message"],
        "additionalProperties": false,
    })
}

/// What came of a question: the pieces of text, and the rest.
#[derive(Debug)]
pub struct Answer {
    pub pieces: Vec<String>,
    pub attempt: Attempt,
}

impl Answer {
    pub fn text(&self) -> String {
        self.pieces.concat()
    }

    pub fn stop(&self) -> Stop {
        *self.attempt.result.as_ref().expect("an answer")
    }

    /// The code of the failure, after checking that nothing private is in it or in what was sent.
    pub fn code(&self) -> Code {
        for body in &self.attempt.bodies {
            private_free(body);
        }
        failed(self.attempt.result.as_ref().expect_err("a failure"))
    }
}

/// No key, header value, address or provider's words.
pub fn private_free(text: &str) {
    for private in [MARKER, HEADER_MARKER, "127.0.0.1", "provider says"] {
        assert!(!text.contains(private), "{private} in {text}");
    }
}

pub fn failed(error: &Error) -> Code {
    private_free(&format!("{error:?} {error}"));
    private_free(&serde_json::to_string(error).unwrap());
    error.code
}

pub async fn ask_with(
    provider: &dyn Service,
    model: &str,
    stream: bool,
    cancel: &CancellationToken,
) -> Answer {
    let schema = schema();
    let mut pieces = Vec::new();
    let completion = Completion {
        model,
        instructions: INSTRUCTIONS,
        data: DATA,
        schema: &schema,
        max_output: 16_000,
        stream,
    };
    let attempt = provider
        .complete(
            completion,
            &mut |text: &str| pieces.push(text.to_owned()),
            cancel,
        )
        .await;
    Answer { pieces, attempt }
}

pub async fn ask(provider: &dyn Service, model: &str, stream: bool) -> Answer {
    ask_with(provider, model, stream, &CancellationToken::new()).await
}

/// One server-sent event.
pub fn event(data: &Value) -> String {
    format!("data: {data}\n\n")
}

/// A streamed reply cut at awkward places: every few bytes, through lines and characters.
pub fn streamed(events: &str) -> Reply {
    let mut reply = Reply::new(200).header("content-type", "text/event-stream");
    for piece in events.as_bytes().chunks(7) {
        reply = reply.bytes(Duration::from_millis(1), piece);
    }
    reply
}

/// A streamed reply in one piece.
pub fn events(text: &str) -> Reply {
    Reply::new(200)
        .header("content-type", "text/event-stream")
        .piece(PAUSE, text)
}

pub fn json_reply(status: u16, body: &Value) -> Reply {
    Reply::new(status)
        .header("content-type", "application/json")
        .piece(Duration::ZERO, &body.to_string())
}

/// A refusal whose words must go no further.
pub fn refusal(status: u16, mut error: Value) -> Reply {
    error["message"] = json!(format!("provider says {MARKER}"));
    json_reply(status, &json!({ "error": error }))
}

/// A reply that begins and then says nothing more.
pub fn silent(first: &str) -> Reply {
    events(first).end(End::Hang(Duration::from_secs(30)))
}

/// Cancels while a reply is hanging and checks that the work stops within a second.
pub async fn cancelled_promptly(provider: &dyn Service, model: &str) {
    let cancel = CancellationToken::new();
    let stopper = cancel.clone();
    let asked = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        let at = Instant::now();
        stopper.cancel();
        at
    });
    let answer = ask_with(provider, model, true, &cancel).await;
    let stopped_at = asked.join().unwrap();
    assert!(stopped_at.elapsed() < Duration::from_secs(1));
    assert_eq!(answer.code(), Code::Cancelled);
}
