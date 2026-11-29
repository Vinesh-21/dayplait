//! Google Gemini (contracts/providers.md; research.md R7), against a pretend service on this
//! computer.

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

fn part(text: &str, finish: Option<&str>) -> Value {
    let mut candidate = json!({ "content": { "role": "model", "parts": [{ "text": text }] } });
    if let Some(finish) = finish {
        candidate["finishReason"] = json!(finish);
    }
    json!({ "candidates": [candidate] })
}

fn reply_text(finish: &str) -> String {
    let thought = json!({ "candidates": [{ "content": { "parts": [
        { "text": "not part of the answer", "thought": true },
    ] } }] });
    format!(
        "{}{}{}",
        event(&thought),
        event(&part("{\"message\":\"Héllo ", None)),
        event(&part("✓\"}", Some(finish))),
    )
}

fn whole(finish: &str) -> Reply {
    json_reply(200, &part("{\"message\":\"Héllo ✓\"}", Some(finish)))
}

fn described(id: &str, methods: &[&str]) -> Value {
    json!({
        "name": format!("models/{id}"),
        "inputTokenLimit": 1000000,
        "supportedGenerationMethods": methods,
    })
}

#[tokio::test]
async fn gemini_is_asked_as_documented_with_the_key_in_a_header_only() {
    for (stream, path) in [
        (
            true,
            "/v1beta/models/example-model:streamGenerateContent?alt=sse",
        ),
        (false, "/v1beta/models/example-model:generateContent"),
    ] {
        // the name as Google writes it works too
        for name in [MODEL, "models/example-model"] {
            let reply = if stream {
                streamed(&reply_text("STOP"))
            } else {
                whole("STOP")
            };
            let server = Server::start(vec![reply]);
            let connector = connector();
            let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
            let provider = provider(&connector, model, secrets);
            let answer = ask(provider.as_ref(), name, stream).await;
            assert_eq!(answer.stop(), Stop::Complete);
            assert_eq!(answer.text(), "{\"message\":\"Héllo ✓\"}");
            let received = server.received();
            assert_eq!(received.len(), 1);
            let request = &received[0];
            assert_eq!(
                (request.method.as_str(), request.path.as_str()),
                ("POST", path)
            );
            assert_eq!(request.header("x-goog-api-key"), Some(MARKER));
            assert_eq!(request.header("authorization"), None);
            assert!(!request.path.contains(MARKER));
            let body: Value = serde_json::from_slice(&request.body).unwrap();
            assert_eq!(
                body,
                json!({
                    "system_instruction": { "parts": [{ "text": INSTRUCTIONS }] },
                    "contents": [{ "role": "user", "parts": [{ "text": DATA }] }],
                    "generationConfig": {
                        "responseFormat": {
                            "text": { "mimeType": "APPLICATION_JSON", "schema": schema() },
                        },
                        "maxOutputTokens": 16000,
                    },
                })
            );
            assert_eq!(
                answer.attempt.bodies,
                [String::from_utf8(request.body.clone()).unwrap()]
            );
            private_free(&answer.attempt.bodies[0]);
        }
    }
}

#[tokio::test]
async fn refusals_and_cut_off_answers_are_told_apart() {
    for (finish, stop) in [
        ("MAX_TOKENS", Stop::CutOff),
        ("SAFETY", Stop::Refused),
        ("RECITATION", Stop::Refused),
        ("PROHIBITED_CONTENT", Stop::Refused),
    ] {
        let server = Server::start(vec![events(&reply_text(finish)), whole(finish)]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(ask(provider.as_ref(), MODEL, true).await.stop(), stop);
        assert_eq!(ask(provider.as_ref(), MODEL, false).await.stop(), stop);
    }
    let blocked = json!({ "promptFeedback": { "blockReason": "SAFETY" } });
    let server = Server::start(vec![events(&event(&blocked)), json_reply(200, &blocked)]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    for stream in [true, false] {
        let answer = ask(provider.as_ref(), MODEL, stream).await;
        assert_eq!(answer.stop(), Stop::Refused);
    }
}

#[tokio::test]
async fn each_refused_request_has_its_own_meaning_and_is_not_repeated() {
    for (status, error, code) in [
        (400, json!({ "status": "INVALID_ARGUMENT" }), Code::Service),
        (
            400,
            json!({ "status": "INVALID_ARGUMENT", "details": [{ "reason": "API_KEY_INVALID" }] }),
            Code::Auth,
        ),
        (
            400,
            json!({ "status": "FAILED_PRECONDITION" }),
            Code::Billing,
        ),
        (401, json!({}), Code::Auth),
        (402, json!({}), Code::Billing),
        (403, json!({ "status": "PERMISSION_DENIED" }), Code::Auth),
        (404, json!({ "status": "NOT_FOUND" }), Code::ModelMissing),
        (413, json!({}), Code::TooLarge),
        (429, json!({ "status": "RESOURCE_EXHAUSTED" }), Code::Rate),
        (500, json!({}), Code::Service),
        (503, json!({ "status": "UNAVAILABLE" }), Code::Service),
    ] {
        let server = Server::start(vec![refusal(status, error)]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
        let provider = provider(&connector, model, secrets);
        let answer = ask(provider.as_ref(), MODEL, true).await;
        assert_eq!(answer.code(), code, "{status}");
        assert_eq!(server.received().len(), 1);
    }
    let long = json_reply(
        400,
        &json!({ "error": { "message": "The input token count exceeds the maximum." } }),
    );
    let server = Server::start(vec![long]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    let answer = ask(provider.as_ref(), MODEL, false).await;
    assert_eq!(answer.code(), Code::TooLarge);
}

#[tokio::test]
async fn a_stream_that_fails_or_breaks_off_is_reported() {
    let begun = event(&part("{\"mess", None));
    let failing = |status: u16| {
        format!(
            "{begun}{}",
            event(
                &json!({ "error": { "code": status, "message": format!("provider says {MARKER}") } })
            )
        )
    };
    for (reply, code) in [
        (events(&failing(429)), Code::Rate),
        (events(&failing(503)), Code::Service),
        (events(&failing(400)), Code::StreamBroken),
        (events(&begun), Code::StreamBroken),
        (events(&begun).end(End::Cut), Code::StreamBroken),
    ] {
        let server = Server::start(vec![reply]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(ask(provider.as_ref(), MODEL, true).await.code(), code);
    }
    let server = Server::start(vec![Reply::ok("{}")]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, false).await.code(),
        Code::Service
    );
}

#[tokio::test]
async fn a_redirect_is_not_followed() {
    let elsewhere = Server::start(vec![whole("STOP")]);
    let server = Server::start(vec![
        Reply::new(307).header("location", &elsewhere.url("/v1beta"))
    ]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, true).await.code(),
        Code::Service
    );
    assert!(elsewhere.received().is_empty());
}

#[tokio::test]
async fn cancelling_stops_at_once() {
    let server = Server::start(vec![silent(&event(&part("{", None)))]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    cancelled_promptly(provider.as_ref(), MODEL).await;
}

#[tokio::test]
async fn a_service_that_stops_answering_times_out() {
    let server = Server::start(vec![silent(&event(&part("{", None)))]);
    let connector = impatient();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, true).await.code(),
        Code::Timeout
    );
}

#[tokio::test]
async fn testing_a_model_asks_only_about_it() {
    for (reply, outcome) in [
        (
            json_reply(200, &described(MODEL, &["generateContent"])),
            Ok(()),
        ),
        (
            json_reply(200, &described(MODEL, &["embedContent"])),
            Err(Code::Invalid),
        ),
        (refusal(404, json!({})), Err(Code::ModelMissing)),
    ] {
        let server = Server::start(vec![reply]);
        let connector = connector();
        let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
        let provider = provider(&connector, model, secrets);
        let result = provider.check(MODEL, &CancellationToken::new()).await;
        assert_eq!(result.map_err(|e| failed(&e)), outcome);
        let received = server.received();
        assert_eq!(received.len(), 1);
        assert_eq!(
            (received[0].method.as_str(), received[0].path.as_str()),
            ("GET", "/v1beta/models/example-model")
        );
    }
}

#[tokio::test]
async fn the_models_offered_are_those_that_answer() {
    let server = Server::start(vec![
        json_reply(
            200,
            &json!({
                "models": [described("first", &["generateContent"]), described("embed", &["embedContent"])],
                "nextPageToken": "more",
            }),
        ),
        json_reply(
            200,
            &json!({ "models": [described("second", &["countTokens", "generateContent"])] }),
        ),
    ]);
    let connector = connector();
    let (model, secrets) = fixed(&connector, Provider::Gemini, &server);
    let provider = provider(&connector, model, secrets);
    let found = provider
        .list_models(&CancellationToken::new())
        .await
        .unwrap();
    let wanted = |id: &str| RemoteModel {
        id: id.to_owned(),
        context_tokens: Some(1_000_000),
    };
    assert_eq!(found, [wanted("first"), wanted("second")]);
    let paths: Vec<String> = server.received().into_iter().map(|r| r.path).collect();
    assert_eq!(
        paths,
        [
            "/v1beta/models?pageSize=1000",
            "/v1beta/models?pageSize=1000&pageToken=more"
        ]
    );
}
