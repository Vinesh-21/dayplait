//! Where keys are kept, in the order of preference of FR-007: the computer's secure storage; on
//! Windows, per-user encryption where that fails; or, when the user chooses, an environment variable
//! or memory. A key is never written to a readable file, and is used only for what it was entered
//! for.

pub mod env;
pub mod session;
pub mod system;
#[cfg(windows)]
pub mod windows_user;

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::config::{Id, Model, Provider, ProxyLogin, Storage};
use crate::errors::{Code, Error, Result};
use crate::net::address;
use env::{VarName, Variables};
use session::Session;

const MAX_CREDENTIAL: usize = 4000;
/// The account of the proxy login, which no model identifier can equal.
pub const PROXY_ACCOUNT: &str = "proxy";
/// What a proxy login's bundle is filed under; only the server it is for matters.
const PROXY_PROVIDER: Provider = Provider::Compatible;
/// Names of the two parts of a proxy login.
pub const USER: &str = "user";
pub const PASSWORD: &str = "password";

/// The user name and password of the app's proxy. It cannot be printed.
#[derive(Clone)]
pub struct ProxyLoginSecret {
    pub user: Secret,
    pub password: Secret,
}

/// Names of a model's secrets, as used for environment variables.
pub const CREDENTIAL: &str = "credential";
pub const ADDRESS: &str = "address";
pub const HEADER_PREFIX: &str = "header:";

/// A key, token, header value or address that holds one. It has no way to be printed or written out
/// other than [`Secret::expose`].
#[derive(Clone)]
pub struct Secret(String);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    /// The value itself, for the moment it is used.
    pub fn expose(&self) -> &str {
        &self.0
    }
}

/// A key can arrive from the page; nothing sends one back.
impl<'de> Deserialize<'de> for Secret {
    fn deserialize<D: serde::Deserializer<'de>>(from: D) -> std::result::Result<Self, D::Error> {
        String::deserialize(from).map(Self)
    }
}

/// A model's secrets, and what they may be used for (data-model.md "SecretBundle"). It cannot be
/// printed.
#[derive(Clone)]
pub struct SecretBundle {
    pub credential: Option<Secret>,
    /// Values of the extra headers, by name.
    pub headers: BTreeMap<String, Secret>,
    /// Only for an address that holds a key.
    pub address: Option<Secret>,
    pub key_id: Id,
    pub provider: Provider,
    /// The server the secrets may be sent to.
    pub server: String,
}

/// A bundle as it is put into a store. Never leaves this module.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Stored {
    credential: Option<String>,
    headers: BTreeMap<String, String>,
    address: Option<String>,
    key_id: Id,
    provider: Provider,
    server: String,
}

impl SecretBundle {
    fn check_limits(&self) -> Result<()> {
        if let Some(credential) = &self.credential {
            let value = credential.expose();
            if value.is_empty()
                || value.chars().count() > MAX_CREDENTIAL
                || value.chars().any(char::is_control)
            {
                return Err(Error::because(
                    Code::Invalid,
                    "A key is 1 to 4000 characters on one line.",
                ));
            }
        }
        for value in self.headers.values() {
            address::header_value(value.expose())?;
        }
        if let Some(secret_address) = &self.address {
            address::parse(secret_address.expose())?;
        }
        Ok(())
    }

    fn encode(&self) -> Result<Vec<u8>> {
        let reveal = |secret: &Secret| secret.expose().to_owned();
        serde_json::to_vec(&Stored {
            credential: self.credential.as_ref().map(reveal),
            headers: self
                .headers
                .iter()
                .map(|(name, value)| (name.clone(), reveal(value)))
                .collect(),
            address: self.address.as_ref().map(reveal),
            key_id: self.key_id.clone(),
            provider: self.provider,
            server: self.server.clone(),
        })
        .map_err(|_| Error::new(Code::Invalid))
    }

    fn decode(bytes: &[u8]) -> Result<Self> {
        let stored: Stored = serde_json::from_slice(bytes).map_err(|_| Error::new(Code::NoKey))?;
        Ok(Self {
            credential: stored.credential.map(Secret),
            headers: stored
                .headers
                .into_iter()
                .map(|(name, value)| (name, Secret(value)))
                .collect(),
            address: stored.address.map(Secret),
            key_id: stored.key_id,
            provider: stored.provider,
            server: stored.server,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StoreError {
    /// Usable once the user unlocks it.
    Locked,
    /// Not usable.
    Blocked,
}

impl From<StoreError> for Error {
    fn from(error: StoreError) -> Self {
        Error::new(match error {
            StoreError::Locked => Code::StoreLocked,
            StoreError::Blocked => Code::StoreBlocked,
        })
    }
}

/// Somewhere a key can be put. Tests supply their own.
pub trait Store: Send + Sync {
    fn put(&self, account: &str, bytes: &[u8]) -> std::result::Result<(), StoreError>;
    fn get(&self, account: &str) -> std::result::Result<Option<Vec<u8>>, StoreError>;
    /// Succeeds also when there was nothing.
    fn delete(&self, account: &str) -> std::result::Result<(), StoreError>;
}

/// Whether a name may be used for a store account or file: a model's identifier or the proxy's.
pub fn safe_account(account: &str) -> bool {
    account == PROXY_ACCOUNT || Id::try_from(account.to_owned()).is_ok()
}

/// How the user wants a key kept.
pub enum Choice {
    /// The secure storage, or on Windows per-user encryption where that fails.
    Automatic,
    /// Read from these variables when needed; keyed by the secret's name.
    Env(BTreeMap<String, VarName>),
    /// Until the app closes.
    Session,
}

pub struct Keys {
    system: Box<dyn Store>,
    /// Windows only.
    user_encrypted: Option<Box<dyn Store>>,
    session: Session,
    environment: Box<dyn Variables>,
}

/// Puts the bytes and reads them back: a store is used only if it really keeps them.
fn keep(store: &dyn Store, account: &str, bytes: &[u8]) -> std::result::Result<(), StoreError> {
    store.put(account, bytes)?;
    match store.get(account) {
        Ok(Some(read)) if read == bytes => Ok(()),
        outcome => {
            // leave nothing half kept
            let _ = store.delete(account);
            Err(outcome.err().unwrap_or(StoreError::Blocked))
        }
    }
}

impl Keys {
    pub fn new(
        system: Box<dyn Store>,
        user_encrypted: Option<Box<dyn Store>>,
        environment: Box<dyn Variables>,
    ) -> Self {
        Self {
            system,
            user_encrypted,
            session: Session::default(),
            environment,
        }
    }

    /// The stores of the computer Dayplait runs on. `local_data` is the app's local data folder,
    /// which is never the data folder.
    pub fn for_this_computer(app_identifier: &str, local_data: &Path) -> Self {
        #[cfg(windows)]
        let user_encrypted: Option<Box<dyn Store>> = Some(Box::new(
            windows_user::UserEncrypted::new(local_data.join("secrets")),
        ));
        #[cfg(not(windows))]
        let user_encrypted: Option<Box<dyn Store>> = {
            let _ = local_data;
            None
        };
        Self::new(
            Box::new(system::SystemStore::new(app_identifier)),
            user_encrypted,
            Box::new(env::Process),
        )
    }

    /// Keeps a model's secrets and says where. For the environment only the choice is checked: the
    /// settings keep the names. The caller removes what was kept elsewhere before.
    pub fn save(&self, id: &Id, bundle: &SecretBundle, choice: Choice) -> Result<Storage> {
        self.save_account(id.as_str(), bundle, choice)
    }

    fn save_account(
        &self,
        account: &str,
        bundle: &SecretBundle,
        choice: Choice,
    ) -> Result<Storage> {
        bundle.check_limits()?;
        match choice {
            Choice::Env(_) => Ok(Storage::Env),
            Choice::Session => {
                self.session.put(account, &bundle.encode()?)?;
                Ok(Storage::Session)
            }
            Choice::Automatic => {
                let bytes = bundle.encode()?;
                match keep(self.system.as_ref(), account, &bytes) {
                    Ok(()) => Ok(Storage::System),
                    // a locked store is waited for: the key goes nowhere else
                    Err(StoreError::Locked) => Err(StoreError::Locked.into()),
                    Err(StoreError::Blocked) => match &self.user_encrypted {
                        Some(store) => {
                            keep(store.as_ref(), account, &bytes)?;
                            Ok(Storage::UserEncrypted)
                        }
                        None => Err(StoreError::Blocked.into()),
                    },
                }
            }
        }
    }

    fn store(&self, storage: Storage) -> Result<&dyn Store> {
        match storage {
            Storage::System => Ok(self.system.as_ref()),
            Storage::UserEncrypted => self
                .user_encrypted
                .as_deref()
                .ok_or_else(|| StoreError::Blocked.into()),
            Storage::Session => Ok(&self.session),
            Storage::Env => Err(Error::new(Code::NoKey)),
        }
    }

    fn variable(&self, name: &str) -> Result<Secret> {
        let name = VarName::try_from(name.to_owned()).map_err(|_| Error::new(Code::NoKey))?;
        match self.environment.get(name.as_str()) {
            // spaces around a value are not part of a key
            Some(value) if !value.trim().is_empty() => Ok(Secret(value.trim().to_owned())),
            _ => Err(Error::env_unset(&name)),
        }
    }

    fn read_environment(&self, model: &Model, key_id: Id, server: &str) -> Result<SecretBundle> {
        // for variables the binding is kept in the settings
        if model.bound_server().as_deref() != Some(server) {
            return Err(Error::new(Code::NoKey));
        }
        let mut bundle = SecretBundle {
            credential: None,
            headers: BTreeMap::new(),
            address: None,
            key_id,
            provider: model.provider,
            server: server.to_owned(),
        };
        for (secret, name) in model.env_names.iter().flatten() {
            let value = self.variable(name)?;
            if secret == CREDENTIAL {
                bundle.credential = Some(value);
            } else if secret == ADDRESS {
                bundle.address = Some(value);
            } else if let Some(header) = secret.strip_prefix(HEADER_PREFIX) {
                bundle.headers.insert(header.to_owned(), value);
            }
        }
        bundle.check_limits().map_err(|_| {
            Error::because(Code::NoKey, "A variable holds a value that cannot be used.")
        })?;
        Ok(bundle)
    }

    /// A model's secrets, for a request to `server`. Refused unless they were kept for this model's
    /// current key, its provider and that server.
    pub fn load(&self, model: &Model, server: &str) -> Result<SecretBundle> {
        let no_key = || Error::new(Code::NoKey);
        let (Some(storage), Some(key_id)) = (model.storage, model.key_id.clone()) else {
            return Err(no_key());
        };
        if storage == Storage::Env {
            return self.read_environment(model, key_id, server);
        }
        let bytes = self
            .store(storage)?
            .get(model.id.as_str())?
            .ok_or_else(no_key)?;
        let bundle = SecretBundle::decode(&bytes)?;
        if bundle.key_id != key_id || bundle.provider != model.provider || bundle.server != server {
            return Err(no_key());
        }
        bundle.check_limits().map_err(|_| no_key())?;
        Ok(bundle)
    }

    /// Deletes a model's secrets from where they were kept. A failure is reported, so that a key is
    /// never left behind without a word.
    pub fn remove(&self, id: &Id, storage: Storage) -> Result<()> {
        self.session.delete(id.as_str())?;
        self.forget(id, storage)
    }

    /// Deletes what one way of keeping holds for a model, leaving the others: used when its key
    /// has been put somewhere else.
    pub fn forget(&self, id: &Id, storage: Storage) -> Result<()> {
        self.forget_account(id.as_str(), storage)
    }

    fn forget_account(&self, account: &str, storage: Storage) -> Result<()> {
        if storage != Storage::Env {
            self.store(storage)?.delete(account)?;
        }
        Ok(())
    }

    /// The variables Dayplait was started with, or those a test made up.
    pub fn variables(&self) -> &dyn Variables {
        self.environment.as_ref()
    }

    /// Keeps the login of the app's proxy, tied to that proxy's server. It is kept as a key is: the
    /// caller removes what was kept elsewhere before.
    pub fn save_proxy_login(
        &self,
        login: &ProxyLoginSecret,
        server: &str,
        key_id: &Id,
        choice: Choice,
    ) -> Result<Storage> {
        let mut bundle = SecretBundle {
            credential: Some(login.user.clone()),
            headers: BTreeMap::new(),
            address: None,
            key_id: key_id.clone(),
            provider: PROXY_PROVIDER,
            server: server.to_owned(),
        };
        bundle
            .headers
            .insert(PASSWORD.to_owned(), login.password.clone());
        self.save_account(PROXY_ACCOUNT, &bundle, choice)
    }

    /// The login of the app's proxy, if it was kept for this server.
    pub fn load_proxy_login(&self, kept: &ProxyLogin, server: &str) -> Result<ProxyLoginSecret> {
        if kept.storage == Storage::Env {
            let names = kept
                .env_names
                .as_ref()
                .ok_or_else(|| Error::new(Code::NoKey))?;
            let read = |secret: &str| {
                names
                    .get(secret)
                    .ok_or_else(|| Error::new(Code::NoKey))
                    .and_then(|name| self.variable(name))
            };
            return Ok(ProxyLoginSecret {
                user: read(USER)?,
                password: read(PASSWORD)?,
            });
        }
        let bytes = self
            .store(kept.storage)?
            .get(PROXY_ACCOUNT)?
            .ok_or_else(|| Error::new(Code::NoKey))?;
        let bundle = SecretBundle::decode(&bytes)?;
        let (user, password) = (bundle.credential.clone(), bundle.headers.get(PASSWORD));
        match (user, password) {
            (Some(user), Some(password))
                if bundle.key_id == kept.key_id && bundle.server == server =>
            {
                Ok(ProxyLoginSecret {
                    user,
                    password: password.clone(),
                })
            }
            _ => Err(Error::new(Code::NoKey)),
        }
    }

    /// Deletes the proxy login from where it was kept.
    pub fn remove_proxy_login(&self, storage: Storage) -> Result<()> {
        self.session.delete(PROXY_ACCOUNT)?;
        self.forget_account(PROXY_ACCOUNT, storage)
    }
}
