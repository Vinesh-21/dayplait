//! What the page is told about the assistant, and turning it off (FR-017, FR-059).

mod support;

use dayplait_assistant::config::{self, AssistantConfig, Storage};
use dayplait_assistant::errors::Code;
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::Assistant;
use serde_json::json;
use support::fixtures::{gateway, model, Behaviour, Environment, Folder, Pretend, MARKER};

fn assistant(folder: &Folder) -> (Assistant, Pretend) {
    let system = Pretend::new(Behaviour::Works);
    let keys = Keys::new(
        Box::new(system.clone()),
        None,
        Box::new(Environment::default()),
    );
    (Assistant::new(folder.path(), keys), system)
}

#[test]
fn before_set_up_it_is_on_with_no_model_and_nothing_is_written() {
    let folder = Folder::new();
    let (assistant, store) = assistant(&folder);
    assert_eq!(
        serde_json::to_value(assistant.state()).unwrap(),
        json!({
            "enabled": true,
            "problem": null,
            "models": [],
            "selected": null,
            "network": { "proxy": null, "hasProxyLogin": false, "loginStorage": null, "certificates": [], "streaming": true },
            "session": { "modelId": null, "requests": [], "hasConversation": false }
        })
    );
    assert!(folder.files().is_empty());
    assert!(store.accounts().is_empty());
}

#[test]
fn turning_it_off_is_remembered_and_cancels_what_is_running() {
    let folder = Folder::new();
    let (assistant, _) = assistant(&folder);
    let running = assistant.request_token();
    assert!(!assistant.set_enabled(false).unwrap().enabled);
    assert!(running.is_cancelled());
    assert!(
        assistant.request_token().is_cancelled(),
        "nothing may start while off"
    );
    let (again, _) = self::assistant(&folder);
    assert!(!again.state().enabled);
    assert!(again.set_enabled(true).unwrap().enabled);
    assert!(!again.request_token().is_cancelled());
    // turning it on does not cancel what is running
    let running = again.request_token();
    again.set_enabled(true).unwrap();
    assert!(!running.is_cancelled());
}

#[test]
fn an_assistant_that_was_left_off_starts_nothing() {
    let folder = Folder::new();
    assistant(&folder).0.set_enabled(false).unwrap();
    assert!(assistant(&folder).0.request_token().is_cancelled());
}

#[test]
fn a_damaged_file_is_reported_and_kept() {
    let folder = Folder::new();
    let file = folder.path().join("assistant.json");
    std::fs::write(&file, "not settings").unwrap();
    let (assistant, _) = assistant(&folder);
    let state = assistant.state();
    assert_eq!(state.problem.unwrap().code, Code::SettingsDamaged);
    assert!(!state.enabled);
    assert!(assistant.request_token().is_cancelled());
    for on in [true, false] {
        let result = assistant.set_enabled(on).map(|_| ());
        assert_eq!(result.map_err(|e| e.code), Err(Code::SettingsDamaged));
    }
    assert_eq!(std::fs::read_to_string(file).unwrap(), "not settings");
}

#[test]
fn the_page_is_told_where_models_run_and_keys_are_but_no_secret() {
    let folder = Folder::new();
    let mut config = AssistantConfig::default();
    let first = model("Claude");
    let mut second = gateway("Gateway");
    second.secret_address = true;
    second.address = None;
    second.storage = Some(Storage::Env);
    second.env_names = Some(
        [
            ("address", "GATEWAY_ADDRESS"),
            ("credential", "GATEWAY_KEY"),
        ]
        .map(|(a, b)| (a.to_owned(), b.to_owned()))
        .into(),
    );
    config.selected = Some(second.id.clone());
    config.models = vec![first, second];
    config::save(&folder.path().join("assistant.json"), &config).unwrap();
    let (assistant, _) = assistant(&folder);
    let state = serde_json::to_value(assistant.state()).unwrap();
    assert_eq!(state["models"][0]["runs"], "cloud");
    assert_eq!(state["models"][0]["agreed"], false);
    assert_eq!(state["models"][0]["storage"], "system");
    assert_eq!(state["models"][1]["storage"], "env");
    assert_eq!(state["models"][1]["address"], json!(null));
    assert_eq!(state["models"][1]["server"], "https://gateway.example.com");
    assert_eq!(state["selected"], state["models"][1]["id"]);
    let said = state.to_string();
    for private in [MARKER, "keyId", "envNames", "GATEWAY_ADDRESS"] {
        assert!(!said.contains(private), "{private} in {said}");
    }
}
