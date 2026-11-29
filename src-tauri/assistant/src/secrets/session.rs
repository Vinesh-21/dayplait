//! A key held in memory until the app closes, only when the user chooses it.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::{Store, StoreError};

#[derive(Default)]
pub struct Session(Mutex<HashMap<String, Vec<u8>>>);

impl Session {
    fn held(&self) -> MutexGuard<'_, HashMap<String, Vec<u8>>> {
        // a map cannot be left half changed, so one used by a thread that failed is still good
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Store for Session {
    fn put(&self, account: &str, bytes: &[u8]) -> Result<(), StoreError> {
        self.held().insert(account.to_owned(), bytes.to_vec());
        Ok(())
    }

    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, StoreError> {
        Ok(self.held().get(account).cloned())
    }

    fn delete(&self, account: &str) -> Result<(), StoreError> {
        self.held().remove(account);
        Ok(())
    }
}
