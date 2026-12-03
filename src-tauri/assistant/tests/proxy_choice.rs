//! Which proxy a destination goes through, and what happens to its login (FR-050, FR-051, FR-055;
//! contracts/network.md "Choosing the proxy").

mod support;

use dayplait_assistant::config::{self, Storage};
use dayplait_assistant::errors::Code;
use dayplait_assistant::net::address;
use dayplait_assistant::net::proxy::{choose, Computer, Route, Source};
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::{Assistant, LoginEntry, NetworkEdit};
use support::fixtures::{Behaviour, Environment, Folder, Pretend};
use url::Url;

const PASSWORD: &str = "invented-PASSWORD-1c7e";

fn destination(text: &str) -> Url {
    Url::parse(text).unwrap()
}

fn environment(set: &[(&str, &str)]) -> Environment {
    let environment = Environment::default();
    for (name, value) in set {
        environment.set(name, value);
    }
    environment
}

fn computer(fixed: &str, exclusions: &[&str]) -> Computer {
    Computer {
        fixed: Some(fixed.to_owned()),
        exclusions: exclusions.iter().map(|x| (*x).to_owned()).collect(),
        ..Computer::default()
    }
}

fn route(
    to: &str,
    app: Option<&str>,
    set: &[(&str, &str)],
    computer: &Computer,
) -> Result<Route, Code> {
    let app = app.map(|text| address::proxy(text).unwrap());
    choose(&destination(to), app.as_ref(), &environment(set), computer).map_err(|e| e.code)
}

/// The proxy's server and source, or "direct".
fn said(route: Result<Route, Code>) -> (Option<String>, Source) {
    let route = route.expect("a route");
    (route.server(), route.source)
}

const CLOUD: &str = "https://api.example.com/v1";

#[test]
fn nothing_for_this_computer_ever_uses_a_proxy() {
    let all = computer("fixed.example.com:3128", &[]);
    let set = [("HTTPS_PROXY", "http://env.example.com:3128")];
    for to in [
        "http://127.0.0.1:11434",
        "http://127.0.0.2:9",
        "http://[::1]:11434/api",
        "http://localhost:11434",
        "https://127.0.0.1:8443",
    ] {
        let found = route(to, Some("http://app.example.com:3128"), &set, &all).unwrap();
        assert_eq!(
            (found.proxy.is_none(), found.source),
            (true, Source::None),
            "{to}"
        );
    }
    // another computer, even a near one, is another matter
    let found = route(
        "https://192.168.1.5",
        Some("http://app.example.com:3128"),
        &set,
        &all,
    );
    assert_eq!(
        said(found),
        (Some("http://app.example.com:3128".into()), Source::App)
    );
}

#[test]
fn the_app_comes_first_then_the_environment_then_the_computer() {
    let all = computer("fixed.example.com:3128", &[]);
    let set = [("HTTPS_PROXY", "env.example.com:3128")];
    let app = Some("http://app.example.com:3128");
    assert_eq!(
        said(route(CLOUD, app, &set, &all)),
        (Some("http://app.example.com:3128".into()), Source::App)
    );
    assert_eq!(
        said(route(CLOUD, None, &set, &all)),
        (
            Some("http://env.example.com:3128".into()),
            Source::Environment
        )
    );
    assert_eq!(
        said(route(CLOUD, None, &[], &all)),
        (
            Some("http://fixed.example.com:3128".into()),
            Source::Computer
        )
    );
    assert_eq!(
        said(route(CLOUD, None, &[], &Computer::default())),
        (None, Source::None)
    );
}

#[test]
fn http_proxy_is_used_where_https_proxy_is_not_set() {
    let none = Computer::default();
    for (set, expected, note) in [
        (
            vec![("HTTPS_PROXY", "a.example.com:1")],
            "http://a.example.com:1",
            "HTTPS_PROXY",
        ),
        (
            vec![("https_proxy", "a.example.com:1")],
            "http://a.example.com:1",
            "https_proxy",
        ),
        (
            vec![("HTTP_PROXY", "b.example.com:2")],
            "http://b.example.com:2",
            "HTTP_PROXY",
        ),
        (
            vec![("http_proxy", "b.example.com:2")],
            "http://b.example.com:2",
            "http_proxy",
        ),
        // the one for encrypted connections wins
        (
            vec![
                ("HTTP_PROXY", "b.example.com:2"),
                ("HTTPS_PROXY", "a.example.com:1"),
            ],
            "http://a.example.com:1",
            "HTTPS_PROXY",
        ),
        // an empty one is as good as none
        (
            vec![("HTTPS_PROXY", "  "), ("HTTP_PROXY", "b.example.com:2")],
            "http://b.example.com:2",
            "HTTP_PROXY",
        ),
    ] {
        let found = route(CLOUD, None, &set, &none).unwrap();
        assert_eq!(found.server().as_deref(), Some(expected), "{set:?}");
        assert_eq!(found.source, Source::Environment);
        // the test names the variable
        assert!(found.note.as_deref().unwrap().contains(note), "{set:?}");
    }
    let unusable = route(
        CLOUD,
        None,
        &[("HTTPS_PROXY", "ftp://x.example.com")],
        &none,
    );
    assert_eq!(unusable.err(), Some(Code::BadAddress));
}

#[test]
fn a_login_in_the_environment_is_used_and_never_shown() {
    let found = route(
        CLOUD,
        None,
        &[(
            "HTTPS_PROXY",
            &format!("http://ann%40corp:{PASSWORD}@proxy.example.com:8080"),
        )],
        &Computer::default(),
    )
    .unwrap();
    let login = found.login.as_ref().expect("a login");
    assert_eq!(login.user.expose(), "ann@corp");
    assert_eq!(login.password.expose(), PASSWORD);
    let shown = format!("{:?} {:?}", found.server(), found.note);
    assert!(
        !shown.contains(PASSWORD) && !shown.contains("ann"),
        "{shown}"
    );
    assert_eq!(
        found.server().as_deref(),
        Some("http://proxy.example.com:8080")
    );
}

#[test]
fn no_proxy_sends_an_address_direct_whoever_names_the_proxy() {
    let all = computer("fixed.example.com:3128", &[]);
    for (list, to, direct) in [
        ("api.example.com", "https://api.example.com/v1", true),
        ("example.com", "https://api.example.com/v1", true),
        (".example.com", "https://api.example.com/v1", true),
        (".example.com", "https://example.com/v1", true),
        ("*.example.com", "https://api.example.com", true),
        ("example.com", "https://notexample.com", false),
        ("other.com, example.com", "https://api.example.com", true),
        ("other.com;example.com", "https://api.example.com", true),
        ("*", "https://anything.test", true),
        ("api.example.com:8443", "https://api.example.com:8443", true),
        ("api.example.com:8443", "https://api.example.com", false),
        ("10.0.0.0/8", "https://10.20.30.40", true),
        ("10.0.0.0/8", "https://11.20.30.40", false),
        ("10.0.0.0/24", "https://10.0.1.1", false),
        ("192.168.1.7", "https://192.168.1.7", true),
        ("fd00::/8", "https://[fd12::1]", true),
        ("", "https://api.example.com", false),
    ] {
        let set = [("NO_PROXY", list), ("HTTPS_PROXY", "env.example.com:3128")];
        for app in [None, Some("http://app.example.com:3128")] {
            let found = route(to, app, &set, &all).unwrap();
            assert_eq!(found.proxy.is_none(), direct, "{list:?} {to} {app:?}");
            if direct {
                assert!(found.note.as_deref().unwrap().contains("NO_PROXY"));
                assert_eq!(found.source, Source::None);
            }
        }
    }
    // in lower case too
    let found = route(
        CLOUD,
        None,
        &[("no_proxy", "example.com"), ("https_proxy", "p:1")],
        &all,
    );
    assert!(found.unwrap().proxy.is_none());
}

#[test]
fn the_computers_exceptions_apply_only_to_the_proxy_it_names() {
    let all = computer(
        "fixed.example.com:3128",
        &[
            "*.corp.example.com",
            "<local>",
            "10.*",
            "192.168.0.0/16",
            "intranet.example.com:8443",
        ],
    );
    for (to, direct) in [
        ("https://wiki.corp.example.com", true),
        ("https://corp.example.com", true),
        ("https://printer", true),
        ("https://10.1.2.3", true),
        ("https://192.168.4.4", true),
        ("https://intranet.example.com:8443", true),
        ("https://intranet.example.com", false),
        ("https://api.example.com", false),
        ("https://11.1.2.3", false),
    ] {
        let found = route(to, None, &[], &all).unwrap();
        assert_eq!(found.proxy.is_none(), direct, "{to}");
        if direct {
            assert!(
                found.note.as_deref().unwrap().contains("exceptions"),
                "{to}"
            );
        }
    }
    // the app's own proxy does not take the computer's list
    let found = route(
        "https://wiki.corp.example.com",
        Some("http://app.example.com:1"),
        &[],
        &all,
    );
    assert_eq!(said(found).1, Source::App);
    // nor does one from the environment
    let found = route(
        "https://wiki.corp.example.com",
        None,
        &[("HTTPS_PROXY", "p:1")],
        &all,
    );
    assert_eq!(said(found).1, Source::Environment);
}

#[test]
fn a_configuration_script_is_not_run_and_detection_is_not_done() {
    let script = Computer {
        script: Some("http://wpad.example.com/proxy.pac".to_owned()),
        ..Computer::default()
    };
    assert_eq!(
        route(CLOUD, None, &[], &script).err(),
        Some(Code::ProxyScript)
    );
    // anything else that names a proxy comes first
    assert_eq!(
        said(route(CLOUD, Some("http://a.example.com:1"), &[], &script)).1,
        Source::App
    );
    assert_eq!(
        said(route(CLOUD, None, &[("HTTP_PROXY", "p:1")], &script)).1,
        Source::Environment
    );
    let both = Computer {
        fixed: Some("f.example.com:1".to_owned()),
        ..script.clone()
    };
    assert_eq!(said(route(CLOUD, None, &[], &both)).1, Source::Computer);
    // an address on this computer needs no proxy and so no word about the script
    assert!(route("http://127.0.0.1:1", None, &[], &script).is_ok());

    let detecting = Computer {
        detection: true,
        ..Computer::default()
    };
    let found = route(CLOUD, None, &[], &detecting).unwrap();
    assert!(found.proxy.is_none());
    let note = found.note.unwrap();
    assert!(note.contains("detection") && note.contains("not used"));
}

fn assistant(folder: &Folder) -> (Assistant, Pretend, Environment) {
    let store = Pretend::new(Behaviour::Works);
    let environment = Environment::default();
    let keys = Keys::new(Box::new(store.clone()), None, Box::new(environment.clone()));
    (Assistant::new(folder.path(), keys), store, environment)
}

fn login() -> Option<LoginEntry> {
    serde_json::from_value(serde_json::json!({ "user": "ann", "password": PASSWORD })).ok()
}

fn edit(value: serde_json::Value) -> NetworkEdit {
    serde_json::from_value(value).expect("an edit")
}

fn settings(folder: &Folder) -> config::AssistantConfig {
    config::load(&folder.path().join("assistant.json"))
        .unwrap()
        .unwrap()
}

#[test]
fn a_saved_login_goes_when_it_or_the_proxy_is_cleared_or_changed() {
    let folder = Folder::new();
    let (assistant, store, _) = assistant(&folder);
    let proxy = "http://proxy.example.com:8080";
    let keep = |proxy: &str| NetworkEdit {
        proxy: Some(proxy.to_owned()),
        login: login(),
        ..NetworkEdit::default()
    };

    // saved like a key, and said to be there without being shown
    let state = assistant.set_network(keep(proxy)).unwrap();
    assert_eq!(state.network.proxy.as_deref(), Some(proxy));
    assert!(state.network.has_proxy_login);
    assert_eq!(state.network.login_storage, Some(Storage::System));
    assert_eq!(store.accounts(), ["proxy"]);
    let said = serde_json::to_string(&state).unwrap()
        + &std::fs::read_to_string(folder.path().join("assistant.json")).unwrap();
    assert!(
        !said.contains(PASSWORD) && !said.contains("\"ann\""),
        "{said}"
    );

    // changing only what streaming does leaves it
    let state = assistant
        .set_network(edit(serde_json::json!({ "streaming": false })))
        .unwrap();
    assert!(state.network.has_proxy_login && !state.network.streaming);
    // the same address again leaves it
    assert!(
        assistant
            .set_network(edit(serde_json::json!({ "proxy": proxy })))
            .unwrap()
            .network
            .has_proxy_login
    );

    // another address takes it away
    let state = assistant
        .set_network(edit(
            serde_json::json!({ "proxy": "http://other.example.com:8080" }),
        ))
        .unwrap();
    assert!(!state.network.has_proxy_login);
    assert!(store.accounts().is_empty());

    // clearing the address takes it away, and with it any login
    assistant.set_network(keep(proxy)).unwrap();
    let state = assistant
        .set_network(edit(serde_json::json!({ "proxy": "" })))
        .unwrap();
    assert_eq!(
        (state.network.proxy, state.network.has_proxy_login),
        (None, false)
    );
    assert!(store.accounts().is_empty());

    // taking away only the login
    assistant.set_network(keep(proxy)).unwrap();
    let state = assistant
        .set_network(edit(serde_json::json!({ "removeLogin": true })))
        .unwrap();
    assert!(state.network.proxy.is_some() && !state.network.has_proxy_login);
    assert!(store.accounts().is_empty());
    assert!(settings(&folder).network.proxy_login.is_none());
}

#[test]
fn a_login_is_entered_whole_and_needs_a_proxy() {
    let folder = Folder::new();
    let (assistant, store, _) = assistant(&folder);
    let both = |user: &str, password: &str| {
        edit(
            serde_json::json!({ "proxy": "http://p.example.com:1", "login": { "user": user, "password": password } }),
        )
    };
    for bad in [both("ann", ""), both("", PASSWORD)] {
        assert_eq!(
            assistant.set_network(bad).map(|_| ()).unwrap_err().code,
            Code::Invalid
        );
    }
    let alone = edit(serde_json::json!({ "login": { "user": "ann", "password": PASSWORD } }));
    assert_eq!(
        assistant.set_network(alone).map(|_| ()).unwrap_err().code,
        Code::Invalid
    );
    assert!(store.accounts().is_empty());
    assert!(assistant.state().network.proxy.is_none());

    // a login written into the address is moved out of it
    let state = assistant
        .set_network(edit(
            serde_json::json!({ "proxy": format!("http://ann:{PASSWORD}@p.example.com:1") }),
        ))
        .unwrap();
    assert_eq!(
        state.network.proxy.as_deref(),
        Some("http://p.example.com:1")
    );
    assert!(state.network.has_proxy_login);
    let file = std::fs::read_to_string(folder.path().join("assistant.json")).unwrap();
    assert!(!file.contains(PASSWORD));
    for bad in [
        "ftp://p.example.com",
        "not an address",
        "http://p.example.com/path",
    ] {
        let result = assistant.set_network(edit(serde_json::json!({ "proxy": bad })));
        assert!(result.is_err(), "{bad}");
    }
}

#[test]
fn a_login_can_be_kept_for_the_session_or_read_from_variables() {
    let folder = Folder::new();
    let (assistant, store, environment) = assistant(&folder);
    let state = assistant
        .set_network(edit(serde_json::json!({
            "proxy": "http://p.example.com:1",
            "login": { "user": "ann", "password": PASSWORD },
            "loginStorage": "session",
        })))
        .unwrap();
    assert_eq!(state.network.login_storage, Some(Storage::Session));
    assert!(store.accounts().is_empty());

    let state = assistant
        .set_network(edit(serde_json::json!({
            "loginStorage": "env",
            "loginEnvNames": { "user": "PROXY_USER", "password": "PROXY_PASSWORD" },
        })))
        .unwrap();
    assert_eq!(state.network.login_storage, Some(Storage::Env));
    let kept = settings(&folder).network.proxy_login.unwrap();
    assert_eq!(kept.env_names.unwrap()["password"], "PROXY_PASSWORD");
    environment.set("PROXY_USER", "ann");
    environment.set("PROXY_PASSWORD", PASSWORD);
    let bad = edit(
        serde_json::json!({ "loginStorage": "env", "loginEnvNames": { "user": "1 BAD", "password": "X" } }),
    );
    assert_eq!(
        assistant.set_network(bad).map(|_| ()).unwrap_err().code,
        Code::Invalid
    );
}

#[test]
fn a_blocked_store_keeps_no_login_and_changes_nothing() {
    let folder = Folder::new();
    let (assistant, store, _) = assistant(&folder);
    store.set(Behaviour::Locked);
    let result = assistant.set_network(NetworkEdit {
        proxy: Some("http://p.example.com:1".to_owned()),
        login: login(),
        ..NetworkEdit::default()
    });
    assert_eq!(result.map(|_| ()).unwrap_err().code, Code::StoreLocked);
    assert!(assistant.state().network.proxy.is_none());
    assert!(store.accounts().is_empty());
}
