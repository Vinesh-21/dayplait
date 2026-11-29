//! Where keys are kept (FR-007, FR-045, FR-046). Pretend stores stand in for the computer's own.

mod support;

use std::collections::BTreeMap;

use dayplait_assistant::config::{Id, Provider, Storage};
use dayplait_assistant::errors::Code;
use dayplait_assistant::secrets::env::VarName;
use dayplait_assistant::secrets::{safe_account, Choice, Keys, Secret};
use support::fixtures::{bundle, gateway, model, Behaviour, Environment, Folder, Pretend, MARKER};

const SERVER: &str = "https://api.anthropic.com";

struct Computer {
    system: Pretend,
    user: Pretend,
    environment: Environment,
    keys: Keys,
}

/// A computer with a system store, and per-user encrypted storage as Windows has, or not.
fn computer(system: Behaviour, user: Option<Behaviour>) -> Computer {
    let system = Pretend::new(system);
    let per_user = Pretend::new(user.unwrap_or(Behaviour::Works));
    let environment = Environment::default();
    let keys = Keys::new(
        Box::new(system.clone()),
        user.map(|_| Box::new(per_user.clone()) as _),
        Box::new(environment.clone()),
    );
    Computer {
        system,
        user: per_user,
        environment,
        keys,
    }
}

fn key_of(computer: &Computer, model: &dayplait_assistant::config::Model) -> String {
    let loaded = computer.keys.load(model, SERVER).unwrap();
    loaded.credential.unwrap().expose().to_owned()
}

#[test]
fn the_system_store_is_used_first() {
    let pc = computer(Behaviour::Works, Some(Behaviour::Works));
    let model = model("Claude");
    let kept = pc
        .keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
    assert_eq!(kept.unwrap(), Storage::System);
    assert_eq!(pc.system.accounts(), [model.id.as_str()]);
    assert!(pc.user.accounts().is_empty());
    assert_eq!(key_of(&pc, &model), MARKER);
}

#[test]
fn windows_uses_per_user_encryption_when_the_system_store_fails() {
    for failure in [Behaviour::Blocked, Behaviour::Forgets] {
        let pc = computer(failure, Some(Behaviour::Works));
        let mut model = model("Claude");
        let kept = pc
            .keys
            .save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
        assert_eq!(kept.unwrap(), Storage::UserEncrypted, "{failure:?}");
        assert_eq!(pc.user.accounts(), [model.id.as_str()]);
        pc.system.set(Behaviour::Works);
        assert!(pc.system.accounts().is_empty(), "nothing is left half kept");
        model.storage = Some(Storage::UserEncrypted);
        assert_eq!(key_of(&pc, &model), MARKER);
    }
}

#[test]
fn a_mac_has_no_per_user_way() {
    let pc = computer(Behaviour::Blocked, None);
    let model = model("Claude");
    let kept = pc
        .keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
    assert_eq!(kept.map_err(|e| e.code), Err(Code::StoreBlocked));
}

#[test]
fn nothing_is_kept_when_no_way_works() {
    let folder = Folder::new();
    let pc = computer(Behaviour::Blocked, Some(Behaviour::Blocked));
    let model = model("Claude");
    let kept = pc
        .keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
    assert_eq!(kept.map_err(|e| e.code), Err(Code::StoreBlocked));
    assert!(folder.files().is_empty());
    for storage in [Storage::System, Storage::UserEncrypted, Storage::Session] {
        let mut model = model.clone();
        model.storage = Some(storage);
        assert!(pc.keys.load(&model, SERVER).is_err(), "{storage:?}");
    }
}

#[test]
fn a_locked_store_is_waited_for_and_the_key_goes_nowhere_else() {
    for (system, user) in [
        (Behaviour::Locked, Some(Behaviour::Works)),
        (Behaviour::Locked, None),
        (Behaviour::Blocked, Some(Behaviour::Locked)),
    ] {
        let pc = computer(system, user);
        let model = model("Claude");
        let kept = pc
            .keys
            .save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
        assert_eq!(kept.map_err(|e| e.code), Err(Code::StoreLocked));
        pc.system.set(Behaviour::Works);
        pc.user.set(Behaviour::Works);
        assert!(pc.system.accounts().is_empty() && pc.user.accounts().is_empty());
    }
    // a key already kept stays where it is while the store is locked
    let pc = computer(Behaviour::Works, Some(Behaviour::Works));
    let model = model("Claude");
    pc.keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Automatic)
        .unwrap();
    pc.system.set(Behaviour::Locked);
    let loaded = pc.keys.load(&model, SERVER);
    assert_eq!(
        loaded.map(|_| ()).map_err(|e| e.code),
        Err(Code::StoreLocked)
    );
    assert!(pc.user.accounts().is_empty());
    pc.system.set(Behaviour::Works);
    assert_eq!(key_of(&pc, &model), MARKER);
}

#[test]
fn a_session_key_is_held_in_memory_only() {
    let pc = computer(Behaviour::Works, Some(Behaviour::Works));
    let mut model = model("Claude");
    let kept = pc
        .keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Session);
    assert_eq!(kept.unwrap(), Storage::Session);
    assert!(pc.system.accounts().is_empty() && pc.user.accounts().is_empty());
    model.storage = Some(Storage::Session);
    assert_eq!(key_of(&pc, &model), MARKER);
    // after the app is closed and opened again
    let again = computer(Behaviour::Works, Some(Behaviour::Works));
    let loaded = again.keys.load(&model, SERVER);
    assert_eq!(loaded.map(|_| ()).map_err(|e| e.code), Err(Code::NoKey));
}

#[test]
fn a_variable_is_read_at_each_request_and_named_when_missing() {
    let pc = computer(Behaviour::Works, None);
    let mut model = model("Claude");
    let names: BTreeMap<String, VarName> = [(
        "credential".to_owned(),
        VarName::try_from("COMPANY_KEY".to_owned()).unwrap(),
    )]
    .into();
    let kept = pc
        .keys
        .save(&model.id, &bundle(&model, SERVER), Choice::Env(names));
    assert_eq!(kept.unwrap(), Storage::Env);
    assert!(
        pc.system.accounts().is_empty(),
        "only the name is kept, by the settings"
    );
    model.storage = Some(Storage::Env);
    model.env_names = Some([("credential".to_owned(), "COMPANY_KEY".to_owned())].into());

    for value in [None, Some("")] {
        match value {
            Some(value) => pc.environment.set("COMPANY_KEY", value),
            None => pc.environment.unset("COMPANY_KEY"),
        }
        let error = pc.keys.load(&model, SERVER).map(|_| ()).unwrap_err();
        assert_eq!(error.code, Code::EnvUnset);
        assert!(error.message.contains("COMPANY_KEY"), "{}", error.message);
        assert!(error.next.contains("terminal"), "{}", error.next);
    }
    pc.environment.set("COMPANY_KEY", "first");
    assert_eq!(key_of(&pc, &model), "first");
    pc.environment.set("COMPANY_KEY", "second");
    assert_eq!(key_of(&pc, &model), "second");

    pc.environment
        .set("COMPANY_KEY", &format!("{MARKER}\nsecond line"));
    let error = pc.keys.load(&model, SERVER).map(|_| ()).unwrap_err();
    assert_eq!(error.code, Code::NoKey);
    assert!(!format!("{error:?}").contains(MARKER));
}

#[test]
fn variable_names_have_a_stated_form() {
    for name in [
        "",
        "1KEY",
        "A B",
        "A-B",
        "A=B",
        "é",
        "$HOME",
        &"A".repeat(201),
    ] {
        assert!(VarName::try_from(name.to_owned()).is_err(), "{name:?}");
    }
    for name in ["K", "_k9", "OPENAI_API_KEY"] {
        assert!(VarName::try_from(name.to_owned()).is_ok(), "{name:?}");
    }
}

#[test]
fn a_key_is_used_only_for_what_it_was_entered_for() {
    let pc = computer(Behaviour::Works, None);
    let model = gateway("Gateway");
    let server = "https://gateway.example.com";
    pc.keys
        .save(&model.id, &bundle(&model, server), Choice::Automatic)
        .unwrap();
    assert!(pc.keys.load(&model, server).is_ok());
    let refused = |result: Result<dayplait_assistant::secrets::SecretBundle, _>, what: &str| {
        let error: dayplait_assistant::errors::Error = result.map(|_| ()).unwrap_err();
        assert_eq!(error.code, Code::NoKey, "{what}");
    };
    refused(
        pc.keys.load(&model, "https://other.example.com"),
        "another server",
    );
    let mut other = model.clone();
    other.provider = Provider::Azure;
    refused(pc.keys.load(&other, server), "another provider");
    let mut other = model.clone();
    other.key_id = Some(Id::random());
    refused(pc.keys.load(&other, server), "another key number");
    let mut other = model.clone();
    other.id = Id::random();
    refused(pc.keys.load(&other, server), "another model");
}

#[test]
fn a_bundle_outside_its_limits_is_refused() {
    let pc = computer(Behaviour::Works, None);
    let model = gateway("Gateway");
    let server = "https://gateway.example.com";
    let save = |change: &dyn Fn(&mut dayplait_assistant::secrets::SecretBundle)| {
        let mut bundle = bundle(&model, server);
        change(&mut bundle);
        pc.keys
            .save(&model.id, &bundle, Choice::Automatic)
            .map_err(|e| e.code)
    };
    for key in [String::new(), "k".repeat(4001), "two\nlines".into()] {
        let result = save(&|b| b.credential = Some(Secret::new(key.clone())));
        assert_eq!(result, Err(Code::Invalid), "{} characters", key.len());
    }
    for value in [String::new(), "v".repeat(2001), "a\r\nb".into()] {
        let result = save(&|b| {
            b.headers
                .insert("x-team".into(), Secret::new(value.clone()));
        });
        assert_eq!(result, Err(Code::BadHeader));
    }
    assert_eq!(
        save(&|b| b.credential = Some(Secret::new("k".repeat(4000)))),
        Ok(Storage::System)
    );
}

#[test]
fn headers_and_a_secret_address_are_kept_with_the_key() {
    let pc = computer(Behaviour::Works, None);
    let mut model = gateway("Gateway");
    model.header_names = vec!["x-team".into()];
    model.secret_address = true;
    model.address = None;
    let server = "https://gateway.example.com";
    let mut secrets = bundle(&model, server);
    secrets.headers.insert("x-team".into(), Secret::new("blue"));
    secrets.address = Some(Secret::new("https://gateway.example.com/k/abc123"));
    pc.keys
        .save(&model.id, &secrets, Choice::Automatic)
        .unwrap();
    let loaded = pc.keys.load(&model, server).unwrap();
    assert_eq!(loaded.headers["x-team"].expose(), "blue");
    assert_eq!(
        loaded.address.unwrap().expose(),
        "https://gateway.example.com/k/abc123"
    );
}

#[test]
fn removing_deletes_the_key_wherever_it_was_kept() {
    let pc = computer(Behaviour::Blocked, Some(Behaviour::Works));
    let model = model("Claude");
    let secrets = bundle(&model, SERVER);
    let kept = pc
        .keys
        .save(&model.id, &secrets, Choice::Automatic)
        .unwrap();
    pc.keys.remove(&model.id, kept).unwrap();
    assert!(pc.user.accounts().is_empty());

    pc.system.set(Behaviour::Works);
    let kept = pc
        .keys
        .save(&model.id, &secrets, Choice::Automatic)
        .unwrap();
    pc.system.set(Behaviour::Locked);
    let removed = pc.keys.remove(&model.id, kept);
    assert_eq!(
        removed.map_err(|e| e.code),
        Err(Code::StoreLocked),
        "not silently left"
    );
    pc.system.set(Behaviour::Works);
    pc.keys.remove(&model.id, kept).unwrap();
    pc.keys.remove(&model.id, kept).unwrap();
    assert!(pc.system.accounts().is_empty());

    pc.keys.save(&model.id, &secrets, Choice::Session).unwrap();
    pc.keys.remove(&model.id, Storage::Session).unwrap();
    let mut model = model.clone();
    model.storage = Some(Storage::Session);
    assert!(pc.keys.load(&model, SERVER).is_err());
}

#[test]
fn store_accounts_cannot_name_anything_else() {
    assert!(safe_account(Id::random().as_str()));
    assert!(safe_account("proxy"));
    for account in [
        "",
        "..",
        "../x",
        "a/b",
        "a\\b",
        "ABCDEFGH",
        "proxy.bin",
        "PROXY",
    ] {
        assert!(!safe_account(account), "{account:?}");
    }
}

#[test]
fn a_key_never_appears_in_an_error_or_a_file() {
    let folder = Folder::new();
    let model = model("Claude");
    for (system, user) in [
        (Behaviour::Blocked, Some(Behaviour::Blocked)),
        (Behaviour::Locked, None),
        (Behaviour::Forgets, None),
    ] {
        let pc = computer(system, user);
        let error = pc
            .keys
            .save(&model.id, &bundle(&model, SERVER), Choice::Automatic)
            .unwrap_err();
        let said = format!(
            "{error:?} {error} {}",
            serde_json::to_string(&error).unwrap()
        );
        assert!(!said.contains(MARKER), "{said}");
    }
    assert!(folder.files().is_empty());
}
