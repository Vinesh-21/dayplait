//! The computer's own secure storage. These tests write to it, so they run only when asked for
//! (CI does): `cargo test -p dayplait-assistant --test real_store -- --ignored`. They use a service
//! name of their own and remove what they add.

#![cfg(any(target_os = "macos", windows))]

mod support;

use dayplait_assistant::config::{Id, Storage};
use dayplait_assistant::errors::Code;
use dayplait_assistant::secrets::system::SystemStore;
#[cfg(windows)]
use dayplait_assistant::secrets::Secret;
use dayplait_assistant::secrets::{Choice, Keys, Store};
use support::fixtures::{bundle, model, Folder, MARKER};

const TEST_APP: &str = "io.github.vinesh-21.dayplait.test";
const SERVER: &str = "https://api.anthropic.com";

#[test]
#[ignore = "writes to this computer's secure storage"]
fn the_secure_storage_keeps_gives_back_and_deletes() {
    let store = SystemStore::new(TEST_APP);
    let account = Id::random();
    let account = account.as_str();
    assert_eq!(store.get(account), Ok(None));
    store.put(account, b"first").unwrap();
    assert_eq!(store.get(account), Ok(Some(b"first".to_vec())));
    store.put(account, b"second").unwrap();
    assert_eq!(store.get(account), Ok(Some(b"second".to_vec())));
    store.delete(account).unwrap();
    assert_eq!(store.get(account), Ok(None));
    store.delete(account).unwrap();
}

#[test]
#[ignore = "writes to this computer's secure storage"]
fn a_key_goes_in_and_comes_out_whole() {
    let folder = Folder::new();
    let keys = Keys::for_this_computer(TEST_APP, folder.path());
    let mut model = model("Claude");
    let kept = keys.save(&model.id, &bundle(&model, SERVER), Choice::Automatic);
    assert_eq!(kept.unwrap(), Storage::System);
    model.storage = Some(Storage::System);
    let loaded = keys.load(&model, SERVER).unwrap();
    assert_eq!(loaded.credential.unwrap().expose(), MARKER);
    keys.remove(&model.id, Storage::System).unwrap();
    let gone = keys.load(&model, SERVER).map(|_| ()).unwrap_err();
    assert_eq!(gone.code, Code::NoKey);
    assert!(folder.files().is_empty());
}

/// Windows Credential Manager holds 2560 bytes; a longer key goes to per-user encryption.
#[cfg(windows)]
#[test]
#[ignore = "writes to this computer's secure storage"]
fn a_key_too_long_for_credential_manager_is_encrypted_for_the_user() {
    let folder = Folder::new();
    let keys = Keys::for_this_computer(TEST_APP, folder.path());
    let mut model = model("Claude");
    let long = "k".repeat(4000);
    let mut secrets = bundle(&model, SERVER);
    secrets.credential = Some(Secret::new(long.clone()));
    let kept = keys.save(&model.id, &secrets, Choice::Automatic);
    assert_eq!(kept.unwrap(), Storage::UserEncrypted);
    model.storage = Some(Storage::UserEncrypted);
    let loaded = keys.load(&model, SERVER).unwrap();
    assert_eq!(loaded.credential.unwrap().expose(), long);
    let files = folder.files();
    assert_eq!(files.len(), 1);
    assert!(!files[0]
        .1
        .windows(32)
        .any(|part| part == long[..32].as_bytes()));
    keys.remove(&model.id, Storage::UserEncrypted).unwrap();
    assert!(folder.files().is_empty());
}
