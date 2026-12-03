//! The page's commands for the assistant. The work is done by the `dayplait-assistant` crate
//! (specs/002-ai-assistant/contracts/commands.md).

use dayplait_assistant::config::Id;
use dayplait_assistant::consent::Description;
use dayplait_assistant::errors::Error;
use dayplait_assistant::models::Entry;
use dayplait_assistant::providers::RemoteModel;
use dayplait_assistant::secrets::Keys;
use dayplait_assistant::service::{
  Assistant, CertificateState, ModelState, NetworkEdit, NetworkView, State, TestResult,
};
use dayplait_assistant::setup::Info;
use tauri::{AppHandle, Manager};

/// Makes the assistant ready. Nothing is read or contacted until the page asks.
pub fn create(app: &AppHandle) -> Result<Assistant, tauri::Error> {
  // keys that need a file go to the local data folder, which is never the data folder
  let keys = Keys::for_this_computer(&app.config().identifier, &app.path().app_local_data_dir()?);
  Ok(Assistant::new(&app.path().app_config_dir()?, keys))
}

#[tauri::command]
pub async fn assistant_state(assistant: tauri::State<'_, Assistant>) -> Result<State, Error> {
  Ok(assistant.state())
}

#[tauri::command]
pub async fn assistant_set_enabled(assistant: tauri::State<'_, Assistant>, enabled: bool) -> Result<State, Error> {
  assistant.set_enabled(enabled)
}

#[tauri::command]
pub async fn assistant_new_session(assistant: tauri::State<'_, Assistant>) -> Result<State, Error> {
  assistant.new_session()
}

#[tauri::command]
pub async fn model_add(assistant: tauri::State<'_, Assistant>, entry: Entry) -> Result<ModelState, Error> {
  assistant.add_model(entry)
}

#[tauri::command]
pub async fn model_update(assistant: tauri::State<'_, Assistant>, id: Id, entry: Entry) -> Result<ModelState, Error> {
  assistant.update_model(&id, entry)
}

#[tauri::command]
pub async fn model_remove(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<State, Error> {
  assistant.remove_model(&id)
}

#[tauri::command]
pub async fn model_select(assistant: tauri::State<'_, Assistant>, id: Id, carry_over: bool) -> Result<State, Error> {
  assistant.select_model(&id, carry_over)
}

#[tauri::command]
pub async fn consent_describe(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<Description, Error> {
  assistant.describe_consent(&id)
}

#[tauri::command]
pub async fn consent_give(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<ModelState, Error> {
  assistant.give_consent(&id)
}

#[tauri::command]
pub async fn consent_withdraw(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<ModelState, Error> {
  assistant.withdraw_consent(&id)
}

#[tauri::command]
pub async fn model_list_remote(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<Vec<RemoteModel>, Error> {
  assistant.list_remote(&id).await
}

#[tauri::command]
pub async fn model_test(assistant: tauri::State<'_, Assistant>, id: Id) -> Result<TestResult, Error> {
  assistant.test_model(&id).await
}

#[tauri::command]
pub async fn setup_info() -> Info {
  dayplait_assistant::setup::info()
}

#[tauri::command]
pub async fn network_get(assistant: tauri::State<'_, Assistant>) -> Result<NetworkView, Error> {
  assistant.network_view()
}

#[tauri::command]
pub async fn network_set(assistant: tauri::State<'_, Assistant>, edit: NetworkEdit) -> Result<State, Error> {
  assistant.set_network(edit)
}

/// The file is chosen in a window the app opens itself; the page never names a path.
#[tauri::command]
pub async fn certificate_add(
  app: tauri::AppHandle,
  assistant: tauri::State<'_, Assistant>,
) -> Result<Vec<CertificateState>, Error> {
  use tauri_plugin_dialog::DialogExt;
  let unreadable = || Error::because(dayplait_assistant::errors::Code::BadCertificate, "The file could not be opened.");
  match app.dialog().file().set_title("Choose the company certificate").blocking_pick_file() {
    // nothing chosen is nothing to add
    None => Ok(assistant.state().network.certificates),
    Some(file) => {
      let path = file.into_path().map_err(|_| unreadable())?;
      assistant.add_certificate(&path)
    }
  }
}

#[tauri::command]
pub async fn certificate_remove(
  assistant: tauri::State<'_, Assistant>,
  fingerprint: String,
) -> Result<Vec<CertificateState>, Error> {
  assistant.remove_certificate(&fingerprint)
}
