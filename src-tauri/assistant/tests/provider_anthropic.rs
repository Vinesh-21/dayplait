//! Claude (contracts/providers.md; research.md R5), against a pretend service on this computer.

mod support;

use dayplait_assistant::config::Provider;
use dayplait_assistant::errors::Code;
use dayplait_assistant::providers::{RemoteModel, Stop};
use serde_json::{json, Value};
use support::fixtures::MARKER;
use support::mock::{End, Reply, Server};
use support::talk::*;
use tokio_util::sync::CancellationToken;

const MODEL: &str = "example-model";

/// What the service says about a model.
fn about(effort: bool, structured: bool) -> Value {
    json!({
        "id": MODEL,
        "max_input_tokens": 200000,
        "capabilities": {
            "structured_outputs": { "supported": structured },
            "effort": { "supported": effort, "low": { "supported": effort } },
        },
    })
}

fn known(effort: bool) -> Reply {
    json_reply(200, &about(effort, true))
}

fn delta(kind: &str, field: &str, text: &str) -> String {
    event(&json!({
        "type": "content_block_delta",
        "index": 0,
        "delta": { "type": kind, field: text },
    }))
}

fn ending(reason: &str) -> String {
    format!(
        "event: message_delta\n{}event: message_stop\n{}",
        event(&json!({ "type": "message_delta", "delta": { "stop_reason": reason } })),
        event(&json!({ "type": "message_stop" })),
    )
}

fn reply_text(reason: &str) -> String {
    format!(
        "event: message_start\n{}{}event: ping\n{}{}{}{}",
        event(&json!({ "type": "message_start", "message": {} })),
        delta("thinking_delta", "thinking", "not part of the answer"),
        event(&json!({ "type": "ping" })),
        delta("text_delta", "text", "{\"message\":\"Héllo "),
        delta("text_delta", "text", "✓\"}"),
        ending(reason),
    )
}

fn whole(reason: &str) -> Reply {
    json_reply(
        200,
        &json!({
            "content": [
                { "type": "thinking", "thinking": "not part of the answer" },
                { "type": "text", "text": "{\"message\":\"Héllo ✓\"}" },
            ],
            "stop_reason": reason,
        }),
    )
}

fn sent(body: &[u8]) -> Value {
    serde_json::from_slice(body).unwrap()
}

#[tokio::test]
async fn a_streamed_question_is_sent_as_documented_and_read_in_pieces() {
    let server = Server::start(vec![known(true), streamed(&reply_text("end_turn"))]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);

    let answer = ask(provider.as_ref(), MODEL, true).await;
    assert_eq!(answer.stop(), Stop::Complete);
    assert_eq!(answer.text(), "{\"message\":\"Héllo ✓\"}");
    assert_eq!(answer.pieces.len(), 2);

    let received = server.received();
    assert_eq!(received.len(), 2);
    assert_eq!(
        (received[0].method.as_str(), received[0].path.as_str()),
        ("GET", "/v1/models/example-model")
    );
    let request = &received[1];
    assert_eq!(
        (request.method.as_str(), request.path.as_str()),
        ("POST", "/v1/messages")
    );
    for one in &received {
        assert_eq!(one.header("x-api-key"), Some(MARKER));
        assert_eq!(one.header("anthropic-version"), Some("2026-10-21"));
        assert_eq!(one.header("user-agent"), Some("Dayplait"));
        // nothing about the user, the computer or the app but its name
        for (name, _) in &one.headers {
            assert!(
                [
                    "accept",
                    "anthropic-version",
                    "content-length",
                    "content-type",
                    "host",
                    "user-agent",
                    "x-api-key"
                ]
                .contains(&name.as_str()),
                "{name}"
            );
        }
    }
    assert_eq!(request.header("content-type"), Some("application/json"));
    assert_eq!(
        sent(&request.body),
        json!({
            "model": MODEL,
            "max_tokens": 16000,
            "system": INSTRUCTIONS,
            "messages": [{ "role": "user", "content": DATA }],
            "stream": true,
            "output_config": {
                "format": { "type": "json_schema", "schema": schema() },
                "effort": "low",
            },
        })
    );
    // what is recorded is exactly what was sent, and holds no key
    assert_eq!(
        answer.attempt.bodies,
        [String::from_utf8(request.body.clone()).unwrap()]
    );
    private_free(&answer.attempt.bodies[0]);
}

#[tokio::test]
async fn a_question_without_streaming_gets_one_piece() {
    let server = Server::start(vec![known(false), whole("end_turn"), whole("end_turn")]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);

    for _ in 0..2 {
        let answer = ask(provider.as_ref(), MODEL, false).await;
        assert_eq!(answer.stop(), Stop::Complete);
        assert_eq!(answer.pieces, ["{\"message\":\"Héllo ✓\"}"]);
    }
    let received = server.received();
    // the model is asked about once
    let paths: Vec<&str> = received.iter().map(|r| r.path.as_str()).collect();
    assert_eq!(
        paths,
        ["/v1/models/example-model", "/v1/messages", "/v1/messages"]
    );
    let body = sent(&received[1].body);
    assert_eq!(body["stream"], json!(false));
    // a model that takes no effort setting is sent none
    assert_eq!(body["output_config"].get("effort"), None);
    for absent in ["temperature", "top_p", "top_k", "thinking", "fallbacks"] {
        assert_eq!(body.get(absent), None, "{absent}");
    }
}

#[tokio::test]
async fn refusals_and_cut_off_answers_are_told_apart() {
    for (reason, stop) in [
        ("refusal", Stop::Refused),
        ("max_tokens", Stop::CutOff),
        ("model_context_window_exceeded", Stop::CutOff),
        ("stop_sequence", Stop::Complete),
    ] {
        let server = Server::start(vec![
            known(true),
            events(&reply_text(reason)),
            whole(reason),
        ]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(ask(provider.as_ref(), MODEL, true).await.stop(), stop);
        assert_eq!(ask(provider.as_ref(), MODEL, false).await.stop(), stop);
        // nothing is asked of another model
        assert_eq!(server.received().len(), 3, "{reason}");
    }
}

#[tokio::test]
async fn each_refused_request_has_its_own_meaning_and_is_not_repeated() {
    for (status, kind, code) in [
        (400, "invalid_request_error", Code::Service),
        (401, "authentication_error", Code::Auth),
        (402, "billing_error", Code::Billing),
        (403, "permission_error", Code::Auth),
        (404, "not_found_error", Code::ModelMissing),
        (413, "request_too_large", Code::TooLarge),
        (429, "rate_limit_error", Code::Rate),
        (500, "api_error", Code::Service),
        (529, "overloaded_error", Code::Service),
    ] {
        for stream in [true, false] {
            let server = Server::start(vec![known(true), refusal(status, json!({ "type": kind }))]);
            let connector = connector();
            let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
            let provider = provider(&connector, model, secrets);
            let answer = ask(provider.as_ref(), MODEL, stream).await;
            assert_eq!(answer.code(), code, "{status}");
            assert_eq!(answer.attempt.bodies.len(), 1);
            assert_eq!(server.received().len(), 2);
        }
    }
}

#[tokio::test]
async fn a_refusal_before_the_question_sends_no_question() {
    let server = Server::start(vec![refusal(
        401,
        json!({ "type": "authentication_error" }),
    )]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);
    let answer = ask(provider.as_ref(), MODEL, true).await;
    assert_eq!(answer.code(), Code::Auth);
    assert!(answer.attempt.bodies.is_empty());
    assert_eq!(server.received().len(), 1);
}

#[tokio::test]
async fn a_stream_that_fails_or_breaks_off_is_reported() {
    let failing = |kind: &str| {
        format!(
            "{}event: error\n{}",
            delta("text_delta", "text", "{\"mess"),
            event(&json!({
                "type": "error",
                "error": { "type": kind, "message": format!("provider says {MARKER}") },
            })),
        )
    };
    let part = delta("text_delta", "text", "{\"mess");
    for (reply, code) in [
        (events(&failing("overloaded_error")), Code::Service),
        (events(&failing("rate_limit_error")), Code::Rate),
        (events(&failing("something_else")), Code::StreamBroken),
        // ends tidily but without its last event
        (events(&part), Code::StreamBroken),
        // the connection closes part-way
        (events(&part).end(End::Cut), Code::StreamBroken),
        (events("data: not json\n\n"), Code::StreamBroken),
    ] {
        let server = Server::start(vec![known(true), reply]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(ask(provider.as_ref(), MODEL, true).await.code(), code);
    }
    let server = Server::start(vec![known(true), Reply::ok("<html>blocked</html>")]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, false).await.code(),
        Code::Service
    );
}

#[tokio::test]
async fn a_redirect_is_not_followed() {
    let elsewhere = Server::start(vec![whole("end_turn")]);
    let server = Server::start(vec![
        known(true),
        Reply::new(307).header("location", &elsewhere.url("/v1/messages")),
    ]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, true).await.code(),
        Code::Service
    );
    assert!(elsewhere.received().is_empty());
}

#[tokio::test]
async fn cancelling_stops_at_once() {
    let server = Server::start(vec![
        known(true),
        silent(&delta("text_delta", "text", "{\"mess")),
    ]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);
    cancelled_promptly(provider.as_ref(), MODEL).await;
}

#[tokio::test]
async fn a_service_that_stops_answering_times_out() {
    for (stream, reply) in [
        (true, silent(&delta("text_delta", "text", "{\"mess"))),
        (
            false,
            Reply::new(200).end(End::Hang(std::time::Duration::from_secs(30))),
        ),
    ] {
        let server = Server::start(vec![known(true), reply]);
        let connector = impatient();
        let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(
            ask(provider.as_ref(), MODEL, stream).await.code(),
            Code::Timeout
        );
    }
}

#[tokio::test]
async fn testing_a_model_asks_only_about_it() {
    for (reply, outcome) in [
        (known(true), Ok(())),
        (json_reply(200, &about(true, false)), Err(Code::Invalid)),
        (
            refusal(404, json!({ "type": "not_found_error" })),
            Err(Code::ModelMissing),
        ),
        (Reply::ok("{}"), Err(Code::Service)),
    ] {
        let server = Server::start(vec![reply]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
        let provider = provider(&connector, model, secrets);
        let result = provider.check(MODEL, &CancellationToken::new()).await;
        assert_eq!(result.map_err(|e| failed(&e)), outcome);
        let received = server.received();
        assert_eq!(received.len(), 1);
        assert_eq!(received[0].method, "GET");
        assert!(received[0].body.is_empty());
    }
}

#[tokio::test]
async fn the_models_offered_are_those_that_can_answer_in_a_given_shape() {
    let offered = |id: &str, structured: bool| {
        let mut model = about(true, structured);
        model["id"] = json!(id);
        model
    };
    let server = Server::start(vec![
        json_reply(
            200,
            &json!({ "data": [offered("first", true), offered("plain", false)],
                     "has_more": true, "last_id": "plain" }),
        ),
        json_reply(
            200,
            &json!({ "data": [offered("second", true)], "has_more": false, "last_id": "second" }),
        ),
    ]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Anthropic, &server);
    let provider = provider(&connector, model, secrets);
    let found = provider
        .list_models(&CancellationToken::new())
        .await
        .unwrap();
    let wanted = |id: &str| RemoteModel {
        id: id.to_owned(),
        context_tokens: Some(200_000),
    };
    assert_eq!(found, [wanted("first"), wanted("second")]);
    let paths: Vec<String> = server.received().into_iter().map(|r| r.path).collect();
    assert_eq!(
        paths,
        [
            "/v1/models?limit=1000",
            "/v1/models?limit=1000&after_id=plain"
        ]
    );
}
