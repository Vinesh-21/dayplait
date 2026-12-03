//! Wherever a key, a token, a header value, an address that holds a key or a proxy password could
//! turn up, it does not (FR-045, FR-047, SC-008, SC-015).
//!
//! Everything is done with invented secrets that are easy to find, and then every file, every
//! answer and every message is searched.

mod support;

use std::sync::{Arc, Mutex};

use dayplait_assistant::errors::Code;
use dayplait_assistant::providers::Stop;
use serde_json::json;
use support::lab::{listing, Lab};
use support::mock::Server;
use support::proxy::Mode;
use support::talk;

const KEY: &str = "SECRET-key-3c9f1a7e-4b2d";
const TOKEN: &str = "SECRET-token-8d1e5f20-77aa";
const HEADER: &str = "SECRET-header-61c0b9d4-e3f2";
const ADDRESS_PART: &str = "SECRETaddress1234567890abcdefgh";
const PASSWORD: &str = "SECRET-password-0a4c7e91-d58b";
const USER: &str = "SECRET-user-ann-5f60";
const ALL: [&str; 6] = [KEY, TOKEN, HEADER, ADDRESS_PART, PASSWORD, USER];

fn clean(what: &str, text: &str) {
    for secret in ALL {
        assert!(!text.contains(secret), "{secret} in {what}: {text}");
    }
}

/// Every file below a folder.
fn files(folder: &std::path::Path) -> Vec<(std::path::PathBuf, Vec<u8>)> {
    let mut found = Vec::new();
    let mut waiting = vec![folder.to_path_buf()];
    while let Some(next) = waiting.pop() {
        for entry in std::fs::read_dir(next).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                waiting.push(path);
            } else {
                let bytes = std::fs::read(&path).unwrap();
                found.push((path, bytes));
            }
        }
    }
    found
}

/// Log lines and panic messages, collected while the code runs.
struct Captured(Arc<Mutex<Vec<String>>>);

impl log::Log for Captured {
    fn enabled(&self, _: &log::Metadata) -> bool {
        true
    }
    fn log(&self, record: &log::Record) {
        self.0.lock().unwrap().push(format!("{}", record.args()));
    }
    fn flush(&self) {}
}

#[tokio::test]
async fn no_secret_is_written_to_a_file_shown_in_a_message_or_logged() {
    let lines = Arc::new(Mutex::new(Vec::new()));
    log::set_logger(Box::leak(Box::new(Captured(lines.clone())))).unwrap();
    log::set_max_level(log::LevelFilter::Trace);
    let panics = Arc::new(Mutex::new(Vec::new()));
    let seen = panics.clone();
    std::panic::set_hook(Box::new(move |info| {
        seen.lock().unwrap().push(info.to_string())
    }));

    let lab = Lab::new();
    let backend = lab.backend(vec![listing(), listing(), listing()]);
    let proxy = lab.proxy(Mode::Login(USER.into(), PASSWORD.into()), &backend);
    lab.trust(&lab.provider);
    let mut answers = Vec::new();

    // a key, a token with a header, an address holding a key, a session key, a variable
    let add = |entry: serde_json::Value| {
        lab.assistant
            .add_model(serde_json::from_value(entry).unwrap())
    };
    let claude = add(json!({ "name": "Claude", "provider": "anthropic", "model": "m", "credential": { "value": KEY } })).unwrap();
    let gateway = add(
        json!({ "name": "Gateway", "provider": "compatible", "model": "m",
        "address": "https://provider.test/v1", "credential": { "kind": "token", "value": TOKEN },
        "headers": [{ "name": "X-Team", "value": HEADER }] }),
    )
    .unwrap();
    let hidden = format!("https://provider.test/{ADDRESS_PART}/v1");
    let refused = add(
        json!({ "name": "Hidden", "provider": "compatible", "model": "m",
        "address": hidden, "credential": { "value": KEY } }),
    );
    answers.push(format!("{refused:?}"));
    assert_eq!(refused.unwrap_err().code, Code::ConfirmSecretAddress);
    let secret = add(
        json!({ "name": "Hidden", "provider": "compatible", "model": "m",
        "address": hidden, "credential": { "value": KEY }, "secretAddressOk": true }),
    )
    .unwrap();
    let passing = add(
        json!({ "name": "Passing", "provider": "openai", "model": "m",
        "credential": { "value": KEY }, "storage": "session" }),
    )
    .unwrap();
    let variable = add(
        json!({ "name": "Variable", "provider": "gemini", "model": "m",
        "storage": "env", "envNames": { "credential": "THE_KEY" } }),
    )
    .unwrap();
    lab.environment.set("THE_KEY", KEY);
    for model in [&claude, &gateway, &secret, &passing, &variable] {
        answers.push(serde_json::to_string(model).unwrap());
        lab.assistant.give_consent(&model.id).unwrap();
        answers.push(
            serde_json::to_string(&lab.assistant.describe_consent(&model.id).unwrap()).unwrap(),
        );
    }

    // a proxy with a login, kept three ways
    for way in ["automatic", "session", "env"] {
        lab.environment.set("P_USER", USER);
        lab.environment.set("P_PASSWORD", PASSWORD);
        let mut edit = json!({ "proxy": proxy.url(), "loginStorage": way });
        if way == "env" {
            edit["loginEnvNames"] = json!({ "user": "P_USER", "password": "P_PASSWORD" });
        } else {
            edit["login"] = json!({ "user": USER, "password": PASSWORD });
        }
        answers.push(
            serde_json::to_string(
                &lab.assistant
                    .set_network(serde_json::from_value(edit).unwrap())
                    .unwrap(),
            )
            .unwrap(),
        );
    }

    // tests, with the proxy, with a refusal, with the wrong key stored
    for model in [&gateway, &secret] {
        let result = lab.test(&model.id).await;
        answers.push(serde_json::to_string(&result).unwrap());
        answers.push(format!("{result:?}"));
        answers.push(
            serde_json::to_string(
                &lab.assistant
                    .list_remote(&model.id)
                    .await
                    .map_err(|e| e.message),
            )
            .unwrap(),
        );
    }
    lab.store.set(support::fixtures::Behaviour::Locked);
    answers.push(serde_json::to_string(&lab.test(&gateway.id).await).unwrap());
    lab.store.set(support::fixtures::Behaviour::Works);
    answers.push(serde_json::to_string(&lab.assistant.state()).unwrap());
    answers.push(serde_json::to_string(&lab.assistant.network_view().unwrap()).unwrap());

    // a request that fails in each way, as the provider tests do
    let failing = Server::start(vec![
        talk::refusal(401, json!({})),
        talk::refusal(429, json!({ "code": "insufficient_quota" })),
    ]);
    let connector = talk::connector();
    let (model, mut secrets) = talk::compatible(&failing);
    secrets.headers.insert(
        "X-Team".into(),
        dayplait_assistant::secrets::Secret::new(HEADER),
    );
    let provider = talk::provider(&connector, model, secrets);
    for _ in 0..2 {
        let answer = talk::ask(provider.as_ref(), "m", true).await;
        assert_ne!(answer.attempt.result.as_ref().ok(), Some(&Stop::Complete));
        answers.push(format!("{:?}", answer));
        answers.push(format!("{:?}", answer.attempt.result));
    }

    // what is shown
    for (number, text) in answers.iter().enumerate() {
        clean(&format!("answer {number}"), text);
    }
    // what is kept: settings, certificates, secret files, and everything else in the folder
    let found = files(lab.folder.path());
    assert!(found.len() >= 3, "settings and a certificate were written");
    for (path, bytes) in found {
        let text = String::from_utf8_lossy(&bytes);
        clean(&format!("{path:?}"), &text);
    }
    // and in the secure store, the only place a key may be, only the right accounts
    let accounts = lab.store.accounts();
    for account in &accounts {
        assert!(
            account == "proxy"
                || claude.id.as_str() == account
                || [&gateway, &secret].iter().any(|m| m.id.as_str() == account)
        );
    }
    // what was logged, and what a panic would have said
    for line in lines.lock().unwrap().iter() {
        clean("a log line", line);
    }
    for line in panics.lock().unwrap().iter() {
        clean("a panic message", line);
    }
    // the proxy was given its login, which is where it belongs
    assert!(proxy.asked().iter().any(|a| a.authorization.is_some()));
}
