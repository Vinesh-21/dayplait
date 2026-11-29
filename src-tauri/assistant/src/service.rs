//! The assistant as the app uses it: what the page asks goes through here, so the desktop commands
//! and the program used by the browser tests behave the same.

use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};

use serde::Serialize;
use tokio_util::sync::CancellationToken;

use crate::config::{self, AssistantConfig, Credential, Id, Model, Provider, Storage};
use crate::consent::{self, Description, Permit};
use crate::errors::{Code, Error, Result};
use crate::models::{self, Entry};
use crate::net::{Net, Timeouts};
use crate::providers::{Connector, RemoteModel};
use crate::secrets::{Keys, SecretBundle};
#[cfg(feature = "test-endpoints")]
use crate::session::RequestState;
use crate::session::Session;

const SETTINGS_FILE: &str = "assistant.json";

/// Where a model runs.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Runs {
    Cloud,
    ThisComputer,
}

/// What the page is told about a model. No secret is part of it.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelState {
    pub id: Id,
    pub name: String,
    pub provider: Provider,
    pub model: String,
    /// Absent when the address holds a key.
    pub address: Option<String>,
    pub server: Option<String>,
    pub runs: Runs,
    pub agreed: bool,
    pub storage: Option<Storage>,
    pub credential: Credential,
    pub header_names: Vec<String>,
}

impl ModelState {
    fn of(model: &Model, agreed_now: &BTreeSet<Id>) -> Self {
        Self {
            id: model.id.clone(),
            name: model.name.clone(),
            provider: model.provider,
            model: model.model.clone(),
            address: model.address.clone(),
            server: model.bound_server(),
            runs: if model.provider == Provider::Ollama {
                Runs::ThisComputer
            } else {
                Runs::Cloud
            },
            agreed: consent::is_agreed(model, agreed_now),
            storage: model.storage,
            credential: model.credential,
            header_names: model.header_names.clone(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct CertificateState {
    pub subject: String,
    pub fingerprint: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkState {
    pub proxy: Option<String>,
    pub has_proxy_login: bool,
    pub certificates: Vec<CertificateState>,
    pub streaming: bool,
}

/// Everything the page needs to draw itself.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub enabled: bool,
    /// Why nothing can be done, such as a damaged settings file.
    pub problem: Option<Error>,
    pub models: Vec<ModelState>,
    pub selected: Option<Id>,
    pub network: NetworkState,
    pub session: Session,
}

impl State {
    fn of(config: &AssistantConfig, agreed_now: &BTreeSet<Id>, session: Session) -> Self {
        let network = &config.network;
        Self {
            enabled: config.enabled,
            problem: None,
            models: config
                .models
                .iter()
                .map(|model| ModelState::of(model, agreed_now))
                .collect(),
            selected: config.selected.clone(),
            session,
            network: NetworkState {
                proxy: network.proxy.clone(),
                has_proxy_login: network.proxy_login.is_some(),
                certificates: network
                    .certificates
                    .iter()
                    .map(|c| CertificateState {
                        subject: c.subject.clone(),
                        fingerprint: c.fingerprint.clone(),
                    })
                    .collect(),
                streaming: network.streaming,
            },
        }
    }

    fn unusable(problem: Error, session: Session) -> Self {
        Self {
            enabled: false,
            problem: Some(problem),
            ..Self::of(&AssistantConfig::default(), &BTreeSet::new(), session)
        }
    }
}

/// The proxy a connection used, and where it came from.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyUsed {
    pub server: Option<String>,
    /// `app`, `environment`, `computer` or `none`.
    pub source: &'static str,
    pub note: Option<String>,
}

/// What a test of a model found.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub ok: bool,
    pub error: Option<Error>,
    pub proxy: ProxyUsed,
    /// Where the model's key is kept.
    pub storage: Option<Storage>,
}

/// What cancels work: everything, or one model's.
#[derive(Default)]
struct Running {
    all: CancellationToken,
    models: HashMap<Id, CancellationToken>,
}

/// What is needed to contact one agreed model.
struct Job {
    permit: Permit,
    secrets: Result<SecretBundle>,
    model: String,
    storage: Option<Storage>,
    cancel: CancellationToken,
}

pub struct Assistant {
    settings: PathBuf,
    keys: Keys,
    /// Held while the settings are read and written, so that no change is lost.
    changes: Mutex<()>,
    /// Cancelled when the assistant is turned off, or one model may no longer be sent anything.
    running: Mutex<Running>,
    /// Made when something is first to be contacted.
    connector: OnceLock<Connector>,
    session: Mutex<Session>,
    /// The models agreed to since the app started: all that counts for a key kept for the session.
    agreed_now: Mutex<BTreeSet<Id>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    // what is behind these locks cannot be left half changed
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn no_such_model() -> Error {
    Error::because(Code::Invalid, "There is no such model.")
}

fn find<'a>(config: &'a AssistantConfig, id: &Id) -> Result<&'a Model> {
    config
        .models
        .iter()
        .find(|model| &model.id == id)
        .ok_or_else(no_such_model)
}

impl Assistant {
    /// `settings_folder` is the app's settings folder. Nothing is read or contacted yet.
    pub fn new(settings_folder: &Path, keys: Keys) -> Self {
        Self {
            settings: settings_folder.join(SETTINGS_FILE),
            keys,
            changes: Mutex::new(()),
            running: Mutex::default(),
            connector: OnceLock::new(),
            session: Mutex::default(),
            agreed_now: Mutex::default(),
        }
    }

    pub fn keys(&self) -> &Keys {
        &self.keys
    }

    /// The settings, or the defaults when the assistant has not been set up.
    fn config(&self) -> Result<AssistantConfig> {
        Ok(config::load(&self.settings)?.unwrap_or_default())
    }

    /// The state to show. The conversation goes with the selected model.
    fn shown(&self, config: &AssistantConfig) -> State {
        let mut session = lock(&self.session);
        // with no model selected the conversation waits, to be carried over or not
        if config.selected.is_some() {
            session.switch(config.selected.clone(), false);
        }
        State::of(config, &lock(&self.agreed_now), session.clone())
    }

    pub fn state(&self) -> State {
        let _held = lock(&self.changes);
        match self.config() {
            Ok(config) => self.shown(&config),
            Err(problem) => State::unusable(problem, lock(&self.session).clone()),
        }
    }

    /// Turns the assistant on or off. Off cancels whatever is running.
    pub fn set_enabled(&self, enabled: bool) -> Result<State> {
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let was = config.enabled;
        config.enabled = enabled;
        config::save(&self.settings, &config)?;
        let mut running = lock(&self.running);
        if !enabled {
            running.all.cancel();
        } else if !was {
            *running = Running::default();
        }
        drop(running);
        Ok(self.shown(&config))
    }

    /// What a request must be started with. It is already cancelled when the assistant is off or
    /// cannot be used, so that nothing starts then.
    pub fn request_token(&self) -> CancellationToken {
        let usable = {
            let _held = lock(&self.changes);
            self.config().is_ok_and(|config| config.enabled)
        };
        let token = lock(&self.running).all.child_token();
        if !usable {
            token.cancel();
        }
        token
    }

    /// Cancels what is running with a model that may no longer be sent anything.
    fn stop(&self, id: &Id) {
        if let Some(token) = lock(&self.running).models.remove(id) {
            token.cancel();
        }
        lock(&self.agreed_now).remove(id);
    }

    pub fn add_model(&self, entry: Entry) -> Result<ModelState> {
        let _held = lock(&self.changes);
        let (config, id) = models::add(&self.settings, &self.keys, self.config()?, entry)?;
        let added = ModelState::of(find(&config, &id)?, &lock(&self.agreed_now));
        drop(self.shown(&config));
        Ok(added)
    }

    pub fn update_model(&self, id: &Id, entry: Entry) -> Result<ModelState> {
        let _held = lock(&self.changes);
        let updated = models::update(&self.settings, &self.keys, self.config()?, id, entry)?;
        if updated.agreement_dropped {
            self.stop(id);
        }
        match updated.leftover {
            Some(problem) => Err(problem),
            None => Ok(ModelState::of(
                find(&updated.config, id)?,
                &lock(&self.agreed_now),
            )),
        }
    }

    /// Removes a model and its key.
    pub fn remove_model(&self, id: &Id) -> Result<State> {
        let _held = lock(&self.changes);
        let config = models::remove(&self.settings, &self.keys, self.config()?, id)?;
        self.stop(id);
        Ok(self.shown(&config))
    }

    /// Chooses the model to use. Unless the conversation is carried over, a new one starts.
    pub fn select_model(&self, id: &Id, carry_over: bool) -> Result<State> {
        let _held = lock(&self.changes);
        let config = models::select(&self.settings, self.config()?, id)?;
        lock(&self.session).switch(Some(id.clone()), carry_over);
        Ok(self.shown(&config))
    }

    pub fn new_session(&self) -> Result<State> {
        let _held = lock(&self.changes);
        let config = self.config()?;
        lock(&self.session).start(config.selected.clone());
        Ok(self.shown(&config))
    }

    /// Puts a request into the conversation, for tests of what happens to it.
    #[cfg(feature = "test-endpoints")]
    pub fn add_request_for_tests(&self, text: &str, state: RequestState) {
        lock(&self.session).add(text.to_owned(), state);
    }

    /// What the agreement screen says for a model.
    pub fn describe_consent(&self, id: &Id) -> Result<Description> {
        let _held = lock(&self.changes);
        let config = self.config()?;
        let first = config.models.iter().all(|model| model.consent.is_none());
        Ok(consent::describe(find(&config, id)?, first))
    }

    pub fn give_consent(&self, id: &Id) -> Result<ModelState> {
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let model = config
            .models
            .iter_mut()
            .find(|model| &model.id == id)
            .ok_or_else(no_such_model)?;
        // a key kept for the session is gone after a restart: it is entered again first
        if model.storage == Some(Storage::Session) {
            let server = model.bound_server().unwrap_or_default();
            self.keys.load(model, &server)?;
        }
        consent::give(model);
        config::save(&self.settings, &config)?;
        lock(&self.agreed_now).insert(id.clone());
        Ok(ModelState::of(find(&config, id)?, &lock(&self.agreed_now)))
    }

    /// Takes the agreement back: nothing more is sent to the model.
    pub fn withdraw_consent(&self, id: &Id) -> Result<ModelState> {
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let model = config
            .models
            .iter_mut()
            .find(|model| &model.id == id)
            .ok_or_else(no_such_model)?;
        model.consent = None;
        // stopped even if the file then cannot be written
        self.stop(id);
        config::save(&self.settings, &config)?;
        Ok(ModelState::of(find(&config, id)?, &lock(&self.agreed_now)))
    }

    fn connector(&self) -> Result<&Connector> {
        if let Some(connector) = self.connector.get() {
            return Ok(connector);
        }
        let made = Connector::new(Net::new(Timeouts::default())?);
        Ok(self.connector.get_or_init(|| made))
    }

    /// Sends a fixed provider's requests to a server on this computer instead, for tests.
    #[cfg(feature = "test-endpoints")]
    pub fn redirect_for_tests(&self, provider: Provider, server: &str) -> Result<()> {
        self.connector()?.redirect_for_tests(provider, server)
    }

    /// What is needed to contact a model, if the assistant is on and the model agreed to.
    fn job(&self, id: &Id) -> Result<Job> {
        let (model, permit, cancel) = {
            let _held = lock(&self.changes);
            let config = self.config()?;
            if !config.enabled {
                return Err(Error::new(Code::Off));
            }
            let model = find(&config, id)?.clone();
            let permit = consent::permit(&model, &lock(&self.agreed_now))?;
            // taken while the settings are held, so that a withdrawal cannot slip between
            let mut running = lock(&self.running);
            let all = running.all.clone();
            let cancel = running
                .models
                .entry(id.clone())
                .or_insert_with(|| all.child_token())
                .clone();
            (model, permit, cancel)
        };
        // read without holding the settings: the computer may ask the user to unlock its store
        let secrets = self
            .keys
            .load(&model, &model.bound_server().unwrap_or_default());
        Ok(Job {
            permit,
            secrets,
            model: model.model,
            storage: model.storage,
            cancel,
        })
    }

    /// The models an agreed model's service offers.
    pub async fn list_remote(&self, id: &Id) -> Result<Vec<RemoteModel>> {
        let job = self.job(id)?;
        let connector = self.connector()?;
        let provider = connector.connect(job.permit, job.secrets?)?;
        let found = provider.list_models(&job.cancel).await?;
        let size = found
            .iter()
            .find(|offered| offered.id == job.model)
            .and_then(|offered| offered.context_tokens);
        if let Some(size) = size {
            self.keep_size(id, &job.model, size);
        }
        Ok(found)
    }

    /// Keeps how much a model can read, once its service has said. Only a help, so a failure to
    /// save it is not one.
    fn keep_size(&self, id: &Id, name: &str, size: u32) {
        let _held = lock(&self.changes);
        let Ok(mut config) = self.config() else {
            return;
        };
        let model = config
            .models
            .iter_mut()
            .find(|model| &model.id == id && model.model == name);
        if let Some(model) = model {
            if model.context_tokens != Some(size) {
                model.context_tokens = Some(size);
                if let Err(error) = config::save(&self.settings, &config) {
                    log::warn!("a model's size was not saved: {error}");
                }
            }
        }
    }

    /// Whether an agreed model answers. No workspace data is sent.
    pub async fn test_model(&self, id: &Id) -> Result<TestResult> {
        let Job {
            permit,
            secrets,
            model,
            storage,
            cancel,
        } = self.job(id)?;
        let connector = self.connector()?;
        let outcome = async {
            let provider = connector.connect(permit, secrets?)?;
            provider.check(&model, &cancel).await
        }
        .await;
        Ok(TestResult {
            ok: outcome.is_ok(),
            error: outcome.err(),
            // every connection is direct until a proxy can be chosen
            proxy: ProxyUsed {
                server: None,
                source: "none",
                note: None,
            },
            storage,
        })
    }
}
