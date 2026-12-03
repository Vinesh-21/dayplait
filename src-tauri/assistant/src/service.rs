//! The assistant as the app uses it: what the page asks goes through here, so the desktop commands
//! and the program used by the browser tests behave the same.

use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};

use serde::Serialize;
use tokio_util::sync::CancellationToken;

use crate::config::{self, AssistantConfig, Credential, Id, Model, Provider, ProxyLogin, Storage};
use crate::consent::{self, Description, Permit};
use crate::errors::{Code, Error, Result};
use crate::models::{self, Entry, Way as KeyWay};
use crate::net::certs::{self, Folder as Certificates};
use crate::net::proxy::{self, Login, Route, Source};
use crate::net::{address, diagnose, probe, system_proxy, Net, Timeouts, Way};
use crate::providers::{Connector, RemoteModel};
use crate::secrets::env::VarName;
use crate::secrets::{Choice, Keys, ProxyLoginSecret, Secret, SecretBundle, PASSWORD, USER};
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
    /// Where the login of the proxy is kept.
    pub login_storage: Option<Storage>,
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
                login_storage: network.proxy_login.as_ref().map(|login| login.storage),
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

impl ProxyUsed {
    fn none() -> Self {
        Self {
            server: None,
            source: "none",
            note: None,
        }
    }

    fn of(route: &Route) -> Self {
        Self {
            server: route.server(),
            source: route.source.as_str(),
            note: route.note.clone(),
        }
    }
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

/// The network settings, as they were when a piece of work began.
struct Network {
    proxy: Option<String>,
    login: Option<ProxyLogin>,
    certificates: Vec<config::Certificate>,
    streaming: bool,
}

impl Network {
    fn of(config: &AssistantConfig) -> Self {
        let network = &config.network;
        Self {
            proxy: network.proxy.clone(),
            login: network.proxy_login.clone(),
            certificates: network.certificates.clone(),
            streaming: network.streaming,
        }
    }
}

/// What is needed to contact one agreed model.
struct Job {
    permit: Permit,
    secrets: Result<SecretBundle>,
    model: String,
    storage: Option<Storage>,
    cancel: CancellationToken,
    network: Network,
}

/// The settings the page edits, and the proxy a test would use.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkView {
    pub network: NetworkState,
    /// The proxy a cloud model's requests would use, and where it comes from. Never its login.
    pub proxy: ProxyUsed,
    /// Why no proxy can be named, such as a configuration script.
    pub problem: Option<Error>,
}

/// A login typed for the proxy. Both parts are needed, and neither is ever given back.
#[derive(Clone, Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LoginEntry {
    #[serde(default)]
    pub user: Option<Secret>,
    #[serde(default)]
    pub password: Option<Secret>,
}

/// What the page sends to change the network settings. What is left out stays as it is.
#[derive(Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct NetworkEdit {
    /// The proxy's address; empty takes it away, and its login with it.
    pub proxy: Option<String>,
    pub login: Option<LoginEntry>,
    /// Where to keep the login: `automatic`, `env` or `session`.
    pub login_storage: Option<KeyWay>,
    /// For `env`: the variables holding `user` and `password`.
    pub login_env_names: Option<std::collections::BTreeMap<String, String>>,
    pub remove_login: bool,
    pub streaming: Option<bool>,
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
    /// What tests say about the computer and the time limits, instead of asking the real ones.
    computer: Mutex<Option<proxy::Computer>>,
    timeouts: Mutex<Timeouts>,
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
            computer: Mutex::new(None),
            timeouts: Mutex::new(Timeouts::default()),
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
        let made = Connector::new(Net::new(*lock(&self.timeouts))?);
        Ok(self.connector.get_or_init(|| made))
    }

    /// Says what the computer's proxy settings are, instead of reading them, for tests.
    #[cfg(feature = "test-endpoints")]
    pub fn set_computer_proxy_for_tests(&self, computer: proxy::Computer) {
        *lock(&self.computer) = Some(computer);
    }

    /// Shortens the time limits, for tests. Must be called before anything is contacted.
    #[cfg(feature = "test-endpoints")]
    pub fn set_timeouts_for_tests(&self, timeouts: Timeouts) {
        *lock(&self.timeouts) = timeouts;
    }

    fn computer(&self) -> proxy::Computer {
        lock(&self.computer)
            .clone()
            .unwrap_or_else(system_proxy::read)
    }

    /// Sends a fixed provider's requests to a server on this computer instead, for tests.
    #[cfg(feature = "test-endpoints")]
    pub fn redirect_for_tests(&self, provider: Provider, server: &str) -> Result<()> {
        self.connector()?.redirect_for_tests(provider, server)
    }

    /// What is needed to contact a model, if the assistant is on and the model agreed to.
    fn job(&self, id: &Id) -> Result<Job> {
        let (model, permit, cancel, network) = {
            let _held = lock(&self.changes);
            let config = self.config()?;
            if !config.enabled {
                return Err(Error::new(Code::Off));
            }
            let model = find(&config, id)?.clone();
            let network = Network::of(&config);
            let permit = consent::permit(&model, &lock(&self.agreed_now))?;
            // taken while the settings are held, so that a withdrawal cannot slip between
            let mut running = lock(&self.running);
            let all = running.all.clone();
            let cancel = running
                .models
                .entry(id.clone())
                .or_insert_with(|| all.child_token())
                .clone();
            (model, permit, cancel, network)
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
            network,
        })
    }

    fn certificates(&self) -> Certificates {
        Certificates::new(self.settings.parent().map_or_else(
            || PathBuf::from("certificates"),
            |folder| folder.join("certificates"),
        ))
    }

    /// How to reach `base`: the proxy chosen for it, with its login, and the certificates added.
    fn way_for(&self, base: &url::Url, network: &Network) -> Result<Way> {
        let app = network.proxy.as_deref().map(address::proxy).transpose()?;
        let mut route = proxy::choose(base, app.as_ref(), self.keys.variables(), &self.computer())?;
        if route.source == Source::App {
            if let (Some(kept), Some(url)) = (&network.login, &route.proxy) {
                let secret = self
                    .keys
                    .load_proxy_login(kept, &address::server_name(url))?;
                route.login = Some(Login {
                    user: secret.user,
                    password: secret.password,
                });
            }
        }
        let added = if address::is_this_computer(base) {
            Vec::new()
        } else {
            self.certificates().load(&network.certificates)?
        };
        Ok(Way::new(route, added))
    }

    /// The models an agreed model's service offers.
    pub async fn list_remote(&self, id: &Id) -> Result<Vec<RemoteModel>> {
        let job = self.job(id)?;
        let connector = self.connector()?;
        let secrets = job.secrets?;
        let base = connector.base_url(&job.permit, &secrets)?;
        let way = self.way_for(&base, &job.network)?;
        let provider = connector.connect(job.permit, secrets, way, job.network.streaming)?;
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

    /// Whether an agreed model answers. No workspace data is sent. The test goes in order: the key
    /// is read, the proxy chosen, the proxy asked, and the provider asked a small question. It
    /// stops at the first that fails, and says which proxy was in use and where it came from.
    pub async fn test_model(&self, id: &Id) -> Result<TestResult> {
        let Job {
            permit,
            secrets,
            model,
            storage,
            cancel,
            network,
        } = self.job(id)?;
        let connector = self.connector()?;
        let mut used = ProxyUsed::none();
        let outcome = async {
            let secrets = secrets?;
            let base = connector.base_url(&permit, &secrets)?;
            let way = match self.way_for(&base, &network) {
                Ok(way) => way,
                Err(error) => {
                    if error.code == Code::ProxyScript {
                        used.note = Some(
                            "The computer chooses its proxy with a configuration script, which Dayplait does not run."
                                .to_owned(),
                        );
                    }
                    return Err(error);
                }
            };
            used = ProxyUsed::of(&way.route);
            if let Some(proxy) = &way.route.proxy {
                let patience = lock(&self.timeouts).connect;
                let asked = probe::probe(proxy, &base, way.route.login.as_ref(), patience, &cancel)
                    .await;
                if let Some(error) = diagnose::probed(&asked) {
                    return Err(error);
                }
            }
            let provider = connector.connect(permit, secrets, way, network.streaming)?;
            provider.check(&model, &cancel).await
        }
        .await;
        Ok(TestResult {
            ok: outcome.is_ok(),
            error: outcome.err(),
            proxy: used,
            storage,
        })
    }

    /// The network settings, and the proxy a request to the selected model's service would use.
    pub fn network_view(&self) -> Result<NetworkView> {
        let (config, selected) = {
            let _held = lock(&self.changes);
            let config = self.config()?;
            let selected = config
                .selected
                .as_ref()
                .and_then(|id| find(&config, id).ok())
                .and_then(Model::bound_server);
            (config, selected)
        };
        let sample = selected.unwrap_or_else(|| "https://api.anthropic.com".to_owned());
        let destination = address::parse(&sample)?.url().clone();
        let network = Network::of(&config);
        let app = network.proxy.as_deref().map(address::proxy).transpose()?;
        let chosen = proxy::choose(
            &destination,
            app.as_ref(),
            self.keys.variables(),
            &self.computer(),
        );
        let (proxy, problem) = match chosen {
            Ok(route) => (ProxyUsed::of(&route), None),
            Err(error) => (ProxyUsed::none(), Some(error)),
        };
        Ok(NetworkView {
            network: State::of(&config, &BTreeSet::new(), Session::default()).network,
            proxy,
            problem,
        })
    }

    /// Changes the proxy, its login and streaming. The saved login is deleted when it, or the
    /// proxy's address, is cleared or changed (FR-050).
    pub fn set_network(&self, edit: NetworkEdit) -> Result<State> {
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let before = config.network.clone();
        let mut login_typed = edit
            .login
            .clone()
            .filter(|login| login.user.is_some() || login.password.is_some());

        // a login written into the address is moved out of it
        let mut proxy = before.proxy.clone();
        if let Some(text) = &edit.proxy {
            let text = text.trim();
            proxy = if text.is_empty() {
                None
            } else {
                let (url, written) =
                    proxy::read_proxy(text).ok_or_else(|| Error::new(Code::BadAddress))?;
                if let (Some(written), None) = (written, &login_typed) {
                    login_typed = Some(LoginEntry {
                        user: Some(written.user),
                        password: Some(written.password),
                    });
                }
                Some(address::server_name(&url))
            };
        }
        let proxy_changed = proxy != before.proxy;
        let typed = |entry: &Option<Secret>| {
            entry
                .as_ref()
                .map(|secret| secret.expose().to_owned())
                .filter(|text| !text.trim().is_empty())
        };
        let (user, password) = login_typed.as_ref().map_or((None, None), |login| {
            (typed(&login.user), typed(&login.password))
        });
        let wants_env = edit.login_storage == Some(KeyWay::Env)
            || (edit.login_env_names.is_some() && edit.login_storage.is_none());
        let new_login =
            (user.is_some() || password.is_some()) || (wants_env && edit.login_env_names.is_some());
        if proxy.is_none() && (new_login || edit.login_storage.is_some()) {
            return Err(Error::because(Code::Invalid, "A login needs a proxy."));
        }

        let mut next = before.clone();
        next.proxy = proxy.clone();
        if let Some(streaming) = edit.streaming {
            next.streaming = streaming;
        }

        // what must go: the saved login, once it or the proxy is cleared or changed
        let drop_old =
            before.proxy_login.is_some() && (proxy_changed || edit.remove_login || new_login);
        if drop_old {
            next.proxy_login = None;
        }

        let mut saved_now: Option<Storage> = None;
        if new_login {
            let server = proxy.as_deref().ok_or_else(|| Error::new(Code::Invalid))?;
            let key_id = Id::random();
            if wants_env {
                let given = edit.login_env_names.clone().unwrap_or_default();
                let mut names = std::collections::BTreeMap::new();
                for secret in [USER, PASSWORD] {
                    let name = given
                        .get(secret)
                        .map(|name| name.trim())
                        .unwrap_or_default();
                    VarName::try_from(name.to_owned()).map_err(|_| {
                        Error::because(
                            Code::Invalid,
                            "Name the variable holding the user name and the one holding the password.",
                        )
                    })?;
                    names.insert(secret.to_owned(), name.to_owned());
                }
                next.proxy_login = Some(ProxyLogin {
                    storage: Storage::Env,
                    key_id,
                    env_names: Some(names),
                });
            } else {
                let (Some(user), Some(password)) = (user, password) else {
                    return Err(Error::because(
                        Code::Invalid,
                        "Enter both the user name and the password.",
                    ));
                };
                let choice = if edit.login_storage == Some(KeyWay::Session) {
                    Choice::Session
                } else {
                    Choice::Automatic
                };
                let secret = ProxyLoginSecret {
                    user: Secret::new(user),
                    password: Secret::new(password),
                };
                let storage = self
                    .keys
                    .save_proxy_login(&secret, server, &key_id, choice)?;
                saved_now = Some(storage);
                next.proxy_login = Some(ProxyLogin {
                    storage,
                    key_id,
                    env_names: None,
                });
            }
        }
        config.network = next;
        if let Err(error) = config::save(&self.settings, &config) {
            if let Some(storage) = saved_now {
                let _ = self.keys.remove_proxy_login(storage);
            }
            return Err(error);
        }
        // the old login goes once the settings no longer name it
        if drop_old {
            if let Some(old) = &before.proxy_login {
                let kept_now = config
                    .network
                    .proxy_login
                    .as_ref()
                    .map(|login| login.storage);
                if kept_now != Some(old.storage) || kept_now == Some(Storage::Env) {
                    self.keys.remove_proxy_login(old.storage).map_err(|_| {
                        Error::because(
                            Code::StoreBlocked,
                            "The settings are saved, but the login kept before could not be deleted.",
                        )
                    })?;
                }
            }
        }
        Ok(self.shown(&config))
    }

    /// Adds the company certificates in a file the user chose.
    pub fn add_certificate(&self, file: &Path) -> Result<Vec<CertificateState>> {
        use std::io::Read;
        let mut bytes = Vec::new();
        std::fs::File::open(file)
            .and_then(|opened| opened.take(certs::MAX_FILE + 1).read_to_end(&mut bytes))
            .map_err(|_| Error::because(Code::BadCertificate, "The file could not be read."))?;
        let parsed = certs::read(&bytes)?;
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let folder = self.certificates();
        let mut fresh: Vec<&certs::Parsed> = Vec::new();
        for certificate in &parsed {
            let known = config
                .network
                .certificates
                .iter()
                .any(|kept| kept.fingerprint == certificate.fingerprint);
            if !known
                && !fresh
                    .iter()
                    .any(|one| one.fingerprint == certificate.fingerprint)
            {
                fresh.push(certificate);
            }
        }
        if config.network.certificates.len() + fresh.len() > config::MAX_CERTIFICATES {
            return Err(Error::because(
                Code::BadCertificate,
                "At most 10 company certificates can be added: remove one first.",
            ));
        }
        let written = folder.keep(&fresh.iter().map(|one| (*one).clone()).collect::<Vec<_>>())?;
        for certificate in fresh {
            config.network.certificates.push(config::Certificate {
                file: format!("{}.pem", certificate.fingerprint),
                subject: certificate.subject.clone(),
                fingerprint: certificate.fingerprint.clone(),
            });
        }
        if let Err(error) = config::save(&self.settings, &config) {
            folder.discard(&written);
            return Err(error);
        }
        Ok(self.shown(&config).network.certificates)
    }

    pub fn remove_certificate(&self, fingerprint: &str) -> Result<Vec<CertificateState>> {
        let _held = lock(&self.changes);
        let mut config = self.config()?;
        let at = config
            .network
            .certificates
            .iter()
            .position(|kept| kept.fingerprint == fingerprint)
            .ok_or_else(|| Error::because(Code::Invalid, "There is no such certificate."))?;
        config.network.certificates.remove(at);
        config::save(&self.settings, &config)?;
        self.certificates().discard(&[fingerprint.to_owned()]);
        Ok(self.shown(&config).network.certificates)
    }
}
