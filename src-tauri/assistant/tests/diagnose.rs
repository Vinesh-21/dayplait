//! What a failed connection test says, for each thing that can go wrong (FR-056, FR-058, SC-012,
//! SC-016; contracts/network.md "Diagnosis"), through pretend company networks.

mod support;

use std::time::Duration;

use dayplait_assistant::config::Provider;
use dayplait_assistant::errors::{Code, Error};
use dayplait_assistant::net::proxy::{Computer, Route, Source};
use dayplait_assistant::net::{Timeouts, Way};
use dayplait_assistant::providers::Stop;
use serde_json::json;
use support::fixtures::{Behaviour, MARKER};
use support::lab::{listing, Lab, HOST};
use support::mock::{End, Reply, Server};
use support::proxy::Mode;
use support::talk;

const PASSWORD: &str = "invented-PASSWORD-9d2f";

/// What a test said, after checking that nothing private is in it.
fn error(result: &dayplait_assistant::service::TestResult) -> Error {
    let said = serde_json::to_string(result).unwrap();
    for private in [MARKER, PASSWORD, "provider says"] {
        assert!(!said.contains(private), "{private} in {said}");
    }
    result.error.clone().expect("a failure")
}

#[tokio::test]
async fn a_plain_connection_says_it_used_no_proxy() {
    let lab = Lab::new();
    let server = Server::start(vec![listing()]);
    let entry = json!({ "name": "Local", "provider": "compatible", "model": "example-model",
        "address": server.url("/v1"), "credential": { "value": MARKER } });
    let id = lab
        .assistant
        .add_model(serde_json::from_value(entry).unwrap())
        .unwrap()
        .id;
    lab.assistant.give_consent(&id).unwrap();
    let result = lab.test(&id).await;
    assert!(result.ok);
    let said = serde_json::to_value(&result.proxy).unwrap();
    assert_eq!(
        said,
        json!({ "server": null, "source": "none", "note": null })
    );
}

#[tokio::test]
async fn a_locked_store_a_missing_key_and_a_missing_variable_are_each_named() {
    let lab = Lab::new();
    let id = lab.model();
    lab.store.set(Behaviour::Locked);
    let result = lab.test(&id).await;
    assert_eq!(error(&result).code, Code::StoreLocked);
    assert!(error(&result).next.contains("Unlock"));
    assert_eq!(result.proxy.source, "none");
    lab.store.set(Behaviour::Blocked);
    assert_eq!(error(&lab.test(&id).await).code, Code::StoreBlocked);
    lab.store.set(Behaviour::Works);
    lab.assistant
        .keys()
        .remove(&id, dayplait_assistant::config::Storage::System)
        .unwrap();
    assert_eq!(error(&lab.test(&id).await).code, Code::NoKey);

    let entry = json!({ "name": "Variable", "provider": "compatible", "model": "m",
        "address": format!("https://{HOST}/v1"), "storage": "env",
        "credential": { "kind": "token" }, "envNames": { "credential": "COMPANY_TOKEN" } });
    let id = lab
        .assistant
        .add_model(serde_json::from_value(entry).unwrap())
        .unwrap()
        .id;
    lab.assistant.give_consent(&id).unwrap();
    let said = error(&lab.test(&id).await);
    assert_eq!(said.code, Code::EnvUnset);
    assert!(said.message.contains("COMPANY_TOKEN") && said.next.contains("terminal"));
    lab.environment.set("COMPANY_TOKEN", "  ");
    assert_eq!(error(&lab.test(&id).await).code, Code::EnvUnset);
}

#[tokio::test]
async fn a_proxy_set_by_a_script_alone_is_said_and_nothing_is_tried() {
    let lab = Lab::new();
    let id = lab.model();
    lab.assistant.set_computer_proxy_for_tests(Computer {
        script: Some("http://wpad.example.com/proxy.pac".into()),
        ..Computer::default()
    });
    let result = lab.test(&id).await;
    let said = error(&result);
    assert_eq!(said.code, Code::ProxyScript);
    assert!(said.next.contains("proxy address"));
    assert!(result.proxy.note.unwrap().contains("script"));
    // an address in the app puts that right
    let backend = lab.backend(vec![listing()]);
    let proxy = lab.proxy(Mode::Open, &backend);
    lab.trust(&lab.provider);
    lab.use_proxy(&proxy);
    assert!(lab.test(&id).await.ok);
}

#[tokio::test]
async fn automatic_detection_alone_is_not_used_and_the_test_says_so() {
    let lab = Lab::new();
    let id = lab.model();
    lab.assistant.set_computer_proxy_for_tests(Computer {
        detection: true,
        ..Computer::default()
    });
    lab.trust(&lab.provider);
    // nothing answers for provider.test, which is the same as being unable to connect
    let result = lab.test(&id).await;
    assert_eq!(result.proxy.source, "none");
    assert!(result.proxy.note.unwrap().contains("detection"));
}

#[tokio::test]
async fn where_the_proxy_came_from_is_named() {
    let lab = Lab::new();
    let backend = lab.backend(vec![listing(), listing(), listing(), listing()]);
    let proxy = lab.proxy(Mode::Open, &backend);
    let id = lab.model();
    lab.trust(&lab.provider);

    lab.environment.set("HTTP_PROXY", &proxy.address);
    let result = lab.test(&id).await;
    assert!(result.ok, "{:?}", result.error);
    assert_eq!(result.proxy.source, "environment");
    assert!(result.proxy.note.as_deref().unwrap().contains("HTTP_PROXY"));
    assert_eq!(result.proxy.server.as_deref(), Some(proxy.url().as_str()));

    lab.environment.set("NO_PROXY", "provider.test");
    let result = lab.test(&id).await;
    assert_eq!(result.proxy.source, "none");
    assert!(result.proxy.note.unwrap().contains("NO_PROXY"));
    lab.environment.unset("NO_PROXY");
    lab.environment.unset("HTTP_PROXY");

    lab.assistant.set_computer_proxy_for_tests(Computer {
        fixed: Some(proxy.address.clone()),
        ..Computer::default()
    });
    let result = lab.test(&id).await;
    assert!(result.ok, "{:?}", result.error);
    assert_eq!(result.proxy.source, "computer");

    // the app's own comes first
    let other = lab.proxy(Mode::Open, &backend);
    lab.use_proxy(&other);
    let result = lab.test(&id).await;
    assert_eq!(result.proxy.source, "app");
    assert_eq!(result.proxy.server.as_deref(), Some(other.url().as_str()));
    assert_eq!(other.asked().len(), 2, "the probe and the request");
}

#[tokio::test]
async fn a_proxy_that_cannot_be_reached_is_named_with_its_source() {
    let lab = Lab::new();
    let id = lab.model();
    let closed = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.local_addr().unwrap().to_string()
    };
    for address in [closed.as_str(), "no-such-proxy.invalid:8080"] {
        lab.environment.set("HTTPS_PROXY", address);
        let result = lab.test(&id).await;
        assert_eq!(error(&result).code, Code::ProxyUnreachable, "{address}");
        assert_eq!(result.proxy.source, "environment");
        assert!(result.proxy.server.unwrap().starts_with("http://"));
    }
}

#[tokio::test]
async fn a_login_that_is_needed_or_wrong_is_told_and_the_right_one_works() {
    let lab = Lab::new();
    let backend = lab.backend(vec![listing(), listing()]);
    let proxy = lab.proxy(Mode::Login("ann".into(), PASSWORD.into()), &backend);
    let id = lab.model();
    lab.trust(&lab.provider);
    lab.use_proxy(&proxy);

    let none = lab.test(&id).await;
    let said = error(&none);
    assert_eq!(said.code, Code::ProxyAuth);
    assert!(said.message.contains("login"));
    assert_eq!(none.proxy.source, "app");

    let wrong = json!({ "login": { "user": "ann", "password": "not it" } });
    lab.assistant
        .set_network(serde_json::from_value(wrong).unwrap())
        .unwrap();
    assert_eq!(error(&lab.test(&id).await).code, Code::ProxyAuth);

    let right = json!({ "proxy": proxy.url(), "login": { "user": "ann", "password": PASSWORD } });
    lab.assistant
        .set_network(serde_json::from_value(right).unwrap())
        .unwrap();
    let worked = lab.test(&id).await;
    assert!(worked.ok, "{:?}", worked.error);
    // the login went to the proxy only, and the service saw a request from a client with a key
    assert!(proxy
        .asked()
        .iter()
        .any(|asked| asked.authorization.is_some()));
    let seen = serde_json::to_string(&worked).unwrap();
    assert!(!seen.contains(PASSWORD) && !seen.contains("ann"));
    assert_eq!(backend.received().len(), 1);
    assert!(backend.received()[0]
        .header("authorization")
        .unwrap()
        .ends_with(MARKER));
    assert!(backend.received()[0]
        .header("proxy-authorization")
        .is_none());
}

#[tokio::test]
async fn a_windows_style_login_is_explained_with_what_to_do() {
    let lab = Lab::new();
    let backend = lab.backend(vec![]);
    let proxy = lab.proxy(Mode::WindowsOnly, &backend);
    let id = lab.model();
    lab.use_proxy(&proxy);
    let said = error(&lab.test(&id).await);
    assert_eq!(said.code, Code::ProxyAuth);
    assert!(said.message.contains("Windows-style"));
    for word in ["Cntlm", "forwarder", "not supported", "IT staff", "gateway"] {
        assert!(said.next.contains(word), "{word}: {}", said.next);
    }
}

#[tokio::test]
async fn an_address_that_is_blocked_is_said_with_both_causes() {
    let lab = Lab::new();
    let backend = lab.backend(vec![]);
    let id = lab.model();
    for mode in [Mode::Refuse(403), Mode::Refuse(502), Mode::Close] {
        let proxy = lab.proxy(mode, &backend);
        lab.use_proxy(&proxy);
        let said = error(&lab.test(&id).await);
        assert_eq!(said.code, Code::Blocked);
        assert!(said.message.contains("blocked") && said.message.contains("service refused"));
    }
}

#[tokio::test]
async fn a_web_page_where_data_was_expected_means_blocked() {
    let lab = Lab::new();
    let backend = lab.backend(vec![]);
    let page = || {
        Reply::ok("<html><body>Blocked by policy</body></html>").header("content-type", "text/html")
    };
    let proxy = lab.proxy(
        Mode::Inspect(lab.company.clone(), vec![page(), page()]),
        &backend,
    );
    let id = lab.model();
    lab.use_proxy(&proxy);
    lab.trust(&lab.company);
    assert_eq!(error(&lab.test(&id).await).code, Code::Blocked);
    // also as a refusal
    let refused = Reply::new(403)
        .header("content-type", "text/html")
        .piece(Duration::ZERO, "<html>no</html>");
    let proxy = lab.proxy(Mode::Inspect(lab.company.clone(), vec![refused]), &backend);
    lab.use_proxy(&proxy);
    assert_eq!(error(&lab.test(&id).await).code, Code::Blocked);
}

#[tokio::test]
async fn an_untrusted_certificate_says_whether_a_company_certificate_can_be_added() {
    let lab = Lab::new();
    let backend = lab.backend(vec![]);
    let proxy = lab.proxy(Mode::Open, &backend);
    let id = lab.model();
    lab.use_proxy(&proxy);
    let said = error(&lab.test(&id).await);
    assert_eq!(said.code, Code::Certificate);
    assert!(said.next.contains("company") && said.next.contains("certificate"));
}

#[tokio::test]
async fn no_internet_is_said_with_the_other_cause_too() {
    let lab = Lab::new();
    let entry = json!({ "name": "Nowhere", "provider": "compatible", "model": "m",
        "address": "https://provider.invalid/v1", "credential": { "value": MARKER } });
    let id = lab
        .assistant
        .add_model(serde_json::from_value(entry).unwrap())
        .unwrap()
        .id;
    lab.assistant.give_consent(&id).unwrap();
    let result = lab.test(&id).await;
    let said = error(&result);
    assert_eq!(said.code, Code::Offline);
    assert!(said.message.contains("no internet") || said.message.contains("There is no internet"));
    assert!(said.message.contains("blocks the address"));
    assert_eq!(result.proxy.source, "none");
}

#[tokio::test]
async fn a_service_that_does_not_answer_in_time_is_a_timeout() {
    let lab = Lab::new();
    let silent = Reply::new(200).end(End::Hang(Duration::from_secs(20)));
    let backend = lab.backend(vec![silent]);
    let proxy = lab.proxy(Mode::Open, &backend);
    let id = lab.model();
    lab.trust(&lab.provider);
    lab.use_proxy(&proxy);
    let began = std::time::Instant::now();
    let said = error(&lab.test(&id).await);
    assert_eq!(said.code, Code::Timeout);
    assert!(said.next.contains("streaming"));
    assert!(began.elapsed() < Duration::from_secs(8));
}

#[tokio::test]
async fn what_the_provider_says_has_its_own_name_through_the_whole_path() {
    for (status, code) in [
        (401, Code::Auth),
        (402, Code::Billing),
        (403, Code::Auth),
        (404, Code::ModelMissing),
        (429, Code::Rate),
        (500, Code::Service),
        (503, Code::Service),
    ] {
        let lab = Lab::new();
        let server = Server::start(vec![Reply::new(status)
            .header("content-type", "application/json")
            .piece(
                Duration::ZERO,
                &format!(r#"{{"error":{{"message":"provider says {MARKER}"}}}}"#),
            )]);
        lab.assistant
            .redirect_for_tests(Provider::Anthropic, &server.address)
            .unwrap();
        let entry = json!({ "name": "Claude", "provider": "anthropic", "model": "m",
            "credential": { "value": MARKER } });
        let id = lab
            .assistant
            .add_model(serde_json::from_value(entry).unwrap())
            .unwrap()
            .id;
        lab.assistant.give_consent(&id).unwrap();
        assert_eq!(error(&lab.test(&id).await).code, code, "{status}");
    }
}

/// A provider that reaches a service through the pretend network, as a request would.
fn through<'a>(
    lab: &'a Lab,
    connector: &'a dayplait_assistant::providers::Connector,
    proxy: &support::proxy::Proxy,
    streaming: bool,
) -> Box<dyn dayplait_assistant::providers::Provider + 'a> {
    use dayplait_assistant::net::address;
    let route = Route {
        proxy: Some(address::proxy(&proxy.url()).unwrap()),
        source: Source::App,
        note: None,
        login: None,
    };
    let (model, secrets) = {
        let (mut model, secrets) = support::talk::compatible(&Server::start(vec![]));
        model.address = Some(format!("https://{HOST}/v1"));
        model.server = Some(format!("https://{HOST}"));
        let mut secrets = secrets;
        secrets.server = format!("https://{HOST}");
        (model, secrets)
    };
    let way = Way::new(route, vec![lab.provider.der().to_vec()]);
    let mut model = model;
    dayplait_assistant::consent::give(&mut model);
    let permit = dayplait_assistant::consent::permit(&model, &Default::default()).unwrap();
    connector.connect(permit, secrets, way, streaming).unwrap()
}

fn quick() -> dayplait_assistant::providers::Connector {
    dayplait_assistant::providers::Connector::new(
        dayplait_assistant::net::Net::new(Timeouts {
            connect: Duration::from_secs(5),
            idle: Duration::from_millis(500),
            whole: Duration::from_secs(2),
            overall: Duration::from_secs(4),
        })
        .unwrap(),
    )
}

fn stream_text() -> String {
    let piece = |text: &str| {
        talk::event(
            &json!({ "choices": [{ "delta": { "content": text }, "finish_reason": null }] }),
        )
    };
    format!(
        "{}{}{}data: [DONE]\n\n",
        piece("{\"message\":"),
        piece("\"hi\"}"),
        talk::event(&json!({ "choices": [{ "delta": {}, "finish_reason": "stop" }] })),
    )
}

#[tokio::test]
async fn a_reply_held_back_by_a_proxy_is_a_timeout_that_says_to_turn_streaming_off() {
    let lab = Lab::new();
    let backend = lab.backend(vec![talk::events(&stream_text())]);
    let proxy = lab.proxy(Mode::Hold(Duration::from_secs(2)), &backend);
    let connector = quick();
    let provider = through(&lab, &connector, &proxy, true);
    let answer = talk::ask(provider.as_ref(), "example-model", true).await;
    assert_eq!(answer.code(), Code::Timeout);
    let said = answer.attempt.result.unwrap_err();
    assert!(said.next.contains("streaming"));
}

#[tokio::test]
async fn a_reply_that_breaks_off_part_way_is_said_to_have_broken() {
    let lab = Lab::new();
    let part = talk::event(&json!({ "choices": [{ "delta": { "content": "{\"mess" } }] }));
    let backend = lab.backend(vec![talk::events(&part).end(End::Cut)]);
    let proxy = lab.proxy(Mode::Open, &backend);
    let connector = quick();
    let provider = through(&lab, &connector, &proxy, true);
    let answer = talk::ask(provider.as_ref(), "example-model", true).await;
    assert_eq!(answer.code(), Code::StreamBroken);
    assert!(answer
        .attempt
        .result
        .unwrap_err()
        .next
        .contains("streaming"));
}

#[tokio::test]
async fn with_streaming_turned_off_replies_come_whole_through_the_same_proxy() {
    let lab = Lab::new();
    let whole = talk::json_reply(
        200,
        &json!({ "choices": [{ "message": { "content": "{\"message\":\"hi\"}" }, "finish_reason": "stop" }] }),
    );
    let backend = lab.backend(vec![whole]);
    let proxy = lab.proxy(Mode::Hold(Duration::from_millis(100)), &backend);
    let connector = quick();
    let provider = through(&lab, &connector, &proxy, false);
    // the caller asks for pieces; the setting says no
    let answer = talk::ask(provider.as_ref(), "example-model", true).await;
    assert_eq!(answer.stop(), Stop::Complete);
    assert_eq!(answer.pieces, ["{\"message\":\"hi\"}"]);
    let body: serde_json::Value = serde_json::from_slice(&backend.received()[0].body).unwrap();
    assert_eq!(body["stream"], json!(false));
    assert_eq!(answer.attempt.bodies.len(), 1);
    assert!(answer.attempt.bodies[0].contains("\"stream\":false"));
}
