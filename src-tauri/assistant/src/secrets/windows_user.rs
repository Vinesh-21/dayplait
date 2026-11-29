//! Windows' per-user encryption, for keys that Credential Manager will not keep: one file per model
//! in the app's local data folder, never the data folder, readable only by the same Windows user
//! (research.md R10).

use std::io::{ErrorKind, Write};
use std::path::PathBuf;
use std::ptr;

use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

use super::{safe_account, Store, StoreError};

pub struct UserEncrypted {
    folder: PathBuf,
}

impl UserEncrypted {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder }
    }

    /// The file for an account. Only names the app itself makes are accepted.
    fn file(&self, account: &str) -> Result<PathBuf, StoreError> {
        if !safe_account(account) {
            return Err(StoreError::Blocked);
        }
        Ok(self.folder.join(format!("{account}.bin")))
    }
}

type Transform = unsafe fn(*const CRYPT_INTEGER_BLOB, *mut CRYPT_INTEGER_BLOB) -> i32;

unsafe fn protect(input: *const CRYPT_INTEGER_BLOB, output: *mut CRYPT_INTEGER_BLOB) -> i32 {
    // SAFETY: the pointers are those given by `apply`; the rest are allowed to be absent.
    unsafe {
        CryptProtectData(
            input,
            ptr::null(),
            ptr::null(),
            ptr::null(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            output,
        )
    }
}

unsafe fn unprotect(input: *const CRYPT_INTEGER_BLOB, output: *mut CRYPT_INTEGER_BLOB) -> i32 {
    // SAFETY: as in `protect`.
    unsafe {
        CryptUnprotectData(
            input,
            ptr::null_mut(),
            ptr::null(),
            ptr::null(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            output,
        )
    }
}

fn apply(bytes: &[u8], transform: Transform) -> Result<Vec<u8>, StoreError> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|_| StoreError::Blocked)?,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    // SAFETY: `input` describes `bytes`, which is only read; on success the system fills `output`
    // with memory that is copied once and then freed with the function it names.
    unsafe {
        if transform(&input, &mut output) == 0 || output.pbData.is_null() {
            return Err(StoreError::Blocked);
        }
        let copy = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData.cast());
        Ok(copy)
    }
}

impl Store for UserEncrypted {
    fn put(&self, account: &str, bytes: &[u8]) -> Result<(), StoreError> {
        let file = self.file(account)?;
        let sealed = apply(bytes, protect)?;
        let blocked = |_| StoreError::Blocked;
        std::fs::create_dir_all(&self.folder).map_err(blocked)?;
        let temporary = file.with_extension("tmp");
        let mut handle = std::fs::File::create(&temporary).map_err(blocked)?;
        handle
            .write_all(&sealed)
            .and_then(|()| handle.sync_all())
            .map_err(blocked)?;
        drop(handle);
        std::fs::rename(&temporary, &file).map_err(blocked)
    }

    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, StoreError> {
        match std::fs::read(self.file(account)?) {
            Ok(sealed) => apply(&sealed, unprotect).map(Some),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(_) => Err(StoreError::Blocked),
        }
    }

    fn delete(&self, account: &str) -> Result<(), StoreError> {
        match std::fs::remove_file(self.file(account)?) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(_) => Err(StoreError::Blocked),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Id;

    #[test]
    fn a_key_is_encrypted_on_disk_and_read_back() {
        let folder = std::env::temp_dir().join(format!("dayplait-dpapi-{}", Id::random().as_str()));
        let store = UserEncrypted::new(folder.clone());
        let account = Id::random();
        let secret = b"marker-KEY-windows-user";
        assert_eq!(store.get(account.as_str()), Ok(None));
        store.put(account.as_str(), secret).unwrap();
        let on_disk = std::fs::read(folder.join(format!("{}.bin", account.as_str()))).unwrap();
        assert!(!on_disk.windows(secret.len()).any(|part| part == secret));
        assert_eq!(store.get(account.as_str()), Ok(Some(secret.to_vec())));
        // longer than Credential Manager accepts
        let long = vec![b'k'; 20_000];
        store.put(account.as_str(), &long).unwrap();
        assert_eq!(store.get(account.as_str()), Ok(Some(long)));
        store.delete(account.as_str()).unwrap();
        store.delete(account.as_str()).unwrap();
        assert_eq!(store.get(account.as_str()), Ok(None));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_damaged_file_is_refused() {
        let folder = std::env::temp_dir().join(format!("dayplait-dpapi-{}", Id::random().as_str()));
        std::fs::create_dir_all(&folder).unwrap();
        let account = Id::random();
        std::fs::write(
            folder.join(format!("{}.bin", account.as_str())),
            b"not sealed",
        )
        .unwrap();
        let store = UserEncrypted::new(folder.clone());
        assert_eq!(store.get(account.as_str()), Err(StoreError::Blocked));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_hostile_name_reaches_no_file() {
        let store = UserEncrypted::new(std::env::temp_dir().join("dayplait-dpapi-never"));
        for account in [
            "..",
            "../outside1",
            "a\\..\\b",
            "C:\\Windows",
            "",
            "name.bin",
        ] {
            assert_eq!(
                store.put(account, b"x"),
                Err(StoreError::Blocked),
                "{account}"
            );
            assert_eq!(store.get(account), Err(StoreError::Blocked), "{account}");
            assert_eq!(store.delete(account), Err(StoreError::Blocked), "{account}");
        }
        assert!(!std::env::temp_dir().join("dayplait-dpapi-never").exists());
    }
}
