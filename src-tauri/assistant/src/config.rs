//! assistant.json: the assistant's settings, models, agreements and network settings. It belongs to
//! this computer, is kept in the app's settings folder and never travels with the data file
//! (FR-008). It holds no secret. The rules are in specs/002-ai-assistant/data-model.md.
//!
//! A file that breaks a rule is damaged: it is reported and never replaced.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{ErrorKind, Read, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::errors::{Code, Error, Result};
use crate::net::address;
use crate::secrets::env::VarName;
use crate::secrets::{ADDRESS, CREDENTIAL, HEADER_PREFIX};

pub const VERSION: u32 = 1;
pub const MAX_MODELS: usize = 20;
pub const MAX_CERTIFICATES: usize = 10;
const MAX_NAME: usize = 60;
const MAX_MODEL_NAME: usize = 200;
const MAX_TEXT: usize = 2000;
const MAX_FILE: u64 = 1024 * 1024;
const OLLAMA_ADDRESS: &str = "http://127.0.0.1:11434";

/// An identifier the app makes: 8 to 32 lower-case letters and digits. It names files and store
/// accounts, so nothing else is ever accepted.
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Id(String);

impl Id {
    pub fn random() -> Self {
        Self(uuid::Uuid::new_v4().simple().to_string())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for Id {
    type Error = &'static str;

    fn try_from(text: String) -> std::result::Result<Self, Self::Error> {
        let fits = (8..=32).contains(&text.len())
            && text
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
        fits.then_some(Self(text)).ok_or("not an identifier")
    }
}

impl From<Id> for String {
    fn from(id: Id) -> Self {
        id.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Ollama,
    Anthropic,
    OpenAi,
    Gemini,
    Azure,
    Compatible,
}

impl Provider {
    /// Whether the user enters this provider's address.
    pub fn needs_address(self) -> bool {
        matches!(self, Self::Azure | Self::Compatible)
    }

    /// The server of a provider whose address is fixed.
    pub fn fixed_server(self) -> Option<&'static str> {
        match self {
            Self::Anthropic => Some("https://api.anthropic.com"),
            Self::OpenAi => Some("https://api.openai.com"),
            Self::Gemini => Some("https://generativelanguage.googleapis.com"),
            Self::Ollama | Self::Azure | Self::Compatible => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Credential {
    Key,
    Token,
    None,
}

/// Where a secret is kept.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Storage {
    System,
    UserEncrypted,
    Env,
    Session,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Consent {
    /// When the user agreed, such as `2026-11-29T09:30:00Z`.
    pub at: String,
    pub provider: Provider,
    /// The server and path that will receive data.
    pub destination: String,
    pub key_id: Option<Id>,
    /// Which wording of the agreement was shown.
    pub text_version: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Model {
    pub id: Id,
    pub name: String,
    pub provider: Provider,
    /// The model's name, or for Azure the deployment's.
    pub model: String,
    /// Entered by the user; absent when it holds a key.
    pub address: Option<String>,
    pub secret_address: bool,
    /// Scheme, host and port of the entered address.
    pub server: Option<String>,
    pub api_version: Option<String>,
    pub credential: Credential,
    pub header_names: Vec<String>,
    pub storage: Option<Storage>,
    /// For environment storage: each secret's name and the variable holding it.
    pub env_names: Option<BTreeMap<String, String>>,
    /// Renewed whenever a secret or a variable's name changes.
    pub key_id: Option<Id>,
    pub context_tokens: Option<u32>,
    pub consent: Option<Consent>,
}

impl Model {
    /// The server this model's secrets may be sent to.
    pub fn bound_server(&self) -> Option<String> {
        self.provider
            .fixed_server()
            .map(str::to_owned)
            .or_else(|| self.server.clone())
    }

    /// The names of the secrets this model has.
    fn secret_names(&self) -> BTreeSet<String> {
        let mut names: BTreeSet<String> = self
            .header_names
            .iter()
            .map(|name| format!("{HEADER_PREFIX}{name}"))
            .collect();
        if self.credential != Credential::None {
            names.insert(CREDENTIAL.to_owned());
        }
        if self.secret_address {
            names.insert(ADDRESS.to_owned());
        }
        names
    }

    fn check(&self) -> Check {
        text(
            &self.name,
            MAX_NAME,
            "A model's name is 1 to 60 characters.",
        )?;
        // local models arrive with the stable release (FR-064)
        ensure(
            self.provider != Provider::Ollama,
            "Models on this computer are not available yet.",
        )?;
        text(
            &self.model,
            MAX_MODEL_NAME,
            "A model is 1 to 200 characters.",
        )?;
        ensure(
            !self.model.chars().any(char::is_control),
            "A model's name is on one line.",
        )?;

        if self.provider.needs_address() {
            let server = self.server.as_deref().ok_or("A server name is missing.")?;
            if self.secret_address {
                ensure(self.address.is_none(), "A secret address is not kept here.")?;
                let alone = address::parse(server).map_err(|_| "The server name is wrong.")?;
                ensure(alone.server_name() == server, "The server name is wrong.")?;
            } else {
                let entered = self.address.as_deref().ok_or("An address is missing.")?;
                let entered = address::parse(entered).map_err(|_| "An address is not allowed.")?;
                ensure(!entered.holds_secret(), "An address holds a key.")?;
                ensure(entered.server_name() == server, "The server name is wrong.")?;
            }
        } else {
            ensure(
                self.address.is_none() && self.server.is_none() && !self.secret_address,
                "This provider has no address of its own.",
            )?;
        }

        match (self.provider, self.api_version.as_deref()) {
            (Provider::Azure, Some(version)) => {
                ensure(is_api_version(version), "The API version is wrong.")?
            }
            (Provider::Azure, None) => return Err("An API version is missing."),
            (_, Some(_)) => return Err("Only Azure has an API version."),
            (_, None) => {}
        }

        ensure(
            self.provider == Provider::Compatible
                || (self.credential == Credential::Key && self.header_names.is_empty()),
            "Only a compatible service may use a token or extra headers.",
        )?;
        ensure(
            self.credential != Credential::None || !self.header_names.is_empty(),
            "Without a key or token an extra header is needed.",
        )?;
        let key_header = (self.credential != Credential::None).then_some("authorization");
        address::header_names(&self.header_names, key_header)
            .map_err(|_| "An extra header is not allowed.")?;

        ensure(
            self.storage.is_some() && self.key_id.is_some(),
            "Where the key is kept is missing.",
        )?;
        env_names(
            self.storage == Some(Storage::Env),
            self.env_names.as_ref(),
            &self.secret_names(),
        )?;
        ensure(
            self.context_tokens != Some(0),
            "A model's size limit is wrong.",
        )?;

        if let Some(consent) = &self.consent {
            ensure(is_time(&consent.at), "An agreement's time is wrong.")?;
            text(
                &consent.destination,
                MAX_TEXT,
                "An agreement has no destination.",
            )?;
            ensure(
                consent.text_version > 0,
                "An agreement's wording is unknown.",
            )?;
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProxyLogin {
    pub storage: Storage,
    pub key_id: Id,
    /// For environment storage: the variables holding `user` and `password`.
    pub env_names: Option<BTreeMap<String, String>>,
}

/// A company certificate the user added.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Certificate {
    /// The file in `certificates/`: the fingerprint followed by `.pem`.
    pub file: String,
    pub subject: String,
    /// SHA-256 of the certificate, as 64 lower-case hexadecimal characters.
    pub fingerprint: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkSettings {
    pub proxy: Option<String>,
    pub proxy_login: Option<ProxyLogin>,
    pub certificates: Vec<Certificate>,
    /// For cloud models.
    pub streaming: bool,
}

impl Default for NetworkSettings {
    fn default() -> Self {
        Self {
            proxy: None,
            proxy_login: None,
            certificates: Vec::new(),
            streaming: true,
        }
    }
}

impl NetworkSettings {
    fn check(&self) -> Check {
        if let Some(proxy) = &self.proxy {
            address::proxy(proxy).map_err(|_| "The proxy address is wrong.")?;
        }
        if let Some(login) = &self.proxy_login {
            ensure(self.proxy.is_some(), "A proxy login has no proxy.")?;
            let names = ["user", "password"].map(str::to_owned).into();
            env_names(
                login.storage == Storage::Env,
                login.env_names.as_ref(),
                &names,
            )?;
        }
        ensure(
            self.certificates.len() <= MAX_CERTIFICATES,
            "Too many certificates.",
        )?;
        let mut seen = BTreeSet::new();
        for certificate in &self.certificates {
            let fingerprint = &certificate.fingerprint;
            ensure(
                fingerprint.len() == 64
                    && fingerprint
                        .bytes()
                        .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
                "A certificate's fingerprint is wrong.",
            )?;
            ensure(
                certificate.file == format!("{fingerprint}.pem"),
                "A certificate's file name is wrong.",
            )?;
            text(
                &certificate.subject,
                MAX_TEXT,
                "A certificate has no subject.",
            )?;
            ensure(seen.insert(fingerprint), "A certificate is listed twice.")?;
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssistantConfig {
    pub version: u32,
    /// Off: no connection of any kind is made.
    pub enabled: bool,
    /// For models on this computer, from the stable release.
    pub ollama_address: String,
    pub models: Vec<Model>,
    pub selected: Option<Id>,
    pub network: NetworkSettings,
}

impl Default for AssistantConfig {
    fn default() -> Self {
        Self {
            version: VERSION,
            enabled: true,
            ollama_address: OLLAMA_ADDRESS.to_owned(),
            models: Vec::new(),
            selected: None,
            network: NetworkSettings::default(),
        }
    }
}

impl AssistantConfig {
    fn check(&self) -> Check {
        ensure(self.version == VERSION, "The file is from another version.")?;
        let ollama = address::parse(&self.ollama_address);
        ensure(
            ollama.is_ok_and(|a| a.url().scheme() == "http" && a.is_this_computer()),
            "The address for local models is not on this computer.",
        )?;
        ensure(
            self.models.len() <= MAX_MODELS,
            "There are too many models.",
        )?;
        let mut ids = BTreeSet::new();
        let mut names = BTreeSet::new();
        for model in &self.models {
            model.check()?;
            ensure(ids.insert(&model.id), "Two models share an identifier.")?;
            ensure(
                names.insert(model.name.to_lowercase()),
                "Two models share a name.",
            )?;
        }
        if let Some(selected) = &self.selected {
            ensure(ids.contains(selected), "The selected model is not listed.")?;
        }
        self.network.check()
    }

    /// An agreement counts only while it still matches its model; otherwise it is asked again.
    fn drop_stale_agreements(&mut self) {
        for model in &mut self.models {
            let stale = model.consent.as_ref().is_some_and(|consent| {
                consent.provider != model.provider || consent.key_id != model.key_id
            });
            if stale {
                model.consent = None;
            }
        }
    }
}

type Check = std::result::Result<(), &'static str>;

fn ensure(holds: bool, otherwise: &'static str) -> Check {
    holds.then_some(()).ok_or(otherwise)
}

/// From 1 to `most` characters.
fn text(value: &str, most: usize, otherwise: &'static str) -> Check {
    ensure(
        !value.is_empty() && value.chars().count() <= most,
        otherwise,
    )
}

fn env_names(
    used: bool,
    names: Option<&BTreeMap<String, String>>,
    secrets: &BTreeSet<String>,
) -> Check {
    match (used, names) {
        (false, None) => Ok(()),
        (true, Some(names)) => {
            ensure(
                names.keys().eq(secrets.iter()),
                "Variables do not match the secrets.",
            )?;
            for name in names.values() {
                VarName::try_from(name.clone()).map_err(|_| "A variable's name is wrong.")?;
            }
            Ok(())
        }
        _ => Err("Variable names and storage do not agree."),
    }
}

/// `YYYY-MM-DD`, optionally followed by `-preview`.
fn is_api_version(text: &str) -> bool {
    let date = text.strip_suffix("-preview").unwrap_or(text);
    matches_shape(date, "0000-00-00")
}

/// `YYYY-MM-DDTHH:MM:SSZ`, with an optional fraction of a second.
fn is_time(text: &str) -> bool {
    let Some(text) = text.strip_suffix('Z') else {
        return false;
    };
    let (whole, fraction) = text.split_once('.').unwrap_or((text, "0"));
    matches_shape(whole, "0000-00-00T00:00:00")
        && !fraction.is_empty()
        && fraction.bytes().all(|b| b.is_ascii_digit())
}

/// Whether `text` has a digit wherever `shape` has `0`, and the same character elsewhere.
fn matches_shape(text: &str, shape: &str) -> bool {
    text.len() == shape.len()
        && text.bytes().zip(shape.bytes()).all(|(t, s)| match s {
            b'0' => t.is_ascii_digit(),
            other => t == other,
        })
}

fn damaged(detail: &'static str) -> Error {
    Error::because(Code::SettingsDamaged, detail)
}

/// The settings, or `None` when there is no file yet.
pub fn load(path: &Path) -> Result<Option<AssistantConfig>> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(damaged("The file cannot be read.")),
    };
    let mut bytes = Vec::new();
    file.take(MAX_FILE + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| damaged("The file cannot be read."))?;
    if bytes.len() as u64 > MAX_FILE {
        return Err(damaged("The file is far too large."));
    }
    let mut config: AssistantConfig =
        serde_json::from_slice(&bytes).map_err(|_| damaged("The file cannot be understood."))?;
    // an agreement that no longer matches is checked for its form first, like any other
    config.check().map_err(damaged)?;
    config.drop_stale_agreements();
    Ok(Some(config))
}

/// Whether the settings keep every rule, as they must before they are written.
pub fn check(config: &AssistantConfig) -> Result<()> {
    config
        .check()
        .map_err(|detail| Error::because(Code::Invalid, detail))
}

/// Writes the settings whole: to a new file that then takes the old one's place. A damaged file is
/// left as it is.
pub fn save(path: &Path, config: &AssistantConfig) -> Result<()> {
    load(path)?;
    check(config)?;
    let unwritable = || Error::new(Code::SettingsUnwritable);
    let bytes = serde_json::to_vec_pretty(config).map_err(|_| unwritable())?;
    let folder = path.parent().ok_or_else(unwritable)?;
    std::fs::create_dir_all(folder).map_err(|_| unwritable())?;
    let temporary = folder.join(format!(".assistant-{}.tmp", Id::random().as_str()));
    let written = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .and_then(|mut file| file.write_all(&bytes).and_then(|()| file.sync_all()))
        .and_then(|()| std::fs::rename(&temporary, path));
    written.map_err(|_| {
        let _ = std::fs::remove_file(&temporary);
        unwritable()
    })
}
