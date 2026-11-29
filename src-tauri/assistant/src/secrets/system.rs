//! The computer's secure storage: the Keychain on a Mac, Credential Manager on Windows
//! (research.md R10).

use super::{Store, StoreError};

/// The name keys are filed under, made from the app's own identifier, so that a test build never
/// touches the released app's keys.
pub fn service_name(app_identifier: &str) -> String {
    format!("{app_identifier}.assistant")
}

#[cfg(any(target_os = "macos", windows))]
pub use available::SystemStore;

#[cfg(any(target_os = "macos", windows))]
mod available {
    use std::sync::{Arc, OnceLock};

    use keyring_core::{CredentialStore, Entry, Error};

    use super::{service_name, Store, StoreError};

    pub struct SystemStore {
        service: String,
        store: OnceLock<Arc<CredentialStore>>,
    }

    impl SystemStore {
        /// Nothing is opened until a key is saved or read.
        pub fn new(app_identifier: &str) -> Self {
            Self {
                service: service_name(app_identifier),
                store: OnceLock::new(),
            }
        }

        fn entry(&self, account: &str) -> Result<Entry, StoreError> {
            let store = match self.store.get() {
                Some(store) => store.clone(),
                None => {
                    let opened = open()?;
                    self.store.get_or_init(|| opened).clone()
                }
            };
            Entry::new_in_store(&store, &self.service, account).map_err(failure)
        }
    }

    #[cfg(target_os = "macos")]
    fn open() -> Result<Arc<CredentialStore>, StoreError> {
        let store = apple_native_keyring_store::keychain::Store::new().map_err(failure)?;
        Ok(store)
    }

    #[cfg(windows)]
    fn open() -> Result<Arc<CredentialStore>, StoreError> {
        let store = windows_native_keyring_store::Store::new().map_err(failure)?;
        Ok(store)
    }

    /// Whether the failure is one that ends when the store is unlocked.
    pub(super) fn failure(error: Error) -> StoreError {
        match error {
            #[cfg(target_os = "macos")]
            Error::NoStorageAccess(cause) | Error::PlatformFailure(cause) => cause
                .downcast_ref::<security_framework::base::Error>()
                .map_or(StoreError::Blocked, |e| super::keychain_failure(e.code())),
            // includes a key too long for Windows Credential Manager, which holds 2560 bytes
            _ => StoreError::Blocked,
        }
    }

    impl Store for SystemStore {
        fn put(&self, account: &str, bytes: &[u8]) -> Result<(), StoreError> {
            self.entry(account)?.set_secret(bytes).map_err(failure)
        }

        fn get(&self, account: &str) -> Result<Option<Vec<u8>>, StoreError> {
            match self.entry(account)?.get_secret() {
                Ok(bytes) => Ok(Some(bytes)),
                Err(Error::NoEntry) => Ok(None),
                Err(error) => Err(failure(error)),
            }
        }

        fn delete(&self, account: &str) -> Result<(), StoreError> {
            match self.entry(account)?.delete_credential() {
                Ok(()) | Err(Error::NoEntry) => Ok(()),
                Err(error) => Err(failure(error)),
            }
        }
    }
}

/// What a Keychain status code means. Locked: the keychain cannot be used without the user unlocking
/// it (interaction not allowed or required), or the user closed the system's question about it.
#[cfg(target_os = "macos")]
fn keychain_failure(status: i32) -> StoreError {
    match status {
        -25308 | -25315 | -128 => StoreError::Locked,
        _ => StoreError::Blocked,
    }
}

/// On a system Dayplait is not released for, there is no secure storage.
#[cfg(not(any(target_os = "macos", windows)))]
pub struct SystemStore;

#[cfg(not(any(target_os = "macos", windows)))]
impl SystemStore {
    pub fn new(_app_identifier: &str) -> Self {
        Self
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
impl Store for SystemStore {
    fn put(&self, _: &str, _: &[u8]) -> Result<(), StoreError> {
        Err(StoreError::Blocked)
    }

    fn get(&self, _: &str) -> Result<Option<Vec<u8>>, StoreError> {
        Err(StoreError::Blocked)
    }

    fn delete(&self, _: &str) -> Result<(), StoreError> {
        Err(StoreError::Blocked)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_filed_under_the_apps_own_identifier() {
        assert_eq!(service_name("io.example.app"), "io.example.app.assistant");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_locked_keychain_is_told_apart_from_a_blocked_one() {
        for status in [-25308, -25315, -128] {
            assert_eq!(keychain_failure(status), StoreError::Locked, "{status}");
        }
        // write permission, unavailable, read-only, no or damaged keychain, authorisation failed
        for status in [-61, -25291, -25292, -25294, -25295, -25293, -34018] {
            assert_eq!(keychain_failure(status), StoreError::Blocked, "{status}");
        }
        let error = security_framework::base::Error::from_code(-25308);
        let wrapped = keyring_core::Error::PlatformFailure(Box::new(error));
        assert_eq!(available::failure(wrapped), StoreError::Locked);
    }
}
