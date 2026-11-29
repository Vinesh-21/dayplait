//! Adding, editing, removing and choosing models, the agreement, and what testing and listing send
//! (FR-001, FR-004, FR-006, FR-011, FR-012, FR-046, FR-047, FR-048).

mod support;

use std::time::{Duration, Instant};

use dayplait_assistant::config::{self, AssistantConfig, Id, Model, Provider, Storage};
use dayplait_assistant::errors::{Code, Result};
use dayplait_assistant::models::Entry;
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::{Assistant, ModelState};
use serde_json::{json, Value};
use support::fixtures::{Behaviour, Environment, Folder, Pretend, MARKER};
use support::mock::{End, Reply, Server};
use support::talk::{json_reply, HEADER_MARKER};

struct World {
    folder: Folder,
    store: Pretend,
    environment: Environment,
    assistant: Assistant,
}

impl World {
    fn new() -> Self {
        Self::with(Behaviour::Works)
    }

    fn with(behaviour: Behaviour) -> Self {
        let folder = Folder::new();
        let store = Pretend::new(behaviour);
        let environment = Environment::default();
        let assistant = start(&folder, &store, &environment);
        Self {
            folder,
            store,
            environment,
            assistant,
        }
    }

    /// As after quitting the app and opening it again.
    fn restart(&mut self) {
        self.assistant = start(&self.folder, &self.store, &self.environment);
    }

    fn add(&self, entry: Value) -> Result<ModelState> {
        self.assistant.add_model(read(entry))
    }

    fn update(&self, id: &Id, entry: Value) -> Result<ModelState> {
        self.assistant.update_model(id, read(entry))
    }

    fn settings(&self) -> AssistantConfig {
        config::load(&self.folder.path().join("assistant.json"))
            .unwrap()
            .unwrap_or_default()
    }

    fn saved(&self, id: &Id) -> Model {
        self.settings()
            .models
            .into_iter()
            .find(|model| &model.id == id)
            .expect("the model")
    }

    fn agreed(&self, id: &Id) -> bool {
        let state = self.assistant.state();
        state.models.iter().any(|m| &m.id == id && m.agreed)
    }

    fn agree(&self, id: &Id) {
        assert!(self.assistant.give_consent(id).unwrap().agreed);
    }

    /// No file holds a key, a header value or the secret part of an address.
    fn files_are_clean(&self) {
        for (path, bytes) in self.folder.files() {
            let text = String::from_utf8_lossy(&bytes);
            for private in [MARKER, HEADER_MARKER, "secretpart1234567890abcdefgh"] {
                assert!(!text.contains(private), "{private} in {path:?}");
            }
        }
    }
}

fn start(folder: &Folder, store: &Pretend, environment: &Environment) -> Assistant {
    let keys = Keys::new(Box::new(store.clone()), None, Box::new(environment.clone()));
    Assistant::new(folder.path(), keys)
}

/// An entry as the page would send it.
fn read(entry: Value) -> Entry {
    serde_json::from_value(entry).expect("an entry")
}

fn claude(name: &str) -> Value {
    json!({
        "name": name,
        "provider": "anthropic",
        "model": "claude-example",
        "credential": { "value": MARKER },
    })
}

fn gateway(name: &str, address: &str) -> Value {
    json!({
        "name": name,
        "provider": "compatible",
        "model": "example-model",
        "address": address,
        "credential": { "kind": "token", "value": MARKER },
    })
}

fn azure(name: &str, address: &str) -> Value {
    json!({
        "name": name,
        "provider": "azure",
        "model": "my-deployment",
        "address": address,
        "apiVersion": "2024-10-21",
        "credential": { "value": MARKER },
    })
}

fn code<T>(result: Result<T>) -> Code {
    let error = result.map(|_| ()).expect_err("a failure");
    let said = format!("{error:?}");
    assert!(
        !said.contains(MARKER) && !said.contains(HEADER_MARKER),
        "{said}"
    );
    error.code
}

#[test]
fn models_can_be_added_changed_chosen_and_removed() {
    let world = World::new();
    let first = world.add(claude("  Work  ")).unwrap();
    assert_eq!(first.name, "Work");
    assert_eq!(first.storage, Some(Storage::System));
    assert!(!first.agreed);
    let mut second = claude("Home");
    second["provider"] = json!("openai");
    let second = world.add(second).unwrap();
    let mut third = claude("Google");
    third["provider"] = json!("gemini");
    world.add(third).unwrap();
    world
        .add(azure("Azure", "https://example.openai.azure.com"))
        .unwrap();
    world
        .add(gateway("Company", "https://gateway.example.com/v1"))
        .unwrap();

    let state = world.assistant.state();
    assert_eq!(state.models.len(), 5);
    // the first one is chosen; adding more does not change that
    assert_eq!(state.selected.as_ref(), Some(&first.id));
    assert_eq!(state.session.model_id.as_ref(), Some(&first.id));
    for model in &state.models {
        let said = serde_json::to_value(model).unwrap();
        assert_eq!(said["runs"], "cloud");
        assert!(!said.to_string().contains(MARKER));
    }
    assert_eq!(world.store.accounts().len(), 5);

    let renamed = world
        .update(&first.id, json!({ "name": "Office" }))
        .unwrap();
    assert_eq!(renamed.name, "Office");
    let state = world.assistant.select_model(&second.id, false).unwrap();
    assert_eq!(state.selected.as_ref(), Some(&second.id));
    assert_eq!(state.session.model_id.as_ref(), Some(&second.id));

    let state = world.assistant.remove_model(&second.id).unwrap();
    assert_eq!(state.models.len(), 4);
    // no other model is chosen in its place
    assert_eq!(state.selected, None);
    assert_eq!(world.store.accounts().len(), 4);
    assert!(!world
        .store
        .accounts()
        .contains(&second.id.as_str().to_owned()));
    assert_eq!(
        code(world.assistant.remove_model(&second.id)),
        Code::Invalid
    );
    assert_eq!(
        code(world.assistant.select_model(&second.id, false)),
        Code::Invalid
    );
    world.files_are_clean();
}

#[test]
fn an_entry_that_cannot_be_used_leaves_nothing_behind() {
    let world = World::new();
    world.add(claude("Work")).unwrap();
    let changed = |changes: Value| {
        let mut entry = claude("New");
        for (field, value) in changes.as_object().unwrap() {
            entry[field] = value.clone();
        }
        entry
    };
    for (entry, expected) in [
        (changed(json!({ "name": "work" })), Code::Invalid),
        (changed(json!({ "name": " " })), Code::Invalid),
        (changed(json!({ "name": "x".repeat(61) })), Code::Invalid),
        (changed(json!({ "model": "" })), Code::Invalid),
        (changed(json!({ "model": "two\nlines" })), Code::Invalid),
        (changed(json!({ "provider": null })), Code::Invalid),
        (changed(json!({ "provider": "ollama" })), Code::Invalid),
        (
            changed(json!({ "address": "https://elsewhere.example.com" })),
            Code::Invalid,
        ),
        (
            changed(json!({ "credential": { "value": "" } })),
            Code::NoKey,
        ),
        (
            changed(json!({ "credential": { "value": "two\nlines" } })),
            Code::Invalid,
        ),
        (
            changed(json!({ "credential": { "kind": "token", "value": MARKER } })),
            Code::Invalid,
        ),
        (
            changed(json!({ "headers": [{ "name": "X-A", "value": "b" }] })),
            Code::Invalid,
        ),
        (gateway("New", ""), Code::Invalid),
        (gateway("New", "http://example.com/v1"), Code::BadAddress),
        (gateway("New", "not an address"), Code::BadAddress),
        (
            json!({ "name": "New", "provider": "azure", "model": "d",
                    "address": "https://example.openai.azure.com", "credential": { "value": MARKER } }),
            Code::Invalid,
        ),
        (
            {
                let mut entry = azure("New", "https://example.openai.azure.com");
                entry["apiVersion"] = json!("latest");
                entry
            },
            Code::Invalid,
        ),
        // neither a key, a token nor a header
        (
            {
                let mut entry = gateway("New", "https://gateway.example.com");
                entry["credential"] = json!({ "kind": "none" });
                entry
            },
            Code::Invalid,
        ),
        (
            {
                let mut entry = gateway("New", "https://gateway.example.com");
                entry["headers"] = json!([{ "name": "Host", "value": "x" }]);
                entry
            },
            Code::BadHeader,
        ),
        (
            {
                let mut entry = gateway("New", "https://gateway.example.com");
                entry["headers"] = json!([{ "name": "X-A", "value": "two\nlines" }]);
                entry
            },
            Code::BadHeader,
        ),
        (
            {
                let mut entry = gateway("New", "https://gateway.example.com");
                entry["headers"] = json!([{ "name": "X-A" }]);
                entry
            },
            Code::NoKey,
        ),
    ] {
        let shown = entry.to_string();
        assert_eq!(code(world.add(entry)), expected, "{shown}");
    }
    assert_eq!(world.settings().models.len(), 1);
    assert_eq!(world.store.accounts().len(), 1);
}

#[test]
fn a_gateway_may_have_extra_headers_and_no_key() {
    let world = World::new();
    let mut entry = gateway("Headers only", "https://gateway.example.com");
    entry["credential"] = json!({ "kind": "none" });
    entry["headers"] = json!([{ "name": "X-Team", "value": HEADER_MARKER }]);
    let added = world.add(entry).unwrap();
    assert_eq!(added.header_names, ["X-Team"]);
    assert_eq!(added.storage, Some(Storage::System));
    world.files_are_clean();
}

#[test]
fn twenty_models_are_the_most() {
    let world = World::new();
    for number in 0..20 {
        world.add(claude(&format!("Model {number}"))).unwrap();
    }
    assert_eq!(code(world.add(claude("One too many"))), Code::Invalid);
    assert_eq!(world.store.accounts().len(), 20);
}

#[test]
fn the_key_number_renews_when_a_key_header_or_variable_name_changes() {
    let world = World::new();
    let mut entry = gateway("Gateway", "https://gateway.example.com/v1");
    entry["headers"] = json!([{ "name": "X-Team", "value": HEADER_MARKER }]);
    let id = world.add(entry).unwrap().id;
    let mut number = world.saved(&id).key_id;
    let mut renewed = |what: &str, entry: Value, expected: bool| {
        world.update(&id, entry).expect(what);
        let now = world.saved(&id).key_id;
        assert_eq!(now != number, expected, "{what}");
        number = now;
    };
    renewed("a new name", json!({ "name": "Renamed" }), false);
    renewed("a new model", json!({ "model": "another" }), false);
    renewed(
        "nothing entered",
        json!({ "credential": { "value": "" }, "headers": [{ "name": "X-Team" }] }),
        false,
    );
    renewed(
        "a new token",
        json!({ "credential": { "value": "second" } }),
        true,
    );
    renewed(
        "a new header value",
        json!({ "headers": [{ "name": "X-Team", "value": "third" }] }),
        true,
    );
    renewed(
        "another header",
        json!({ "headers": [{ "name": "X-Team" }, { "name": "X-Two", "value": "2" }] }),
        true,
    );
    renewed(
        "a header taken away",
        json!({ "headers": [{ "name": "X-Team" }] }),
        true,
    );
    renewed(
        "token to key",
        json!({ "credential": { "kind": "key" } }),
        true,
    );
    let names = json!({ "credential": "GATEWAY_KEY", "header:X-Team": "GATEWAY_TEAM" });
    renewed(
        "variables",
        json!({ "storage": "env", "envNames": names }),
        true,
    );
    assert_eq!(world.saved(&id).storage, Some(Storage::Env));
    assert!(
        world.store.accounts().is_empty(),
        "the stored key is deleted"
    );
    renewed(
        "the same variables",
        json!({ "storage": "env", "envNames": names }),
        false,
    );
    // one name is enough to change one; the others stay
    renewed(
        "another variable",
        json!({ "envNames": { "credential": "OTHER_KEY" } }),
        true,
    );
    renewed(
        "a name left empty",
        json!({ "envNames": { "credential": "" } }),
        false,
    );
    let names = world.saved(&id).env_names.unwrap();
    assert_eq!(names["credential"], "OTHER_KEY");
    assert_eq!(names["header:X-Team"], "GATEWAY_TEAM");
}

#[test]
fn what_was_not_entered_again_is_kept_only_for_the_same_server() {
    let world = World::new();
    let mut entry = gateway("Gateway", "https://gateway.example.com/v1");
    entry["headers"] = json!([{ "name": "X-Team", "value": HEADER_MARKER }]);
    let id = world.add(entry).unwrap().id;

    // another path on the same server: the key stays
    world
        .update(&id, json!({ "address": "https://gateway.example.com/v2" }))
        .unwrap();
    // one new header value: the token and the other values stay
    world
        .update(
            &id,
            json!({ "headers": [{ "name": "X-Team" }, { "name": "X-Two", "value": "2" }] }),
        )
        .unwrap();
    let kept = world
        .assistant
        .keys()
        .load(&world.saved(&id), "https://gateway.example.com")
        .unwrap();
    assert_eq!(kept.credential.unwrap().expose(), MARKER);
    assert_eq!(kept.headers["X-Team"].expose(), HEADER_MARKER);

    // another server: everything is entered again
    let before = world.settings();
    for entry in [
        json!({ "address": "https://other.example.com/v1" }),
        json!({ "address": "https://other.example.com/v1", "credential": { "value": "new" } }),
        json!({ "address": "https://gateway.example.com:8443/v2" }),
    ] {
        assert_eq!(code(world.update(&id, entry)), Code::NoKey);
        assert_eq!(world.settings(), before);
    }
    world
        .update(
            &id,
            json!({
                "address": "https://other.example.com/v1",
                "credential": { "value": "new" },
                "headers": [{ "name": "X-Team", "value": "t" }, { "name": "X-Two", "value": "2" }],
            }),
        )
        .unwrap();
    let kept = world
        .assistant
        .keys()
        .load(&world.saved(&id), "https://other.example.com")
        .unwrap();
    assert_eq!(kept.credential.unwrap().expose(), "new");
}

#[test]
fn an_agreement_ends_when_where_or_how_data_goes_changes() {
    let world = World::new();
    let id = world
        .add(gateway("Gateway", "https://gateway.example.com/v1"))
        .unwrap()
        .id;
    let ends = |what: &str, entry: Value, expected: bool| {
        world.agree(&id);
        let now = world.update(&id, entry).expect(what);
        assert_eq!(!now.agreed, expected, "{what}");
        assert_eq!(!world.agreed(&id), expected, "{what}");
    };
    ends("a new name", json!({ "name": "Renamed" }), false);
    ends("a new model name", json!({ "model": "another" }), false);
    ends(
        "another path",
        json!({ "address": "https://gateway.example.com/v2" }),
        true,
    );
    ends(
        "a new token",
        json!({ "credential": { "value": "second" } }),
        true,
    );
    ends(
        "another header",
        json!({ "headers": [{ "name": "X-Team", "value": "t" }] }),
        true,
    );
    ends(
        "variables",
        json!({ "storage": "env",
                "envNames": { "credential": "A", "header:X-Team": "B" } }),
        true,
    );
    ends(
        "another variable",
        json!({ "envNames": { "credential": "C", "header:X-Team": "B" } }),
        true,
    );

    // Azure's deployment is part of where data goes; its API version is not
    let id = world
        .add(azure("Azure", "https://example.openai.azure.com"))
        .unwrap()
        .id;
    world.agree(&id);
    assert!(
        world
            .update(&id, json!({ "apiVersion": "2025-01-01-preview" }))
            .unwrap()
            .agreed
    );
    assert!(
        !world
            .update(&id, json!({ "model": "other-deployment" }))
            .unwrap()
            .agreed
    );

    // the provider is fixed, and a file edited by hand loses the agreement
    assert_eq!(
        code(world.update(&id, json!({ "provider": "openai" }))),
        Code::Invalid
    );
    world.agree(&id);
    let mut settings = world.settings();
    let model = settings.models.iter_mut().find(|m| m.id == id).unwrap();
    model.consent.as_mut().unwrap().provider = Provider::OpenAi;
    config::save(&world.folder.path().join("assistant.json"), &settings).unwrap();
    assert!(!world.agreed(&id));
}

#[test]
fn a_key_kept_for_the_session_is_entered_and_agreed_to_again_after_a_restart() {
    let mut world = World::new();
    let mut entry = claude("Passing");
    entry["storage"] = json!("session");
    let id = world.add(entry).unwrap().id;
    assert!(world.store.accounts().is_empty());
    world.agree(&id);
    let kept = claude("Kept");
    let kept = world.add(kept).unwrap().id;
    world.agree(&kept);

    world.restart();
    assert!(world.agreed(&kept), "a stored key keeps its agreement");
    assert!(!world.agreed(&id));
    assert_eq!(code(world.assistant.give_consent(&id)), Code::NoKey);
    let entered = world
        .update(&id, json!({ "credential": { "value": MARKER } }))
        .unwrap();
    assert_eq!(entered.storage, Some(Storage::Session));
    assert!(!entered.agreed);
    world.agree(&id);
    world.files_are_clean();
}

#[test]
fn an_address_holding_a_key_needs_a_yes_and_is_kept_as_one() {
    let world = World::new();
    let address = "https://gateway.example.com/secretpart1234567890abcdefgh/v1";
    let mut entry = gateway("Secret", address);
    assert_eq!(code(world.add(entry.clone())), Code::ConfirmSecretAddress);
    assert!(world.store.accounts().is_empty());
    entry["secretAddressOk"] = json!(true);
    let added = world.add(entry).unwrap();
    assert_eq!(added.address, None);
    assert_eq!(added.server.as_deref(), Some("https://gateway.example.com"));
    let said = serde_json::to_string(&world.assistant.state()).unwrap();
    assert!(!said.contains("secretpart"), "{said}");
    let description = world.assistant.describe_consent(&added.id).unwrap();
    assert_eq!(description.destination, "https://gateway.example.com");
    world.agree(&added.id);
    // a new one on the same server replaces it, keeps the token and ends the agreement
    let next = json!({ "address": format!("{address}?v=2"), "secretAddressOk": true });
    assert!(!world.update(&added.id, next).unwrap().agreed);
    world.files_are_clean();
}

#[test]
fn variables_are_named_and_their_values_never_asked_for() {
    let world = World::new();
    let mut entry = claude("Variable");
    entry["storage"] = json!("env");
    entry["envNames"] = json!({ "credential": "EXAMPLE_KEY" });
    assert_eq!(code(world.add(entry.clone())), Code::Invalid);
    entry["credential"] = json!({});
    for names in [json!(null), json!({}), json!({ "credential": "1 BAD" })] {
        let mut wrong = entry.clone();
        wrong["envNames"] = names;
        assert_eq!(code(world.add(wrong)), Code::Invalid);
    }
    let added = world.add(entry).unwrap();
    assert_eq!(added.storage, Some(Storage::Env));
    assert!(world.store.accounts().is_empty());
    assert_eq!(
        world.saved(&added.id).env_names.unwrap()["credential"],
        "EXAMPLE_KEY"
    );
}

#[test]
fn a_store_that_cannot_be_used_keeps_no_key_and_loses_none() {
    for (behaviour, expected) in [
        (Behaviour::Locked, Code::StoreLocked),
        (Behaviour::Blocked, Code::StoreBlocked),
    ] {
        let world = World::with(behaviour);
        assert_eq!(code(world.add(claude("Work"))), expected);
        assert!(world.assistant.state().models.is_empty());
        world.files_are_clean();

        world.store.set(Behaviour::Works);
        let id = world.add(claude("Work")).unwrap().id;
        world.store.set(behaviour);
        // a model is not removed while its key cannot be
        assert_eq!(code(world.assistant.remove_model(&id)), expected);
        assert_eq!(world.assistant.state().models.len(), 1);
        assert_eq!(world.store.accounts().len(), 1);
    }
}

#[test]
fn a_key_moved_for_the_session_is_deleted_from_where_it_was() {
    let world = World::new();
    let id = world.add(claude("Work")).unwrap().id;
    // the old key may be used again, being for the same server
    let moved = world.update(&id, json!({ "storage": "session" })).unwrap();
    assert_eq!(moved.storage, Some(Storage::Session));
    assert!(world.store.accounts().is_empty());
    let model = world.saved(&id);
    let kept = world
        .assistant
        .keys()
        .load(&model, "https://api.anthropic.com")
        .unwrap();
    assert_eq!(kept.credential.unwrap().expose(), MARKER);
}

#[test]
fn a_locked_store_is_reported_when_a_kept_key_is_needed() {
    let world = World::new();
    let id = world.add(claude("Work")).unwrap().id;
    let before = world.settings();
    world.store.set(Behaviour::Locked);
    let result = world.update(&id, json!({ "storage": "session" }));
    assert_eq!(code(result), Code::StoreLocked);
    assert_eq!(world.settings(), before);
    world.store.set(Behaviour::Works);
    assert_eq!(world.store.accounts().len(), 1);
}

#[test]
fn a_model_added_after_the_selected_one_was_removed_starts_its_own_conversation() {
    let world = World::new();
    let first = world.add(claude("One")).unwrap().id;
    world.assistant.remove_model(&first).unwrap();
    let second = world.add(claude("Two")).unwrap().id;
    let state = world.assistant.state();
    assert_eq!(state.selected.as_ref(), Some(&second));
    assert_eq!(state.session.model_id.as_ref(), Some(&second));
}

#[test]
fn damaged_settings_keep_their_contents_and_no_key_is_stored() {
    let world = World::new();
    let file = world.folder.path().join("assistant.json");
    std::fs::write(&file, "damaged").unwrap();
    assert_eq!(code(world.add(claude("Work"))), Code::SettingsDamaged);
    assert!(world.store.accounts().is_empty());
    assert_eq!(std::fs::read_to_string(file).unwrap(), "damaged");
}

#[test]
fn the_agreement_says_what_is_sent_to_whom_and_what_it_costs() {
    let world = World::new();
    let first = world.add(claude("Work")).unwrap().id;
    let second = world
        .add(gateway("Gateway", "https://gateway.example.com/v1"))
        .unwrap()
        .id;
    let says = world.assistant.describe_consent(&first).unwrap();
    assert_eq!(says.recipient, "Anthropic");
    assert_eq!(says.destination, "https://api.anthropic.com/v1/messages");
    let sent = says.sent.join(" ");
    for kind in [
        "request", "date", "tasks", "plan", "doubts", "names", "notes",
    ] {
        assert!(sent.to_lowercase().contains(kind), "{kind}");
    }
    assert!(says.other_text.contains("covered by this agreement"));
    assert!(says
        .other_text
        .contains("does not send the text of your notes, working notes or boards"));
    assert!(says.cost.contains("charged") && says.cost.contains("second attempt"));
    assert!(says.network.contains("proxy"));
    assert!(says
        .company_rules
        .as_deref()
        .unwrap()
        .contains("company’s rules"));
    // models on this computer come with the stable release
    let all = serde_json::to_string(&says).unwrap().to_lowercase();
    assert!(!all.contains("ollama") && !all.contains("local model"));

    world.agree(&first);
    let next = world.assistant.describe_consent(&second).unwrap();
    assert_eq!(next.company_rules, None, "only the first time");
    assert_eq!(
        next.destination,
        "https://gateway.example.com/v1/chat/completions"
    );
    assert!(next.recipient.contains("https://gateway.example.com"));
}

fn listing() -> Reply {
    json_reply(200, &json!({ "data": [{ "id": "example-model" }] }))
}

#[tokio::test]
async fn nothing_is_sent_to_a_model_before_the_agreement_or_after_it_ends() {
    let server = Server::start(vec![listing(), listing()]);
    let world = World::new();
    let id = world
        .add(gateway("Gateway", &server.url("/v1")))
        .unwrap()
        .id;
    world.assistant.describe_consent(&id).unwrap();
    world.assistant.state();
    assert_eq!(code(world.assistant.test_model(&id).await), Code::NoConsent);
    assert_eq!(
        code(world.assistant.list_remote(&id).await),
        Code::NoConsent
    );
    assert!(server.received().is_empty());

    world.agree(&id);
    assert!(world.assistant.test_model(&id).await.unwrap().ok);
    assert_eq!(
        world.assistant.list_remote(&id).await.unwrap()[0].id,
        "example-model"
    );
    // neither sends anything of the workspace: both only ask what there is
    for request in server.received() {
        assert_eq!(request.method, "GET");
        assert!(request.body.is_empty());
        assert_eq!(request.path, "/v1/models");
    }

    assert!(!world.assistant.withdraw_consent(&id).unwrap().agreed);
    assert_eq!(code(world.assistant.test_model(&id).await), Code::NoConsent);
    world.agree(&id);
    world.assistant.set_enabled(false).unwrap();
    assert_eq!(code(world.assistant.test_model(&id).await), Code::Off);
    assert_eq!(code(world.assistant.list_remote(&id).await), Code::Off);
    assert_eq!(server.received().len(), 2);
    world.assistant.set_enabled(true).unwrap();
    // changing the token ends the agreement before anything more goes out
    world
        .update(&id, json!({ "credential": { "value": "new" } }))
        .unwrap();
    assert_eq!(code(world.assistant.test_model(&id).await), Code::NoConsent);
    assert_eq!(server.received().len(), 2);
}

#[tokio::test]
async fn a_test_says_what_failed_how_it_connected_and_where_the_key_is() {
    let server = Server::start(vec![Reply::new(401), listing()]);
    let world = World::new();
    let id = world
        .add(gateway("Gateway", &server.url("/v1")))
        .unwrap()
        .id;
    world.agree(&id);
    let failed = serde_json::to_value(world.assistant.test_model(&id).await.unwrap()).unwrap();
    assert_eq!(failed["ok"], false);
    assert_eq!(failed["error"]["code"], "auth");
    assert_eq!(
        failed["proxy"],
        json!({ "server": null, "source": "none", "note": null })
    );
    assert_eq!(failed["storage"], "system");
    assert!(!failed.to_string().contains(MARKER));
    let worked = world.assistant.test_model(&id).await.unwrap();
    assert!(worked.ok && worked.error.is_none());
}

#[tokio::test]
async fn a_missing_variable_is_named_and_nothing_is_sent() {
    let server = Server::start(vec![listing()]);
    let world = World::new();
    let mut entry = gateway("Gateway", &server.url("/v1"));
    entry["credential"] = json!({ "kind": "token" });
    entry["storage"] = json!("env");
    entry["envNames"] = json!({ "credential": "EXAMPLE_TOKEN" });
    let id = world.add(entry).unwrap().id;
    world.agree(&id);
    let result = world.assistant.test_model(&id).await.unwrap();
    let error = result.error.unwrap();
    assert_eq!(error.code, Code::EnvUnset);
    assert!(error.message.contains("EXAMPLE_TOKEN"));
    assert!(server.received().is_empty());
    world.environment.set("EXAMPLE_TOKEN", MARKER);
    assert!(world.assistant.test_model(&id).await.unwrap().ok);
}

#[tokio::test]
async fn a_failing_model_is_not_replaced_by_another() {
    let failing = Server::start(vec![Reply::new(500)]);
    let working = Server::start(vec![listing()]);
    let world = World::new();
    let first = world
        .add(gateway("Failing", &failing.url("/v1")))
        .unwrap()
        .id;
    let second = world
        .add(gateway("Working", &working.url("/v1")))
        .unwrap()
        .id;
    world.agree(&first);
    world.agree(&second);
    // a service that cannot give a list is sent the smallest request, once
    assert!(!world.assistant.test_model(&first).await.unwrap().ok);
    assert!(working.received().is_empty());
    assert_eq!(world.assistant.state().selected, Some(first));
}

#[tokio::test]
async fn a_providers_own_list_gives_each_models_size() {
    let server = Server::start(vec![json_reply(
        200,
        &json!({ "models": [{ "name": "models/claude-example", "inputTokenLimit": 32000,
                              "supportedGenerationMethods": ["generateContent"] }] }),
    )]);
    let world = World::new();
    world
        .assistant
        .redirect_for_tests(Provider::Gemini, &server.address)
        .unwrap();
    let mut entry = claude("Google");
    entry["provider"] = json!("gemini");
    let id = world.add(entry).unwrap().id;
    world.agree(&id);
    world.assistant.list_remote(&id).await.unwrap();
    assert_eq!(world.saved(&id).context_tokens, Some(32000));
    assert!(world.agreed(&id));
    world.update(&id, json!({ "model": "another" })).unwrap();
    assert_eq!(world.saved(&id).context_tokens, None);
}

#[test]
fn only_a_server_on_this_computer_can_stand_in_for_a_provider() {
    let world = World::new();
    let result = world
        .assistant
        .redirect_for_tests(Provider::OpenAi, "https://example.com");
    assert_eq!(code(result), Code::BadAddress);
}

#[tokio::test]
async fn withdrawing_or_turning_off_stops_what_is_running() {
    for turn_off in [false, true] {
        let server = Server::start(vec![Reply::new(200).end(End::Hang(Duration::from_secs(30)))]);
        let world = std::sync::Arc::new(World::new());
        let id = world
            .add(gateway("Gateway", &server.url("/v1")))
            .unwrap()
            .id;
        world.agree(&id);
        let (also, chosen) = (world.clone(), id.clone());
        let running = tokio::spawn(async move { also.assistant.test_model(&chosen).await });
        let began = Instant::now();
        while server.received().is_empty() {
            assert!(began.elapsed() < Duration::from_secs(10), "no request");
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        let at = Instant::now();
        if turn_off {
            world.assistant.set_enabled(false).unwrap();
        } else {
            world.assistant.withdraw_consent(&id).unwrap();
        }
        let result = running.await.unwrap().unwrap();
        assert!(at.elapsed() < Duration::from_secs(1));
        assert_eq!(result.error.unwrap().code, Code::Cancelled);
    }
}

#[test]
fn switching_models_starts_a_new_conversation_unless_carried_over() {
    let world = World::new();
    let first = world.add(claude("One")).unwrap().id;
    let second = world.add(claude("Two")).unwrap().id;
    let state = world.assistant.select_model(&second, true).unwrap();
    assert_eq!(state.session.model_id.as_ref(), Some(&second));
    let state = world.assistant.select_model(&first, false).unwrap();
    assert_eq!(state.session.model_id.as_ref(), Some(&first));
    assert!(state.session.requests.is_empty());
    let state = world.assistant.new_session().unwrap();
    assert_eq!(state.session.model_id.as_ref(), Some(&first));
    // the conversation is held in memory only
    for (_, bytes) in world.folder.files() {
        assert!(!String::from_utf8_lossy(&bytes).contains("requests"));
    }
}
