//! OpenAI, compatible and gateway services, and Azure OpenAI (contracts/providers.md; research.md
//! R6), against a pretend service on this computer.

mod support;

use dayplait_assistant::config::{Credential, Model, Provider};
use dayplait_assistant::errors::Code;
use dayplait_assistant::providers::Stop;
use dayplait_assistant::secrets::{Secret, SecretBundle};
use serde_json::{json, Value};
use support::fixtures::MARKER;
use support::mock::{End, Received, Reply, Server};
use support::talk::*;
use tokio_util::sync::CancellationToken;

const MODEL: &str = "example-model";

#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    OpenAi,
    Compatible,
    Azure,
}

const KINDS: [Kind; 3] = [Kind::OpenAi, Kind::Compatible, Kind::Azure];

impl Kind {
    fn pointed_at(
        self,
        connector: &dayplait_assistant::providers::Connector,
        server: &Server,
    ) -> (Model, SecretBundle) {
        match self {
            Self::OpenAi => fixed(connector, Provider::OpenAi, server),
            Self::Compatible => compatible(server),
            Self::Azure => azure(server),
        }
    }
}

fn chunk(delta: Value, finish: Value) -> String {
    event(&json!({
        "object": "chat.completion.chunk",
        "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
    }))
}

fn reply_text(finish: &str) -> String {
    format!(
        "{}{}{}{}{}data: [DONE]\n\n",
        // a piece with no choices, as Azure's first
        event(&json!({ "choices": [], "prompt_filter_results": [] })),
        chunk(json!({ "role": "assistant", "content": "" }), Value::Null),
        chunk(json!({ "content": "{\"message\":\"Héllo " }), Value::Null),
        chunk(json!({ "content": "✓\"}" }), Value::Null),
        chunk(json!({}), json!(finish)),
    )
}

fn whole(finish: &str) -> Reply {
    json_reply(
        200,
        &json!({ "choices": [{
            "message": { "role": "assistant", "content": "{\"message\":\"Héllo ✓\"}", "refusal": null },
            "finish_reason": finish,
        }] }),
    )
}

fn body(received: &Received) -> Value {
    serde_json::from_slice(&received.body).unwrap()
}

fn schema_format() -> Value {
    json!({
        "type": "json_schema",
        "json_schema": { "name": "answer", "strict": true, "schema": schema() },
    })
}

fn messages() -> Value {
    json!([
        { "role": "system", "content": INSTRUCTIONS },
        { "role": "user", "content": DATA },
    ])
}

/// Asks once and returns the one request made.
async fn one_request(kind: Kind, stream: bool) -> Received {
    let reply = if stream {
        streamed(&reply_text("stop"))
    } else {
        whole("stop")
    };
    let server = Server::start(vec![reply]);
    let connector = connector();
    let (model, secrets) = kind.pointed_at(&connector, &server);
    let name = model.model.clone();
    let provider = provider(&connector, model, secrets);
    let answer = ask(provider.as_ref(), &name, stream).await;
    assert_eq!(answer.stop(), Stop::Complete, "{kind:?}");
    assert_eq!(answer.text(), "{\"message\":\"Héllo ✓\"}");
    let mut received = server.received();
    assert_eq!(received.len(), 1);
    let request = received.remove(0);
    assert_eq!(
        answer.attempt.bodies,
        [String::from_utf8(request.body.clone()).unwrap()]
    );
    private_free(&answer.attempt.bodies[0]);
    assert_eq!(request.method, "POST");
    assert_eq!(request.header("content-type"), Some("application/json"));
    assert_eq!(request.header("user-agent"), Some("Dayplait"));
    request
}

#[tokio::test]
async fn openai_is_asked_as_documented() {
    for stream in [true, false] {
        let request = one_request(Kind::OpenAi, stream).await;
        assert_eq!(request.path, "/v1/chat/completions");
        assert_eq!(
            request.header("authorization"),
            Some(format!("Bearer {MARKER}").as_str())
        );
        assert_eq!(request.header("api-key"), None);
        assert_eq!(
            body(&request),
            json!({
                "model": MODEL,
                "messages": messages(),
                "stream": stream,
                "response_format": schema_format(),
                "max_completion_tokens": 16000,
            })
        );
    }
}

#[tokio::test]
async fn a_compatible_service_is_asked_at_its_own_address() {
    for stream in [true, false] {
        let request = one_request(Kind::Compatible, stream).await;
        assert_eq!(request.path, "/v1/chat/completions");
        assert_eq!(
            request.header("authorization"),
            Some(format!("Bearer {MARKER}").as_str())
        );
        assert_eq!(
            body(&request),
            json!({
                "model": MODEL,
                "messages": messages(),
                "stream": stream,
                "response_format": schema_format(),
                "max_tokens": 16000,
            })
        );
    }
}

#[tokio::test]
async fn azure_is_asked_by_deployment_with_its_own_key_header() {
    for stream in [true, false] {
        let request = one_request(Kind::Azure, stream).await;
        assert_eq!(
            request.path,
            "/openai/deployments/my-deployment/chat/completions?api-version=2024-10-21"
        );
        assert_eq!(request.header("api-key"), Some(MARKER));
        assert_eq!(request.header("authorization"), None);
        assert_eq!(
            body(&request),
            json!({
                "messages": messages(),
                "stream": stream,
                "response_format": schema_format(),
                "max_completion_tokens": 16000,
            })
        );
    }
}

#[tokio::test]
async fn a_gateway_gets_its_token_and_headers() {
    for credential in [Credential::Key, Credential::Token, Credential::None] {
        let server = Server::start(vec![whole("stop")]);
        let connector = connector();
        let (mut model, mut secrets) = compatible(&server);
        model.credential = credential;
        if credential == Credential::None {
            secrets.credential = None;
        }
        with_header(&mut model, &mut secrets, "X-Team");
        let provider = provider(&connector, model, secrets);
        assert_eq!(
            ask(provider.as_ref(), MODEL, false).await.stop(),
            Stop::Complete
        );
        let request = &server.received()[0];
        assert_eq!(request.header("x-team"), Some(HEADER_MARKER));
        let expected = (credential != Credential::None).then(|| format!("Bearer {MARKER}"));
        assert_eq!(request.header("authorization"), expected.as_deref());
        private_free(&String::from_utf8_lossy(&request.body));
    }
}

#[tokio::test]
async fn an_address_that_holds_a_key_keeps_its_query_at_the_end() {
    let server = Server::start(vec![whole("stop")]);
    let connector = connector();
    let (mut model, mut secrets) = compatible(&server);
    model.address = None;
    model.secret_address = true;
    secrets.address = Some(Secret::new(server.url("/relay/v1?code=abc")));
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, false).await.stop(),
        Stop::Complete
    );
    assert_eq!(
        server.received()[0].path,
        "/relay/v1/chat/completions?code=abc"
    );
}

#[tokio::test]
async fn an_address_on_another_server_than_the_keys_is_refused() {
    let server = Server::start(vec![]);
    let other = Server::start(vec![]);
    let connector = connector();
    let (mut model, mut secrets) = compatible(&server);
    model.address = None;
    model.secret_address = true;
    // as a variable holding the address might come to say
    secrets.address = Some(Secret::new(other.url("/v1")));
    dayplait_assistant::consent::give(&mut model);
    let permit = dayplait_assistant::consent::permit(&model, &Default::default()).unwrap();
    let refused = connector
        .connect(permit, secrets, dayplait_assistant::net::Way::plain(), true)
        .map(|_| ());
    assert_eq!(refused.map_err(|e| failed(&e)), Err(Code::NoKey));
    assert!(server.received().is_empty() && other.received().is_empty());
}

#[tokio::test]
async fn refusals_and_cut_off_answers_are_told_apart() {
    for kind in KINDS {
        for (finish, stop) in [
            ("length", Stop::CutOff),
            ("content_filter", Stop::Refused),
            ("tool_calls", Stop::CutOff),
        ] {
            let server = Server::start(vec![events(&reply_text(finish)), whole(finish)]);
            let connector = connector();
            let (model, secrets) = kind.pointed_at(&connector, &server);
            let provider = provider(&connector, model, secrets);
            assert_eq!(ask(provider.as_ref(), MODEL, true).await.stop(), stop);
            assert_eq!(ask(provider.as_ref(), MODEL, false).await.stop(), stop);
        }
    }
    let refused = format!(
        "{}{}data: [DONE]\n\n",
        chunk(json!({ "refusal": "I will not." }), Value::Null),
        chunk(json!({}), json!("stop")),
    );
    let server = Server::start(vec![
        events(&refused),
        json_reply(
            200,
            &json!({ "choices": [{
                "message": { "content": null, "refusal": "I will not." },
                "finish_reason": "stop",
            }] }),
        ),
        refusal(400, json!({ "code": "content_filter" })),
    ]);
    let connector = connector();
    let (model, secrets) = Kind::Azure.pointed_at(&connector, &server);
    let provider = provider(&connector, model, secrets);
    for stream in [true, false, true] {
        let answer = ask(provider.as_ref(), MODEL, stream).await;
        assert_eq!(answer.stop(), Stop::Refused);
        assert_eq!(answer.text(), "");
    }
}

#[tokio::test]
async fn a_stream_without_its_closing_line_still_ends_where_it_says() {
    let all = reply_text("stop").replace("data: [DONE]\n\n", "");
    let server = Server::start(vec![events(&all)]);
    let connector = connector();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, true).await.stop(),
        Stop::Complete
    );
}

fn unsupported_format() -> Reply {
    json_reply(
        400,
        &json!({ "error": { "message": "Unsupported parameter: response_format" } }),
    )
}

#[tokio::test]
async fn a_service_that_rejects_the_reply_format_is_asked_in_weaker_ways() {
    let server = Server::start(vec![
        unsupported_format(),
        json_reply(422, &json!({ "detail": "json_object is not supported" })),
        events(&reply_text("stop")),
    ]);
    let connector = connector();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    let answer = ask(provider.as_ref(), MODEL, true).await;
    assert_eq!(answer.stop(), Stop::Complete);
    let received = server.received();
    assert_eq!(received.len(), 3);
    assert_eq!(body(&received[0])["response_format"], schema_format());
    assert_eq!(
        body(&received[1])["response_format"],
        json!({ "type": "json_object" })
    );
    assert_eq!(body(&received[2]).get("response_format"), None);
    for request in &received {
        // the same model, and the same content
        assert_eq!(body(request)["model"], json!(MODEL));
        assert_eq!(body(request)["messages"], messages());
    }
    // each attempt is on record
    let sent: Vec<String> = received
        .iter()
        .map(|r| String::from_utf8(r.body.clone()).unwrap())
        .collect();
    assert_eq!(answer.attempt.bodies, sent);
}

#[tokio::test]
async fn only_a_compatible_service_is_asked_again_and_only_about_the_format() {
    for (kind, reply, requests) in [
        (Kind::OpenAi, unsupported_format(), 1),
        (Kind::Azure, unsupported_format(), 1),
        (
            Kind::Compatible,
            refusal(400, json!({ "type": "invalid_request_error" })),
            1,
        ),
        (
            Kind::Compatible,
            refusal(401, json!({ "type": "response_format" })),
            1,
        ),
    ] {
        let server = Server::start(vec![reply, whole("stop")]);
        let connector = connector();
        let (model, secrets) = kind.pointed_at(&connector, &server);
        let provider = provider(&connector, model, secrets);
        let answer = ask(provider.as_ref(), MODEL, false).await;
        assert!(answer.attempt.result.is_err());
        assert_eq!(server.received().len(), requests, "{kind:?}");
    }
    // and no more than twice
    let server = Server::start(vec![
        unsupported_format(),
        unsupported_format(),
        unsupported_format(),
        whole("stop"),
    ]);
    let connector = connector();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    let answer = ask(provider.as_ref(), MODEL, false).await;
    assert_eq!(
        answer.attempt.result.map_err(|e| e.code),
        Err(Code::Service)
    );
    assert_eq!(server.received().len(), 3);
}

#[tokio::test]
async fn each_refused_request_has_its_own_meaning_and_is_not_repeated() {
    for kind in KINDS {
        for (status, error, code) in [
            (400, json!({}), Code::Service),
            (
                400,
                json!({ "code": "context_length_exceeded" }),
                Code::TooLarge,
            ),
            (401, json!({}), Code::Auth),
            (402, json!({}), Code::Billing),
            (403, json!({}), Code::Auth),
            (
                404,
                json!({ "code": "DeploymentNotFound" }),
                Code::ModelMissing,
            ),
            (413, json!({}), Code::TooLarge),
            (429, json!({ "type": "rate_limit_error" }), Code::Rate),
            (429, json!({ "type": "insufficient_quota" }), Code::Billing),
            (
                429,
                json!({ "code": "credit_balance_exhausted" }),
                Code::Billing,
            ),
            (
                429,
                json!({ "code": "project_spend_limit_exceeded" }),
                Code::Billing,
            ),
            (500, json!({}), Code::Service),
            (503, json!({}), Code::Service),
        ] {
            let server = Server::start(vec![refusal(status, error)]);
            let connector = connector();
            let (model, secrets) = kind.pointed_at(&connector, &server);
            let provider = provider(&connector, model, secrets);
            let answer = ask(provider.as_ref(), MODEL, true).await;
            assert_eq!(answer.code(), code, "{kind:?} {status}");
            assert_eq!(server.received().len(), 1);
        }
    }
}

#[tokio::test]
async fn a_stream_that_fails_or_breaks_off_is_reported() {
    let part = chunk(json!({ "content": "{\"mess" }), Value::Null);
    let failing = |kind: &str| {
        format!(
            "{part}{}",
            event(
                &json!({ "error": { "type": kind, "message": format!("provider says {MARKER}") } })
            )
        )
    };
    for (reply, code) in [
        (events(&failing("rate_limit_error")), Code::Rate),
        (events(&failing("insufficient_quota")), Code::Billing),
        (events(&failing("server_error")), Code::Service),
        (events(&failing("other")), Code::StreamBroken),
        (events(&part), Code::StreamBroken),
        (
            events(&format!("{part}data: [DONE]\n\n")),
            Code::StreamBroken,
        ),
        (events(&part).end(End::Cut), Code::StreamBroken),
    ] {
        let server = Server::start(vec![reply]);
        let connector = connector();
        let (model, secrets) = compatible(&server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(ask(provider.as_ref(), MODEL, true).await.code(), code);
    }
    let server = Server::start(vec![Reply::ok("<html>blocked</html>")]);
    let connector = connector();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, false).await.code(),
        Code::Service
    );
}

#[tokio::test]
async fn a_redirect_is_not_followed() {
    for kind in KINDS {
        let elsewhere = Server::start(vec![whole("stop")]);
        let server = Server::start(vec![
            Reply::new(307).header("location", &elsewhere.url("/v1/chat/completions"))
        ]);
        let connector = connector();
        let (model, secrets) = kind.pointed_at(&connector, &server);
        let provider = provider(&connector, model, secrets);
        assert_eq!(
            ask(provider.as_ref(), MODEL, true).await.code(),
            Code::Service
        );
        assert!(elsewhere.received().is_empty());
    }
}

#[tokio::test]
async fn cancelling_stops_at_once() {
    let server = Server::start(vec![silent(&chunk(json!({ "content": "{" }), Value::Null))]);
    let connector = connector();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    cancelled_promptly(provider.as_ref(), MODEL).await;
}

#[tokio::test]
async fn a_service_that_stops_answering_times_out() {
    let server = Server::start(vec![silent(&chunk(json!({ "content": "{" }), Value::Null))]);
    let connector = impatient();
    let (model, secrets) = compatible(&server);
    let provider = provider(&connector, model, secrets);
    assert_eq!(
        ask(provider.as_ref(), MODEL, true).await.code(),
        Code::Timeout
    );
}

/// Tests a model and returns the outcome and the requests made.
async fn check(kind: Kind, replies: Vec<Reply>) -> (Result<(), Code>, Vec<Received>) {
    let server = Server::start(replies);
    let connector = connector();
    let (model, secrets) = kind.pointed_at(&connector, &server);
    let name = model.model.clone();
    let provider = provider(&connector, model, secrets);
    let result = provider.check(&name, &CancellationToken::new()).await;
    (result.map_err(|e| failed(&e)), server.received())
}

/// The smallest request holds nothing but fixed words.
fn is_smallest(request: &Received) {
    let sent = body(request);
    assert_eq!(
        sent["messages"],
        json!([{ "role": "user", "content": "Reply with the word OK." }])
    );
    assert_eq!(sent["stream"], json!(false));
    assert_eq!(sent.get("response_format"), None);
}

#[tokio::test]
async fn openai_is_tested_by_asking_about_the_model() {
    let found = json_reply(200, &json!({ "id": MODEL, "object": "model" }));
    let (result, requests) = check(Kind::OpenAi, vec![found]).await;
    assert_eq!(result, Ok(()));
    assert_eq!(requests.len(), 1);
    assert_eq!(
        (requests[0].method.as_str(), requests[0].path.as_str()),
        ("GET", "/v1/models/example-model")
    );
    let (result, _) = check(Kind::OpenAi, vec![refusal(404, json!({}))]).await;
    assert_eq!(result, Err(Code::ModelMissing));
}

#[tokio::test]
async fn a_compatible_service_is_tested_by_its_list_or_else_by_the_smallest_request() {
    let list = |id: &str| json_reply(200, &json!({ "data": [{ "id": id }] }));
    let (result, requests) = check(Kind::Compatible, vec![list(MODEL)]).await;
    assert_eq!(result, Ok(()));
    assert_eq!(requests.len(), 1);
    assert_eq!(requests[0].path, "/v1/models");

    for first in [
        list("another"),
        refusal(404, json!({})),
        refusal(405, json!({})),
        Reply::ok("not a list"),
    ] {
        let (result, requests) = check(Kind::Compatible, vec![first, whole("stop")]).await;
        assert_eq!(result, Ok(()));
        assert_eq!(requests.len(), 2);
        is_smallest(&requests[1]);
        assert_eq!(body(&requests[1])["model"], json!(MODEL));
    }

    let (result, requests) = check(Kind::Compatible, vec![refusal(401, json!({}))]).await;
    assert_eq!((result, requests.len()), (Err(Code::Auth), 1));
    let missing = vec![list("another"), refusal(404, json!({}))];
    let (result, _) = check(Kind::Compatible, missing).await;
    assert_eq!(result, Err(Code::ModelMissing));
}

#[tokio::test]
async fn azure_is_tested_by_the_smallest_request() {
    let (result, requests) = check(Kind::Azure, vec![whole("length")]).await;
    assert_eq!(result, Ok(()));
    assert_eq!(requests.len(), 1);
    is_smallest(&requests[0]);
    assert!(requests[0]
        .path
        .starts_with("/openai/deployments/my-deployment/"));
    let (result, _) = check(Kind::Azure, vec![refusal(401, json!({}))]).await;
    assert_eq!(result, Err(Code::Auth));
}

#[tokio::test]
async fn models_are_listed_where_there_is_a_list() {
    for kind in [Kind::OpenAi, Kind::Compatible] {
        let server = Server::start(vec![json_reply(
            200,
            &json!({ "data": [{ "id": "one" }, { "id": "two" }] }),
        )]);
        let connector = connector();
        let (model, secrets) = kind.pointed_at(&connector, &server);
        let provider = provider(&connector, model, secrets);
        let found = provider
            .list_models(&CancellationToken::new())
            .await
            .unwrap();
        let ids: Vec<&str> = found.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["one", "two"]);
        assert_eq!(server.received()[0].path, "/v1/models");
    }
    let server = Server::start(vec![]);
    let connector = connector();
    let (model, secrets) = azure(&server);
    let provider = provider(&connector, model, secrets);
    let none = provider.list_models(&CancellationToken::new()).await;
    assert_eq!(none.map_err(|e| e.code), Err(Code::Invalid));
    assert!(server.received().is_empty());
}
