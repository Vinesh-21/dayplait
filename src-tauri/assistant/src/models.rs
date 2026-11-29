//! Adding, editing, removing and choosing models (FR-001, FR-003), and keeping their secrets as
//! FR-007 and FR-046 say. A key arrives once, goes to its store and is never given back.
//!
//! Nothing here connects to anything.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use serde::Deserialize;

use crate::config::{self, AssistantConfig, Credential, Id, Model, Provider, Storage, MAX_MODELS};
use crate::consent;
use crate::errors::{Code, Error, Result};
use crate::net::address;
use crate::secrets::env::VarName;
use crate::secrets::{Choice, Keys, Secret, SecretBundle, ADDRESS, CREDENTIAL, HEADER_PREFIX};

/// How the user wants a key kept.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Way {
    /// In the computer's secure storage, or what stands in for it on Windows.
    Automatic,
    /// In environment variables the user names.
    Env,
    /// Until the app closes.
    Session,
}

impl Way {
    fn of(storage: Option<Storage>) -> Self {
        match storage {
            Some(Storage::Env) => Self::Env,
            Some(Storage::Session) => Self::Session,
            _ => Self::Automatic,
        }
    }
}

#[derive(Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CredentialEntry {
    #[serde(default)]
    pub kind: Option<Credential>,
    #[serde(default)]
    pub value: Option<Secret>,
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HeaderEntry {
    pub name: String,
    /// Left out when editing to keep the value entered before.
    #[serde(default)]
    pub value: Option<Secret>,
}

/// What the page sends to add a model or to change one. What is left out stays as it is.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct Entry {
    pub name: Option<String>,
    pub provider: Option<Provider>,
    /// The model's name, or for Azure the deployment's.
    pub model: Option<String>,
    /// It may hold a key.
    pub address: Option<Secret>,
    pub api_version: Option<String>,
    pub credential: Option<CredentialEntry>,
    pub headers: Option<Vec<HeaderEntry>>,
    pub storage: Option<Way>,
    pub env_names: Option<BTreeMap<String, String>>,
    /// The user has been warned that the address appears to hold a key, and goes on.
    pub secret_address_ok: bool,
}

fn invalid(detail: &'static str) -> Error {
    Error::because(Code::Invalid, detail)
}

/// A value with the spaces around it removed; nothing if that leaves it empty.
fn filled(value: Option<&Secret>) -> Option<Secret> {
    let value = value?.expose().trim();
    (!value.is_empty()).then(|| Secret::new(value))
}

fn position(config: &AssistantConfig, id: &Id) -> Result<usize> {
    config
        .models
        .iter()
        .position(|model| &model.id == id)
        .ok_or_else(|| invalid("There is no such model."))
}

fn name(config: &AssistantConfig, own: Option<&Id>, entered: &str) -> Result<String> {
    let name = entered.trim();
    if name.is_empty() || name.chars().count() > 60 || name.chars().any(char::is_control) {
        return Err(invalid("Give the model a name of 1 to 60 characters."));
    }
    let lower = name.to_lowercase();
    if config
        .models
        .iter()
        .any(|model| Some(&model.id) != own && model.name.to_lowercase() == lower)
    {
        return Err(invalid("Another model already has this name."));
    }
    Ok(name.to_owned())
}

fn model_name(entered: &str) -> Result<String> {
    let name = entered.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(invalid(
            "Enter the model or deployment name, of 1 to 200 characters.",
        ));
    }
    Ok(name.to_owned())
}

/// Puts an entered address into the model. One that appears to hold a key is returned, to be kept
/// as a key is, and leaves only its server's name in the settings.
fn place(model: &mut Model, entered: &Secret, confirmed: bool) -> Result<Option<Secret>> {
    let parsed = address::parse(entered.expose())?;
    model.server = Some(parsed.server_name());
    model.secret_address = parsed.holds_secret();
    if !model.secret_address {
        model.address = Some(entered.expose().to_owned());
        return Ok(None);
    }
    if !confirmed {
        return Err(Error::new(Code::ConfirmSecretAddress));
    }
    model.address = None;
    Ok(Some(entered.clone()))
}

/// The names of the secrets a model has.
fn secret_names(model: &Model) -> BTreeSet<String> {
    let mut names: BTreeSet<String> = model
        .header_names
        .iter()
        .map(|name| format!("{HEADER_PREFIX}{name}"))
        .collect();
    if model.credential != Credential::None {
        names.insert(CREDENTIAL.to_owned());
    }
    if model.secret_address {
        names.insert(ADDRESS.to_owned());
    }
    names
}

/// The kind of credential and the extra headers an entry asks for, checked against the provider.
fn credentials(model: &mut Model, entry: &Entry) -> Result<()> {
    if let Some(kind) = entry.credential.as_ref().and_then(|c| c.kind) {
        model.credential = kind;
    }
    if let Some(headers) = &entry.headers {
        model.header_names = headers.iter().map(|h| h.name.trim().to_owned()).collect();
    }
    if model.provider != Provider::Compatible
        && (model.credential != Credential::Key || !model.header_names.is_empty())
    {
        return Err(invalid(
            "Only a compatible service may use a token or extra headers.",
        ));
    }
    if model.credential == Credential::None && model.header_names.is_empty() {
        return Err(invalid("Without a key or token, add an extra header."));
    }
    let key_header = (model.credential != Credential::None).then_some("authorization");
    address::header_names(&model.header_names, key_header)
}

/// The secrets to keep for a model whose key is new or changed: what was entered, filled in from
/// `before`, which is only given where the old values may be used again. Sets the model's key
/// number and variable names.
fn secrets(
    model: &mut Model,
    entry: &Entry,
    hidden: Option<Secret>,
    before: Option<&SecretBundle>,
    env_before: Option<&BTreeMap<String, String>>,
    way: Way,
) -> Result<(SecretBundle, Choice)> {
    let key_id = Id::random();
    model.key_id = Some(key_id.clone());
    let mut bundle = SecretBundle {
        credential: None,
        headers: BTreeMap::new(),
        address: None,
        key_id,
        provider: model.provider,
        server: model
            .bound_server()
            .ok_or_else(|| invalid("Enter the service's address."))?,
    };
    let entered_credential = filled(entry.credential.as_ref().and_then(|c| c.value.as_ref()));
    let entered_header = |name: &str| {
        let headers = entry.headers.iter().flatten();
        let found = headers.into_iter().find(|h| h.name.trim() == name)?;
        filled(found.value.as_ref())
    };

    if way == Way::Env {
        if entered_credential.is_some()
            || model
                .header_names
                .iter()
                .any(|n| entered_header(n).is_some())
        {
            return Err(invalid(
                "With environment variables, give the variables' names, not the keys.",
            ));
        }
        // a name left out keeps the one given before
        let mut given = env_before.cloned().unwrap_or_default();
        for (secret, name) in entry.env_names.iter().flatten() {
            if !name.trim().is_empty() {
                given.insert(secret.clone(), name.trim().to_owned());
            }
        }
        let mut names = BTreeMap::new();
        let mut chosen = BTreeMap::new();
        for secret in secret_names(model) {
            let name = given.get(&secret).ok_or_else(|| {
                invalid("Name a variable for each key, header and hidden address.")
            })?;
            let variable = VarName::try_from(name.clone()).map_err(|_| {
                invalid("A variable's name uses letters, digits and underscores, and does not start with a digit.")
            })?;
            names.insert(secret.clone(), name.clone());
            chosen.insert(secret, variable);
        }
        model.env_names = Some(names);
        return Ok((bundle, Choice::Env(chosen)));
    }

    model.env_names = None;
    let missing = |detail| Error::because(Code::NoKey, detail);
    if model.credential != Credential::None {
        bundle.credential = Some(
            entered_credential
                .or_else(|| before.and_then(|b| b.credential.clone()))
                .ok_or_else(|| missing("The key or token is needed."))?,
        );
    }
    for name in &model.header_names {
        let value = entered_header(name)
            .or_else(|| before.and_then(|b| b.headers.get(name).cloned()))
            .ok_or_else(|| missing("The value of each extra header is needed."))?;
        bundle.headers.insert(name.clone(), value);
    }
    if model.secret_address {
        bundle.address = Some(
            hidden
                .or_else(|| before.and_then(|b| b.address.clone()))
                .ok_or_else(|| missing("The address is needed again."))?,
        );
    }
    let choice = if way == Way::Session {
        Choice::Session
    } else {
        Choice::Automatic
    };
    Ok((bundle, choice))
}

/// The model as it will be once its secrets are kept this way, for checking beforehand.
fn as_kept(model: &Model, way: Way) -> Model {
    let mut sample = model.clone();
    sample.storage = Some(match way {
        Way::Env => Storage::Env,
        Way::Session => Storage::Session,
        Way::Automatic => Storage::System,
    });
    sample
}

/// Adds a model and keeps its secrets. The first one added is selected.
pub fn add(
    path: &Path,
    keys: &Keys,
    mut config: AssistantConfig,
    entry: Entry,
) -> Result<(AssistantConfig, Id)> {
    if config.models.len() >= MAX_MODELS {
        return Err(invalid(
            "Twenty models are the most there can be: remove one first.",
        ));
    }
    let provider = entry
        .provider
        .ok_or_else(|| invalid("Choose a provider."))?;
    if provider == Provider::Ollama {
        return Err(invalid("Models on this computer are not available yet."));
    }
    let mut model = Model {
        id: Id::random(),
        name: name(&config, None, entry.name.as_deref().unwrap_or_default())?,
        provider,
        model: model_name(entry.model.as_deref().unwrap_or_default())?,
        address: None,
        secret_address: false,
        server: None,
        api_version: None,
        credential: Credential::Key,
        header_names: Vec::new(),
        storage: None,
        env_names: None,
        key_id: None,
        context_tokens: None,
        consent: None,
    };
    let hidden = match (provider.needs_address(), filled(entry.address.as_ref())) {
        (true, Some(entered)) => place(&mut model, &entered, entry.secret_address_ok)?,
        (true, None) => return Err(invalid("Enter the service's address.")),
        (false, Some(_)) => return Err(invalid("This provider's address is fixed.")),
        (false, None) => None,
    };
    if provider == Provider::Azure {
        let version = entry.api_version.as_deref().map(str::trim);
        model.api_version = Some(
            version
                .filter(|v| !v.is_empty())
                .ok_or_else(|| invalid("Enter the API version."))?
                .to_owned(),
        );
    }
    credentials(&mut model, &entry)?;

    let way = entry.storage.unwrap_or(Way::Automatic);
    let (bundle, choice) = secrets(&mut model, &entry, hidden, None, None, way)?;
    // checked before anything is kept, so that a refused entry leaves nothing behind
    let mut checked = config.clone();
    checked.models.push(as_kept(&model, way));
    config::check(&checked)?;

    let id = model.id.clone();
    let storage = keys.save(&id, &bundle, choice)?;
    model.storage = Some(storage);
    config.models.push(model);
    config.selected.get_or_insert_with(|| id.clone());
    if let Err(error) = config::save(path, &config) {
        let _ = keys.remove(&id, storage);
        return Err(error);
    }
    Ok((config, id))
}

/// What came of changing a model.
pub struct Updated {
    pub config: AssistantConfig,
    /// The model had an agreement and no longer has: nothing more may be sent to it.
    pub agreement_dropped: bool,
    /// The change is saved, but this went wrong afterwards.
    pub leftover: Option<Error>,
}

/// Changes a model. A change of key, header, variable name or server needs the secrets again and
/// renews the key number; it, and a change of where data goes, ends the agreement (FR-046).
pub fn update(
    path: &Path,
    keys: &Keys,
    mut config: AssistantConfig,
    id: &Id,
    entry: Entry,
) -> Result<Updated> {
    let at = position(&config, id)?;
    let before = config.models[at].clone();
    if entry.provider.is_some_and(|p| p != before.provider) {
        return Err(invalid(
            "A model's provider cannot be changed: add a new model instead.",
        ));
    }
    let mut after = before.clone();
    if let Some(entered) = &entry.name {
        after.name = name(&config, Some(id), entered)?;
    }
    if let Some(entered) = &entry.model {
        after.model = model_name(entered)?;
        if after.model != before.model {
            after.context_tokens = None;
        }
    }
    let mut hidden = None;
    if let Some(entered) = filled(entry.address.as_ref()) {
        if !after.provider.needs_address() {
            return Err(invalid("This provider's address is fixed."));
        }
        hidden = place(&mut after, &entered, entry.secret_address_ok)?;
    }
    if let Some(version) = entry.api_version.as_deref().map(str::trim) {
        if after.provider == Provider::Azure && !version.is_empty() {
            after.api_version = Some(version.to_owned());
        }
    }
    credentials(&mut after, &entry)?;

    let way_before = Way::of(before.storage);
    let way = entry.storage.unwrap_or(way_before);
    let moved = after.bound_server() != before.bound_server();
    let value_entered = filled(entry.credential.as_ref().and_then(|c| c.value.as_ref())).is_some()
        || entry
            .headers
            .iter()
            .flatten()
            .any(|h| filled(h.value.as_ref()).is_some());
    let new_variables = way == Way::Env
        && entry.env_names.iter().flatten().any(|(secret, name)| {
            let kept = before.env_names.as_ref().and_then(|all| all.get(secret));
            let name = name.trim();
            secret_names(&after).contains(secret)
                && !name.is_empty()
                && kept.map(String::as_str) != Some(name)
        });
    let rekeyed = value_entered
        || hidden.is_some()
        || new_variables
        || moved
        || way != way_before
        || after.credential != before.credential
        || secret_names(&after) != secret_names(&before);

    let mut kept_before = None;
    let mut new_secrets = None;
    if rekeyed {
        // what was entered for one server is never carried to another
        if !moved && way_before != Way::Env {
            if let Some(server) = before.bound_server() {
                kept_before = match keys.load(&before, &server) {
                    Ok(kept) => Some(kept),
                    // it is there, and is waited for
                    Err(error) if error.code == Code::StoreLocked => return Err(error),
                    Err(_) => None,
                };
            }
        }
        let env_before = (!moved && way_before == Way::Env)
            .then_some(before.env_names.as_ref())
            .flatten();
        if moved && way == Way::Env && entry.env_names.is_none() {
            return Err(Error::because(
                Code::NoKey,
                "The address is on another server, so name the variables again.",
            ));
        }
        new_secrets = Some(secrets(
            &mut after,
            &entry,
            hidden,
            kept_before.as_ref(),
            env_before,
            way,
        )?);
    }

    let agreed_before = before.consent.is_some();
    let keeps = after.consent.as_ref().is_some_and(|given| {
        given.key_id == after.key_id && given.destination == consent::destination(&after)
    });
    if !keeps {
        after.consent = None;
    }
    let agreement_dropped = agreed_before && after.consent.is_none();

    let mut checked = config.clone();
    checked.models[at] = if rekeyed {
        as_kept(&after, way)
    } else {
        after.clone()
    };
    config::check(&checked)?;

    if let Some((bundle, choice)) = new_secrets {
        after.storage = Some(keys.save(id, &bundle, choice)?);
    }
    config.models[at] = after.clone();
    if let Err(error) = config::save(path, &config) {
        if rekeyed {
            if after.storage != before.storage {
                if let Some(storage) = after.storage {
                    let _ = keys.forget(id, storage);
                }
            } else if let Some(old) = &kept_before {
                let _ = keys.save(
                    id,
                    old,
                    if way == Way::Session {
                        Choice::Session
                    } else {
                        Choice::Automatic
                    },
                );
            }
        }
        return Err(error);
    }
    let mut leftover = None;
    if let Some(old) = before.storage {
        if rekeyed && after.storage != Some(old) && keys.forget(id, old).is_err() {
            leftover = Some(Error::because(
                Code::StoreBlocked,
                "The model was saved, but the key kept before could not be deleted.",
            ));
        }
    }
    Ok(Updated {
        config,
        agreement_dropped,
        leftover,
    })
}

/// Removes a model and deletes its secrets. Where they cannot be deleted, nothing changes. No other
/// model is selected in its place (FR-006).
pub fn remove(
    path: &Path,
    keys: &Keys,
    mut config: AssistantConfig,
    id: &Id,
) -> Result<AssistantConfig> {
    let at = position(&config, id)?;
    // a settings file that cannot be written would leave a model without its key
    config::save(path, &config)?;
    if let Some(storage) = config.models[at].storage {
        keys.remove(id, storage)?;
    }
    config.models.remove(at);
    if config.selected.as_ref() == Some(id) {
        config.selected = None;
    }
    config::save(path, &config)?;
    Ok(config)
}

pub fn select(path: &Path, mut config: AssistantConfig, id: &Id) -> Result<AssistantConfig> {
    position(&config, id)?;
    config.selected = Some(id.clone());
    config::save(path, &config)?;
    Ok(config)
}
