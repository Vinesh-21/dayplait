//! assistant.json: what is accepted, what makes it damaged, and how it is written.
//! The rules are in specs/002-ai-assistant/data-model.md.

mod support;

use dayplait_assistant::config::{self, AssistantConfig, Certificate, Credential, Id, Provider};
use dayplait_assistant::errors::Code;
use serde_json::{json, Value};
use support::fixtures::{gateway, model, Folder};

fn path(folder: &Folder) -> std::path::PathBuf {
    folder.path().join("assistant.json")
}

fn write(folder: &Folder, value: &Value) {
    std::fs::write(path(folder), serde_json::to_vec_pretty(value).unwrap()).unwrap();
}

/// Settings holding a Claude model, a gateway, a proxy with a login and a certificate.
fn full() -> AssistantConfig {
    let first = model("Claude");
    let second = gateway("Company gateway");
    let fingerprint = "ab".repeat(32);
    let mut config = AssistantConfig {
        selected: Some(first.id.clone()),
        models: vec![first, second],
        ..AssistantConfig::default()
    };
    config.network.proxy = Some("http://proxy.example.com:8080".into());
    config.network.proxy_login = Some(config::ProxyLogin {
        storage: config::Storage::System,
        key_id: Id::random(),
        env_names: None,
    });
    config.network.certificates = vec![Certificate {
        file: format!("{fingerprint}.pem"),
        subject: "CN=Example Company Root".into(),
        fingerprint,
    }];
    config
}

fn as_json(config: &AssistantConfig) -> Value {
    serde_json::to_value(config).unwrap()
}

/// Loading these settings must report them as damaged and leave the file as it is, and saving over
/// them must be refused.
fn assert_damaged(value: Value, what: &str) {
    let folder = Folder::new();
    write(&folder, &value);
    let before = std::fs::read(path(&folder)).unwrap();
    let loaded = config::load(&path(&folder));
    assert_eq!(
        loaded.map(|_| ()).map_err(|e| e.code),
        Err(Code::SettingsDamaged),
        "{what}"
    );
    let saved = config::save(&path(&folder), &AssistantConfig::default());
    assert_eq!(
        saved.map_err(|e| e.code),
        Err(Code::SettingsDamaged),
        "{what}"
    );
    assert_eq!(std::fs::read(path(&folder)).unwrap(), before, "{what}");
}

/// The full settings with one value changed.
fn changed(pointer: &str, value: Value) -> Value {
    let mut json = as_json(&full());
    *json
        .pointer_mut(pointer)
        .unwrap_or_else(|| panic!("no {pointer}")) = value;
    json
}

#[test]
fn a_missing_file_means_not_set_up() {
    let folder = Folder::new();
    assert!(config::load(&path(&folder)).unwrap().is_none());
    assert!(!path(&folder).exists(), "looking creates nothing");
}

#[test]
fn defaults_match_the_data_model() {
    let config = AssistantConfig::default();
    assert_eq!(
        as_json(&config),
        json!({
            "version": 1,
            "enabled": true,
            "ollamaAddress": "http://127.0.0.1:11434",
            "models": [],
            "selected": null,
            "network": { "proxy": null, "proxyLogin": null, "certificates": [], "streaming": true }
        })
    );
}

#[test]
fn what_is_saved_is_loaded_again_with_the_documented_names() {
    let folder = Folder::new();
    let config = full();
    config::save(&path(&folder), &config).unwrap();
    assert_eq!(config::load(&path(&folder)).unwrap().unwrap(), config);
    let stored: Value = serde_json::from_slice(&std::fs::read(path(&folder)).unwrap()).unwrap();
    let model = stored["models"][0].as_object().unwrap();
    for name in [
        "id",
        "name",
        "provider",
        "model",
        "address",
        "secretAddress",
        "server",
        "apiVersion",
        "credential",
        "headerNames",
        "storage",
        "envNames",
        "keyId",
        "contextTokens",
        "consent",
    ] {
        assert!(model.contains_key(name), "{name}");
    }
    assert_eq!(model.len(), 15, "nothing else is stored about a model");
}

#[test]
fn saving_replaces_the_file_whole_and_leaves_nothing_behind() {
    let folder = Folder::new();
    let nested = folder.path().join("not yet there").join("assistant.json");
    config::save(&nested, &full()).unwrap();
    config::save(&nested, &AssistantConfig::default()).unwrap();
    let files: Vec<_> = folder.files().into_iter().map(|(path, _)| path).collect();
    assert_eq!(files, [nested]);
}

#[test]
fn invalid_settings_are_not_written() {
    let folder = Folder::new();
    let mut config = full();
    config.models[0].name = String::new();
    let saved = config::save(&path(&folder), &config);
    assert_eq!(saved.map_err(|e| e.code), Err(Code::Invalid));
    assert!(!path(&folder).exists());
}

#[test]
fn a_file_that_cannot_be_understood_is_damaged() {
    for text in ["", "{", "[]", "null", "{\"version\":1}"] {
        let folder = Folder::new();
        std::fs::write(path(&folder), text).unwrap();
        assert_eq!(
            config::load(&path(&folder)).map_err(|e| e.code),
            Err(Code::SettingsDamaged),
            "{text:?}"
        );
    }
    let folder = Folder::new();
    std::fs::write(path(&folder), vec![b' '; 2 * 1024 * 1024]).unwrap();
    assert!(config::load(&path(&folder)).is_err(), "far too large");
}

#[test]
fn unknown_entries_are_not_silently_dropped() {
    let mut json = as_json(&full());
    json["surprise"] = json!(true);
    assert_damaged(json, "unknown setting");
    let mut json = as_json(&full());
    json["models"][0]["apiKey"] = json!("secret");
    assert_damaged(json, "unknown model entry");
}

#[test]
fn settings_limits() {
    assert_damaged(changed("/version", json!(2)), "a later version");
    assert_damaged(changed("/enabled", json!("yes")), "enabled");
    for address in [
        "https://example.com",
        "http://example.com",
        "ftp://127.0.0.1",
    ] {
        assert_damaged(changed("/ollamaAddress", json!(address)), address);
    }
    assert_damaged(
        changed("/selected", json!(Id::random().as_str())),
        "no such model",
    );

    let mut many = full();
    many.models = (0..21).map(|n| model(&format!("Model {n}"))).collect();
    many.selected = None;
    assert_damaged(as_json(&many), "more than 20 models");
    many.models.pop();
    let folder = Folder::new();
    config::save(&path(&folder), &many).unwrap();
}

#[test]
fn identifiers_name_files_so_only_the_stated_form_is_accepted() {
    for id in [
        "",
        "short",
        "UPPERCASE1",
        "with-hyphen1",
        "../../etc/passwd",
        "..",
        "abcdefgh/ijk",
        "abcdefgh\\ijk",
        "abcdefgh.bin",
        "abcd efgh",
        "abcdefghé",
        &"a".repeat(33),
    ] {
        assert!(Id::try_from(id.to_owned()).is_err(), "{id:?}");
        let mut json = as_json(&full());
        json["models"][0]["id"] = json!(id);
        json["selected"] = json!(null);
        assert_damaged(json, id);
        assert_damaged(changed("/models/0/keyId", json!(id)), id);
        assert_damaged(changed("/network/proxyLogin/keyId", json!(id)), id);
    }
    assert!(Id::try_from("a".repeat(8)).is_ok());
    assert!(Id::try_from("0".repeat(32)).is_ok());
    assert_ne!(Id::random(), Id::random());
    assert_eq!(Id::random().as_str().len(), 32);
}

#[test]
fn two_models_cannot_share_an_identifier_or_a_name() {
    let mut config = full();
    config.models[1].id = config.models[0].id.clone();
    assert_damaged(as_json(&config), "same identifier");
    assert_damaged(changed("/models/1/name", json!("cLaUdE")), "same name");
}

#[test]
fn model_limits() {
    let cases: Vec<(&str, Value)> = vec![
        ("/models/0/name", json!("")),
        ("/models/0/name", json!("n".repeat(61))),
        ("/models/0/provider", json!("someone")),
        // local models come with the stable release (FR-064)
        ("/models/0/provider", json!("ollama")),
        ("/models/0/model", json!("")),
        ("/models/0/model", json!("m".repeat(201))),
        ("/models/0/model", json!("line\nbreak")),
        ("/models/0/address", json!("https://elsewhere.example.com")),
        ("/models/0/server", json!("https://elsewhere.example.com")),
        ("/models/0/secretAddress", json!(true)),
        ("/models/0/apiVersion", json!("2026-01-01")),
        ("/models/0/credential", json!("token")),
        ("/models/0/credential", json!("none")),
        ("/models/0/headerNames", json!(["x-team"])),
        ("/models/0/storage", json!(null)),
        ("/models/0/storage", json!("a-file")),
        ("/models/0/keyId", json!(null)),
        ("/models/0/contextTokens", json!(0)),
        ("/models/1/address", json!(null)),
        ("/models/1/address", json!("http://gateway.example.com/v1")),
        (
            "/models/1/address",
            json!("https://user:pass@gateway.example.com/v1"),
        ),
        (
            "/models/1/address",
            json!("https://gateway.example.com/v1?key=abc"),
        ),
        ("/models/1/server", json!(null)),
        ("/models/1/server", json!("https://other.example.com")),
    ];
    for (pointer, value) in cases {
        assert_damaged(
            changed(pointer, value.clone()),
            &format!("{pointer} {value}"),
        );
    }
    let folder = Folder::new();
    let mut at_the_limits = full();
    at_the_limits.models[0].name = "é".repeat(60);
    at_the_limits.models[0].model = "m".repeat(200);
    config::save(&path(&folder), &at_the_limits).unwrap();
}

#[test]
fn an_azure_model_needs_its_resource_address_and_version() {
    let mut config = full();
    config.models[1].provider = Provider::Azure;
    config.models[1].api_version = Some("2026-02-01-preview".into());
    let folder = Folder::new();
    config::save(&path(&folder), &config).unwrap();
    for version in [
        json!(null),
        json!("2026"),
        json!("2026-1-1"),
        json!("2026-02-01-beta"),
    ] {
        let mut json = as_json(&config);
        json["models"][1]["apiVersion"] = version.clone();
        assert_damaged(json, &version.to_string());
    }
}

#[test]
fn a_gateway_may_use_a_token_or_headers_alone_but_not_nothing() {
    let mut config = full();
    config.models[1].credential = Credential::Token;
    config.models[1].header_names = vec!["x-team".into(), "Authorization".into()];
    let folder = Folder::new();
    // with a token, Authorization carries it and cannot also be a header
    assert!(config::save(&path(&folder), &config).is_err());
    config.models[1].credential = Credential::None;
    config::save(&path(&folder), &config).unwrap();
    config.models[1].header_names.clear();
    assert!(config::save(&path(&folder), &config).is_err());
}

#[test]
fn header_names_are_limited() {
    for names in [
        json!(["Host"]),
        json!(["content-length"]),
        json!(["x-team", "X-Team"]),
        json!(["x team"]),
        json!(["x-team:"]),
        json!([""]),
        json!((0..11).map(|n| format!("x-{n}")).collect::<Vec<_>>()),
    ] {
        assert_damaged(
            changed("/models/1/headerNames", names.clone()),
            &names.to_string(),
        );
    }
}

#[test]
fn a_secret_address_is_not_in_the_settings() {
    let mut config = full();
    config.models[1].secret_address = true;
    config.models[1].address = None;
    let folder = Folder::new();
    config::save(&path(&folder), &config).unwrap();
    config.models[1].address = Some("https://gateway.example.com/v1".into());
    assert!(config::save(&path(&folder), &config).is_err());
}

#[test]
fn environment_variables_are_named_for_every_secret_and_nothing_else() {
    let mut config = full();
    config.models[1].storage = Some(config::Storage::Env);
    config.models[1].header_names = vec!["x-team".into()];
    config.models[1].env_names = Some(
        [("credential", "COMPANY_KEY"), ("header:x-team", "_TEAM2")]
            .map(|(a, b)| (a.to_owned(), b.to_owned()))
            .into(),
    );
    let folder = Folder::new();
    config::save(&path(&folder), &config).unwrap();
    for names in [
        json!(null),
        json!({ "credential": "COMPANY_KEY" }),
        json!({ "credential": "COMPANY_KEY", "header:x-team": "2TEAM" }),
        json!({ "credential": "COMPANY KEY", "header:x-team": "T" }),
        json!({ "credential": "K", "header:x-team": "T", "address": "A" }),
        json!({ "credential": "K", "header:other": "T" }),
    ] {
        let mut json = as_json(&config);
        json["models"][1]["envNames"] = names.clone();
        assert_damaged(json, &names.to_string());
    }
    // names without environment storage
    assert_damaged(
        changed("/models/0/envNames", json!({ "credential": "K" })),
        "names",
    );
}

#[test]
fn agreements() {
    let mut config = full();
    let agreed = config::Consent {
        at: "2026-11-29T09:30:00Z".into(),
        provider: Provider::Anthropic,
        destination: "https://api.anthropic.com/v1/messages".into(),
        key_id: config.models[0].key_id.clone(),
        text_version: 1,
    };
    config.models[0].consent = Some(agreed.clone());
    let folder = Folder::new();
    config::save(&path(&folder), &config).unwrap();
    assert_eq!(config::load(&path(&folder)).unwrap().unwrap(), config);
    for (pointer, value) in [
        ("/models/0/consent/at", json!("yesterday")),
        ("/models/0/consent/destination", json!("")),
        ("/models/0/consent/textVersion", json!(0)),
        ("/models/0/consent/provider", json!("someone")),
    ] {
        let mut json = as_json(&config);
        *json.pointer_mut(pointer).unwrap() = value.clone();
        assert_damaged(json, &format!("{pointer} {value}"));
    }
    // an agreement that no longer matches its model is dropped, so that it is asked again
    for (pointer, value) in [
        ("/models/0/consent/provider", json!("openai")),
        ("/models/0/consent/keyId", json!(Id::random().as_str())),
        ("/models/0/consent/keyId", json!(null)),
    ] {
        let mut json = as_json(&config);
        *json.pointer_mut(pointer).unwrap() = value;
        write(&folder, &json);
        let loaded = config::load(&path(&folder)).unwrap().unwrap();
        assert_eq!(loaded.models[0].consent, None, "{pointer}");
    }
}

#[test]
fn network_limits() {
    for proxy in [
        "proxy.example.com:8080",
        "socks5://proxy.example.com",
        "http://user:pass@proxy.example.com",
        "http://proxy.example.com/path",
        "http://proxy.example.com?x=1",
        "http://",
    ] {
        assert_damaged(changed("/network/proxy", json!(proxy)), proxy);
    }
    assert_damaged(
        changed("/network/proxy", json!(null)),
        "a login without a proxy",
    );
    assert_damaged(
        changed("/network/proxyLogin/storage", json!("file")),
        "storage",
    );
    assert_damaged(
        changed("/network/proxyLogin/storage", json!("env")),
        "env without names",
    );
    assert_damaged(changed("/network/streaming", json!("no")), "streaming");

    let mut config = full();
    config.network.proxy_login = Some(config::ProxyLogin {
        storage: config::Storage::Env,
        key_id: Id::random(),
        env_names: Some(
            [("user", "PROXY_USER"), ("password", "PROXY_PASSWORD")]
                .map(|(a, b)| (a.to_owned(), b.to_owned()))
                .into(),
        ),
    });
    let folder = Folder::new();
    config::save(&path(&folder), &config).unwrap();
}

#[test]
fn certificate_files_are_named_only_by_their_fingerprint() {
    let fingerprint = "ab".repeat(32);
    for file in [
        "company.pem".to_owned(),
        format!("../{fingerprint}.pem"),
        format!("certificates/{fingerprint}.pem"),
        format!("{fingerprint}.crt"),
        format!("{}.pem", "cd".repeat(32)),
        "..".to_owned(),
        String::new(),
    ] {
        assert_damaged(
            changed("/network/certificates/0/file", json!(file.clone())),
            &file,
        );
    }
    for bad in ["AB".repeat(32), "ab".repeat(31), "zz".repeat(32)] {
        let mut json = as_json(&full());
        json["network"]["certificates"][0] =
            json!({ "file": format!("{bad}.pem"), "subject": "CN=X", "fingerprint": bad });
        assert_damaged(json, &bad);
    }
    assert_damaged(
        changed("/network/certificates/0/subject", json!("")),
        "no subject",
    );
    let mut config = full();
    config.network.certificates = (0..11)
        .map(|n| {
            let fingerprint = format!("{n:064x}");
            Certificate {
                file: format!("{fingerprint}.pem"),
                subject: "CN=X".into(),
                fingerprint,
            }
        })
        .collect();
    assert_damaged(as_json(&config), "more than 10 certificates");
    config.network.certificates.truncate(2);
    config.network.certificates[1] = config.network.certificates[0].clone();
    assert_damaged(as_json(&config), "the same certificate twice");
}
