//! Invented settings, stores and folders for tests. Nothing here is real, and no test touches the
//! computer's own key storage or the app's real folders.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use dayplait_assistant::config::{Credential, Id, Model, Provider, Storage};
use dayplait_assistant::secrets::env::Variables;
use dayplait_assistant::secrets::{Secret, SecretBundle, Store, StoreError};

/// A text that must never turn up anywhere it is not meant to be.
pub const MARKER: &str = "marker-KEY-7f3a9c1e5b2d4086";

/// A folder of its own, removed when dropped.
pub struct Folder(PathBuf);

impl Folder {
    pub fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("dayplait-assistant-{}", Id::random().as_str()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    /// Every file below the folder, with its contents.
    pub fn files(&self) -> Vec<(PathBuf, Vec<u8>)> {
        fn walk(folder: &Path, found: &mut Vec<(PathBuf, Vec<u8>)>) {
            for entry in std::fs::read_dir(folder).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    walk(&path, found);
                } else {
                    let bytes = std::fs::read(&path).unwrap();
                    found.push((path, bytes));
                }
            }
        }
        let mut found = Vec::new();
        walk(&self.0, &mut found);
        found
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// How a pretend key store behaves.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Behaviour {
    Works,
    Locked,
    Blocked,
    /// Accepts a key but gives something else back.
    Forgets,
}

/// A key store in memory. Clones share their contents, so a test can look inside after handing one
/// to the code under test.
#[derive(Clone)]
pub struct Pretend {
    behaviour: Arc<Mutex<Behaviour>>,
    held: Arc<Mutex<HashMap<String, Vec<u8>>>>,
}

impl Pretend {
    pub fn new(behaviour: Behaviour) -> Self {
        Self {
            behaviour: Arc::new(Mutex::new(behaviour)),
            held: Arc::default(),
        }
    }

    pub fn set(&self, behaviour: Behaviour) {
        *self.behaviour.lock().unwrap() = behaviour;
    }

    pub fn accounts(&self) -> Vec<String> {
        let mut accounts: Vec<String> = self.held.lock().unwrap().keys().cloned().collect();
        accounts.sort();
        accounts
    }

    fn check(&self) -> Result<Behaviour, StoreError> {
        match *self.behaviour.lock().unwrap() {
            Behaviour::Locked => Err(StoreError::Locked),
            Behaviour::Blocked => Err(StoreError::Blocked),
            other => Ok(other),
        }
    }
}

impl Store for Pretend {
    fn put(&self, account: &str, bytes: &[u8]) -> Result<(), StoreError> {
        let behaviour = self.check()?;
        let kept = if behaviour == Behaviour::Forgets {
            Vec::new()
        } else {
            bytes.to_vec()
        };
        self.held.lock().unwrap().insert(account.to_owned(), kept);
        Ok(())
    }

    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, StoreError> {
        self.check()?;
        Ok(self.held.lock().unwrap().get(account).cloned())
    }

    fn delete(&self, account: &str) -> Result<(), StoreError> {
        self.check()?;
        self.held.lock().unwrap().remove(account);
        Ok(())
    }
}

/// Environment variables chosen by the test, changeable while the code holds them.
#[derive(Clone, Default)]
pub struct Environment(Arc<Mutex<HashMap<String, String>>>);

impl Environment {
    pub fn set(&self, name: &str, value: &str) {
        self.0
            .lock()
            .unwrap()
            .insert(name.to_owned(), value.to_owned());
    }

    pub fn unset(&self, name: &str) {
        self.0.lock().unwrap().remove(name);
    }
}

impl Variables for Environment {
    fn get(&self, name: &str) -> Option<String> {
        self.0.lock().unwrap().get(name).cloned()
    }
}

/// A valid Claude model whose key is in the system store.
pub fn model(name: &str) -> Model {
    Model {
        id: Id::random(),
        name: name.to_owned(),
        provider: Provider::Anthropic,
        model: "claude-example".to_owned(),
        address: None,
        secret_address: false,
        server: None,
        api_version: None,
        credential: Credential::Key,
        header_names: Vec::new(),
        storage: Some(Storage::System),
        env_names: None,
        key_id: Some(Id::random()),
        context_tokens: None,
        consent: None,
    }
}

/// A valid compatible-service model.
pub fn gateway(name: &str) -> Model {
    Model {
        provider: Provider::Compatible,
        address: Some("https://gateway.example.com/v1".to_owned()),
        server: Some("https://gateway.example.com".to_owned()),
        ..model(name)
    }
}

/// The bundle belonging to a model, holding the marker as its key.
pub fn bundle(model: &Model, server: &str) -> SecretBundle {
    SecretBundle {
        credential: Some(Secret::new(MARKER)),
        headers: BTreeMap::new(),
        address: None,
        key_id: model.key_id.clone().unwrap(),
        provider: model.provider,
        server: server.to_owned(),
    }
}
