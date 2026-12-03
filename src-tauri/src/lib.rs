mod assistant;

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const DATA_FILE: &str = "dayplait-data.json";
const CONFIG_FILE: &str = "settings.json";
/// What the data file and the application were called under the previous name.
const OLD_DATA_FILE: &str = "workday-data.json";
const OLD_APP_ID: &str = "com.workday.workspace";
const BACKUP_DIR: &str = "Backups";
const IMAGE_DIR: &str = "Images";
/// How many automatic daily backups are kept.
const KEEP_DAILY: usize = 14;
/// Longest file name written, in bytes (file systems allow 255).
const MAX_NAME: usize = 200;

#[derive(Serialize, Deserialize, Default)]
struct Config {
  storage_dir: Option<String>,
  #[serde(default)]
  configured: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageInfo {
  dir: String,
  default_dir: String,
  is_default: bool,
  file: String,
  has_data: bool,
  configured: bool,
  available: bool,
  error: Option<String>,
}

fn default_dir(app: &AppHandle) -> Result<PathBuf, String> {
  app.path().app_data_dir().map_err(|e| e.to_string())
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
  Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join(CONFIG_FILE))
}

/// A missing settings file means a first run. One that cannot be read is an error,
/// so a damaged setting never silently moves the data somewhere else.
fn read_config(app: &AppHandle) -> Result<Config, String> {
  let p = config_path(app)?;
  if !p.exists() {
    let old = |dir: PathBuf| dir.parent().map(|parent| parent.join(OLD_APP_ID)).ok_or("No parent folder".to_string());
    let old_config = old(app.path().app_config_dir().map_err(|e| e.to_string())?)?;
    import_previous_app(&old_config, &old(default_dir(app)?)?, &p, &default_dir(app)?)?;
  }
  match fs::read_to_string(&p) {
    Ok(s) => serde_json::from_str(&s).map_err(|e| format!("The settings file {} is damaged: {e}", p.display())),
    Err(e) if e.kind() == ErrorKind::NotFound => Ok(Config::default()),
    Err(e) => Err(format!("Cannot read the settings file {}: {e}", p.display())),
  }
}

fn write_config(app: &AppHandle, cfg: &Config) -> Result<(), String> {
  atomic_write(&config_path(app)?, serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?.as_bytes())
}

/// The chosen folder, or the default one if none was chosen. A chosen folder that
/// has gone missing is an error: using another folder would split the user's data.
fn resolve_dir(chosen: Option<&str>, default: PathBuf) -> Result<PathBuf, String> {
  match chosen.map(str::trim).filter(|d| !d.is_empty()) {
    Some(d) if Path::new(d).is_dir() => Ok(PathBuf::from(d)),
    Some(d) => Err(format!("Your data folder is not available: {d}")),
    None => Ok(default),
  }
}

fn active_dir(app: &AppHandle) -> Result<PathBuf, String> {
  resolve_dir(read_config(app)?.storage_dir.as_deref(), default_dir(app)?)
}

fn info(app: &AppHandle) -> Result<StorageInfo, String> {
  let def = default_dir(app)?;
  let cfg = read_config(app);
  let (chosen, configured) = match &cfg {
    Ok(c) => (c.storage_dir.clone(), c.configured || c.storage_dir.is_some()),
    Err(_) => (None, true),
  };
  let active = cfg.and_then(|c| resolve_dir(c.storage_dir.as_deref(), def.clone()));
  let error = active.as_ref().err().cloned();
  let dir = active.unwrap_or_else(|_| chosen.map(PathBuf::from).unwrap_or_else(|| def.clone()));
  let file = dir.join(DATA_FILE);
  Ok(StorageInfo {
    configured,
    available: error.is_none(),
    error,
    is_default: dir == def,
    default_dir: def.to_string_lossy().into(),
    dir: dir.to_string_lossy().into(),
    has_data: file.is_file(),
    file: file.to_string_lossy().into(),
  })
}

/// Write via a temp file and rename so a crash never leaves a half-written file.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
  let name = path.file_name().ok_or("Missing file name")?.to_string_lossy();
  if let Some(parent) = path.parent() {
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
  }
  let tmp = path.with_file_name(format!("{name}.tmp"));
  let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
  f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?;
  drop(f);
  fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Turn any text into a file name that is safe on macOS and Windows.
fn safe_name(s: &str) -> String {
  let cleaned: String = s
    .chars()
    .map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() { '-' } else { c })
    .collect();
  let cleaned = cleaned.trim_matches(|c: char| c == '.' || c.is_whitespace());
  if cleaned.is_empty() {
    return String::new();
  }
  // shorten long names but keep the extension
  let (stem, ext) = match cleaned.rfind('.') {
    Some(i) if cleaned.len() - i <= 20 => cleaned.split_at(i),
    _ => (cleaned, ""),
  };
  let mut end = stem.len().min(MAX_NAME - ext.len());
  while !stem.is_char_boundary(end) {
    end -= 1;
  }
  let stem = stem[..end].trim_end_matches(|c: char| c == '.' || c.is_whitespace());
  // names Windows reserves for devices
  let base = stem.split('.').next().unwrap_or("").to_ascii_uppercase();
  let numbered = base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && base.ends_with(|c: char| c.is_ascii_digit());
  let reserved = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered;
  format!("{}{stem}{ext}", if reserved { "_" } else { "" })
}

/// `name` inside `dir`, with " (2)", " (3)"… added if it already exists.
fn unused_path(dir: &Path, name: &str) -> PathBuf {
  let first = dir.join(name);
  if !first.exists() {
    return first;
  }
  let (stem, ext) = match name.rfind('.') {
    Some(i) => name.split_at(i),
    None => (name, ""),
  };
  (2..).map(|n| dir.join(format!("{stem} ({n}){ext}"))).find(|p| !p.exists()).unwrap_or(first)
}

/// First start after the app was renamed: bring over the previous app's settings and,
/// if it used its default folder, its data. The old files are left in place.
fn import_previous_app(old_config: &Path, old_data: &Path, config: &Path, data: &Path) -> Result<(), String> {
  if config.exists() {
    return Ok(());
  }
  let text = match fs::read_to_string(old_config.join(CONFIG_FILE)) {
    Ok(t) => Some(t),
    Err(e) if e.kind() == ErrorKind::NotFound => None,
    Err(e) => return Err(format!("Cannot read the previous app's settings: {e}")),
  };
  if text.is_none() && !old_data.join(OLD_DATA_FILE).is_file() {
    return Ok(());
  }
  let uses_default = match &text {
    Some(t) => serde_json::from_str::<Config>(t)
      .map_err(|e| format!("The previous app's settings file is damaged: {e}"))?
      .storage_dir
      .is_none(),
    None => true,
  };
  if uses_default {
    for item in [OLD_DATA_FILE, BACKUP_DIR, "Libraries", "Exports", "Notes"] {
      copy_missing(&old_data.join(item), &data.join(item)).map_err(|e| format!("Could not copy your data from the previous app: {e}"))?;
    }
  }
  // written last: until then the next start tries again
  let text = text.unwrap_or_else(|| r#"{"storage_dir":null,"configured":true}"#.to_string());
  atomic_write(config, text.as_bytes())
}

/// Copy a file or folder, keeping anything already at the destination.
fn copy_missing(from: &Path, to: &Path) -> std::io::Result<()> {
  if from.is_dir() {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
      let entry = entry?;
      copy_missing(&entry.path(), &to.join(entry.file_name()))?;
    }
  } else if from.is_file() && !to.exists() {
    if let Some(parent) = to.parent() {
      fs::create_dir_all(parent)?;
    }
    fs::copy(from, to)?;
  }
  Ok(())
}

/// Give a data file saved under the previous name its new name, keeping a copy in Backups.
/// It is renamed, so that removing the new file later cannot bring old data back.
fn adopt_old_file(dir: &Path) -> Result<(), String> {
  let new = dir.join(DATA_FILE);
  if new.exists() || dir.join(format!(".{DATA_FILE}.icloud")).exists() {
    return Ok(());
  }
  let old = dir.join(OLD_DATA_FILE);
  if old.is_file() {
    let bytes = fs::read(&old).map_err(|e| format!("Cannot read {}: {e}", old.display()))?;
    atomic_write(&backup_path(dir, "before-rename")?, &bytes)?;
    fs::rename(&old, &new).map_err(|e| format!("Could not rename your data file: {e}"))?;
  } else if dir.join(format!(".{OLD_DATA_FILE}.icloud")).exists() {
    return Err("Your data file is still in iCloud. Open the folder in Finder to download it, then try again.".into());
  }
  Ok(())
}

/// The data file's text. None only when there really is no data file yet.
fn read_data_in(dir: &Path) -> Result<Option<String>, String> {
  adopt_old_file(dir)?;
  let p = dir.join(DATA_FILE);
  match fs::metadata(&p) {
    Ok(m) if m.is_file() => fs::read_to_string(&p).map(Some).map_err(|e| format!("Cannot read {}: {e}", p.display())),
    Ok(_) => Err(format!("{} is not a file", p.display())),
    Err(e) if e.kind() == ErrorKind::NotFound => {
      // iCloud Drive replaces a file it has not downloaded with a placeholder
      if dir.join(format!(".{DATA_FILE}.icloud")).exists() {
        Err("Your data file is still in iCloud. Open the folder in Finder to download it, then try again.".into())
      } else {
        Ok(None)
      }
    }
    Err(e) => Err(format!("Cannot read {}: {e}", p.display())),
  }
}

/// The only fields the backend reads. The rest is checked to be JSON but not decoded,
/// so text that is valid in the app (such as half of an emoji) is never rejected here.
#[derive(Deserialize)]
struct Stamp {
  rev: Option<serde_json::Value>,
  #[serde(rename = "savedAt")]
  saved_at: Option<serde_json::Value>,
}

/// Which version of the data a file holds.
fn identity(json: &str) -> Result<String, String> {
  if !json.trim_start().starts_with('{') {
    return Err("not a JSON object".into());
  }
  let v: Stamp = serde_json::from_str(json).map_err(|e| e.to_string())?;
  Ok(match (v.rev.as_ref().and_then(|r| r.as_str()), v.saved_at.as_ref().and_then(|s| s.as_u64())) {
    (Some(rev), _) => rev.to_string(),
    (None, Some(at)) => at.to_string(),
    _ => String::new(),
  })
}

#[derive(Serialize)]
struct WriteResult {
  written: bool,
  /// The file's text when it was not written because someone else changed it.
  current: Option<String>,
}

/// Replace the data file, but only if it still holds a version listed in `accept`.
/// The first replacement of each day keeps the previous file as a backup.
fn write_data_in(dir: &Path, json: &str, accept: &[String], day: &str) -> Result<WriteResult, String> {
  identity(json).map_err(|e| format!("Refusing to save invalid data: {e}"))?;
  if let Some(old) = read_data_in(dir)? {
    let found = identity(&old).map_err(|e| format!("The data file is damaged, so it was left unchanged: {e}"))?;
    if !accept.contains(&found) {
      return Ok(WriteResult { written: false, current: Some(old) });
    }
    daily_backup(dir, &old, day)?;
  }
  atomic_write(&dir.join(DATA_FILE), json.as_bytes())?;
  Ok(WriteResult { written: true, current: None })
}

fn daily_backup(dir: &Path, text: &str, day: &str) -> Result<(), String> {
  if day.is_empty() || !day.chars().all(|c| c.is_ascii_digit() || c == '-') {
    return Ok(());
  }
  let backups = dir.join(BACKUP_DIR);
  let today = backups.join(format!("daily-{day}.json"));
  if today.exists() {
    return Ok(());
  }
  atomic_write(&today, text.as_bytes()).map_err(|e| format!("Could not write a backup: {e}"))?;
  let mut daily: Vec<PathBuf> = fs::read_dir(&backups)
    .map_err(|e| e.to_string())?
    .filter_map(|e| e.ok().map(|e| e.path()))
    .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("daily-") && n.ends_with(".json")))
    .collect();
  daily.sort();
  for old in daily.iter().rev().skip(KEEP_DAILY) {
    let _ = fs::remove_file(old);
  }
  Ok(())
}

#[derive(Serialize)]
struct Backup {
  name: String,
  /// Seconds since 1970.
  modified: u64,
  size: u64,
}

/// Newest first.
fn list_backups_in(dir: &Path) -> Result<Vec<Backup>, String> {
  let backups = dir.join(BACKUP_DIR);
  let mut out = Vec::new();
  if !backups.is_dir() {
    return Ok(out);
  }
  for entry in fs::read_dir(&backups).map_err(|e| e.to_string())? {
    let entry = entry.map_err(|e| e.to_string())?;
    let name = entry.file_name().to_string_lossy().into_owned();
    let Ok(meta) = entry.metadata() else { continue };
    if !meta.is_file() || !name.ends_with(".json") {
      continue;
    }
    let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    out.push(Backup { name, modified, size: meta.len() });
  }
  out.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| b.name.cmp(&a.name)));
  Ok(out)
}

fn backup_path(dir: &Path, label: &str) -> Result<PathBuf, String> {
  let name = safe_name(&format!("{label}.json"));
  if name.is_empty() {
    return Err("Empty backup name".into());
  }
  let backups = dir.join(BACKUP_DIR);
  fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
  Ok(unused_path(&backups, &name))
}

/// Pictures are named by their content: 32 to 64 lowercase hex digits and a known extension.
/// Nothing else is accepted, so a name can never point outside the folder.
fn image_path(dir: &Path, name: &str) -> Result<PathBuf, String> {
  let valid = name.split_once('.').is_some_and(|(stem, ext)| {
    (32..=64).contains(&stem.len())
      && stem.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
      && matches!(ext, "png" | "jpg" | "gif" | "webp" | "svg" | "bmp")
  });
  if valid { Ok(dir.join(IMAGE_DIR).join(name)) } else { Err("Not a picture name".into()) }
}

/// The same name means the same picture, so an existing file is left as it is.
fn save_image_in(dir: &Path, name: &str, bytes: &[u8]) -> Result<(), String> {
  let p = image_path(dir, name)?;
  if p.is_file() { Ok(()) } else { atomic_write(&p, bytes) }
}

fn read_image_in(dir: &Path, name: &str) -> Result<Vec<u8>, String> {
  fs::read(image_path(dir, name)?).map_err(|e| format!("Cannot read the picture: {e}"))
}

#[tauri::command]
fn save_image(app: AppHandle, name: String, data: String) -> Result<(), String> {
  save_image_in(&active_dir(&app)?, &name, &b64_decode(&data)?)
}

#[tauri::command]
fn read_image(app: AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
  read_image_in(&active_dir(&app)?, &name).map(tauri::ipc::Response::new)
}

#[tauri::command]
fn storage_info(app: AppHandle) -> Result<StorageInfo, String> {
  info(&app)
}

#[tauri::command]
fn read_data(app: AppHandle) -> Result<Option<String>, String> {
  read_data_in(&active_dir(&app)?)
}

#[tauri::command]
fn write_data(app: AppHandle, json: String, accept: Vec<String>, day: String) -> Result<WriteResult, String> {
  write_data_in(&active_dir(&app)?, &json, &accept, &day)
}

/// Keep a copy of some data in the Backups folder.
#[tauri::command]
fn save_backup(app: AppHandle, label: String, text: String) -> Result<String, String> {
  let p = backup_path(&active_dir(&app)?, &label)?;
  atomic_write(&p, text.as_bytes())?;
  Ok(p.to_string_lossy().into())
}

#[tauri::command]
fn list_backups(app: AppHandle) -> Result<Vec<Backup>, String> {
  list_backups_in(&active_dir(&app)?)
}

#[tauri::command]
fn read_backup(app: AppHandle, name: String) -> Result<String, String> {
  if Path::new(&name).file_name().and_then(|n| n.to_str()) != Some(name.as_str()) {
    return Err("Not a backup name".into());
  }
  fs::read_to_string(active_dir(&app)?.join(BACKUP_DIR).join(name)).map_err(|e| e.to_string())
}

/// Move a data file that cannot be used into the Backups folder, byte for byte.
#[tauri::command]
fn set_aside_data(app: AppHandle, label: String) -> Result<String, String> {
  let dir = active_dir(&app)?;
  let p = backup_path(&dir, &label)?;
  fs::rename(dir.join(DATA_FILE), &p).map_err(|e| format!("Could not move the damaged file: {e}"))?;
  Ok(p.to_string_lossy().into())
}

/// Point the app at a new folder (None = back to the default).
/// If the new folder has no data yet, the current data is copied across.
/// If it already holds Dayplait data, that data is kept and used.
#[tauri::command]
fn set_storage_dir(app: AppHandle, dir: Option<String>) -> Result<StorageInfo, String> {
  // the old folder may be the thing that is broken, so it is allowed to be unavailable
  let old_file = active_dir(&app).ok().map(|d| d.join(DATA_FILE));
  let def = default_dir(&app)?;
  let target = match dir.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
    Some(d) => PathBuf::from(d),
    None => def.clone(),
  };
  if !target.is_dir() {
    fs::create_dir_all(&target).map_err(|e| format!("Cannot create that folder: {e}"))?;
  }
  // make sure we can actually write there before switching
  let probe = target.join(".dayplait-write-test");
  fs::write(&probe, b"ok").map_err(|e| format!("That folder is not writable: {e}"))?;
  let _ = fs::remove_file(&probe);

  // a folder used under the previous name already holds data, which must be kept
  adopt_old_file(&target)?;
  let new_file = target.join(DATA_FILE);
  // pictures are copied even when the new folder already has data: names never clash
  if let Some(from) = old_file.as_ref().and_then(|f| f.parent()) {
    if from != target {
      copy_missing(&from.join(IMAGE_DIR), &target.join(IMAGE_DIR)).map_err(|e| format!("Could not copy your pictures: {e}"))?;
    }
  }
  if let Some(old) = old_file {
    if old.is_file() && !new_file.exists() && old != new_file {
      fs::copy(&old, &new_file).map_err(|e| format!("Could not copy your data: {e}"))?;
    }
  }
  let storage_dir = if target == def { None } else { Some(target.to_string_lossy().into()) };
  write_config(&app, &Config { storage_dir, configured: true })?;
  info(&app)
}

/// Save a file into <storage dir>/<subdir>/<name>. Unless `overwrite` is set,
/// an existing file is kept and the new one gets a numbered name.
fn save_file(app: &AppHandle, subdir: &str, name: &str, bytes: &[u8], overwrite: bool) -> Result<String, String> {
  let file = safe_name(name);
  if file.is_empty() {
    return Err("Empty file name".into());
  }
  let mut dir = active_dir(app)?;
  let sub = safe_name(subdir);
  if !sub.is_empty() {
    dir = dir.join(sub);
  }
  let p = if overwrite { dir.join(file) } else { unused_path(&dir, &file) };
  atomic_write(&p, bytes)?;
  Ok(p.to_string_lossy().into())
}

#[tauri::command]
fn save_text(app: AppHandle, subdir: String, name: String, text: String, overwrite: bool) -> Result<String, String> {
  save_file(&app, &subdir, &name, text.as_bytes(), overwrite)
}

fn b64_decode(input: &str) -> Result<Vec<u8>, String> {
  let mut out = Vec::with_capacity(input.len() * 3 / 4);
  let (mut buf, mut bits) = (0u32, 0u32);
  for c in input.bytes() {
    let v = match c {
      b'A'..=b'Z' => c - b'A',
      b'a'..=b'z' => c - b'a' + 26,
      b'0'..=b'9' => c - b'0' + 52,
      b'+' => 62,
      b'/' => 63,
      b'=' | b'\n' | b'\r' | b' ' => continue,
      _ => return Err("Invalid base64 data".into()),
    } as u32;
    buf = (buf << 6) | v;
    bits += 6;
    if bits >= 8 {
      bits -= 8;
      out.push(((buf >> bits) & 0xFF) as u8);
    }
  }
  Ok(out)
}

/// Save a binary export (for example a PNG) into <storage dir>/<subdir>/<name>.
#[tauri::command]
fn save_base64(app: AppHandle, subdir: String, name: String, data: String) -> Result<String, String> {
  save_file(&app, &subdir, &name, &b64_decode(&data)?, false)
}

#[derive(Serialize)]
struct LibFile {
  name: String,
  text: String,
}

fn libs_dir(app: &AppHandle) -> Result<PathBuf, String> {
  Ok(active_dir(app)?.join("Libraries"))
}

/// Every .excalidrawlib / .json file in <storage dir>/Libraries.
#[tauri::command]
fn list_libraries(app: AppHandle) -> Result<Vec<LibFile>, String> {
  let dir = libs_dir(&app)?;
  let mut out = Vec::new();
  if !dir.is_dir() {
    return Ok(out);
  }
  for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
    let path = entry.map_err(|e| e.to_string())?.path();
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if ext != "excalidrawlib" && ext != "json" {
      continue;
    }
    if let (Some(stem), Ok(text)) = (path.file_stem().and_then(|s| s.to_str()), fs::read_to_string(&path)) {
      out.push(LibFile { name: stem.to_string(), text });
    }
  }
  out.sort_by_key(|a| a.name.to_lowercase());
  Ok(out)
}

#[tauri::command]
fn save_library(app: AppHandle, name: String, text: String) -> Result<String, String> {
  let n = safe_name(&name);
  if n.is_empty() {
    return Err("Empty library name".into());
  }
  let dir = libs_dir(&app)?;
  let p = dir.join(format!("{n}.excalidrawlib"));
  atomic_write(&p, text.as_bytes())?;
  Ok(p.to_string_lossy().into())
}

/// Remove the library file(s) listed under `name`.
#[tauri::command]
fn delete_library(app: AppHandle, name: String) -> Result<(), String> {
  let dir = libs_dir(&app)?;
  if !dir.is_dir() {
    return Ok(());
  }
  for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
    let path = entry.map_err(|e| e.to_string())?.path();
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if (ext == "excalidrawlib" || ext == "json") && path.file_stem().and_then(|s| s.to_str()) == Some(name.as_str()) {
      fs::remove_file(path).map_err(|e| e.to_string())?;
    }
  }
  Ok(())
}

/* ---------- links in notes ----------
   Which addresses may be opened (specs/001-wysiwyg-note-editor/contracts/open-link.md). The page has
   the same rule in note-editor/links.mjs; both are tested with tests/fixtures/links.json. */
const LONGEST_LINK: usize = 2048;
const MAIL_SETTINGS: [&str; 5] = ["to", "cc", "bcc", "subject", "body"];

/// Spaces, control characters and characters that hide themselves or change the direction of text.
fn is_hidden(c: char) -> bool {
  matches!(c as u32,
    0x0000..=0x0020 | 0x007f..=0x00a0 | 0x00ad | 0x034f | 0x0600..=0x0605 | 0x061c | 0x06dd | 0x070f | 0x0890 | 0x0891 | 0x08e2
    | 0x115f | 0x1160 | 0x1680 | 0x180e | 0x2000..=0x200f | 0x2028..=0x202f | 0x205f..=0x2064 | 0x2066..=0x206f | 0x3000 | 0x3164
    | 0xfeff | 0xffa0 | 0xfff9..=0xfffb | 0x110bd | 0x110cd | 0x13430..=0x1343f | 0x1bca0..=0x1bca3 | 0x1d173..=0x1d17a | 0xe0001 | 0xe0020..=0xe007f)
}

fn hex(b: u8) -> Option<u8> {
  (b as char).to_digit(16).map(|d| d as u8)
}

/// Percent-decoding; None when a "%" is not followed by two hex digits or the result is not text.
fn percent_decoded(text: &str) -> Option<String> {
  let bytes = text.as_bytes();
  let (mut out, mut i) = (Vec::with_capacity(bytes.len()), 0);
  while i < bytes.len() {
    if bytes[i] == b'%' {
      let (a, b) = (hex(*bytes.get(i + 1)?)?, hex(*bytes.get(i + 2)?)?);
      out.push(a * 16 + b);
      i += 3;
    } else {
      out.push(bytes[i]);
      i += 1;
    }
  }
  String::from_utf8(out).ok()
}

/// No encoded control characters, apart from line breaks where they are allowed.
fn no_encoded_controls(text: &str, line_breaks: bool) -> bool {
  text.as_bytes().windows(3).all(|w| {
    if w[0] != b'%' {
      return true;
    }
    match (hex(w[1]), hex(w[2])) {
      (Some(a), Some(b)) => {
        let code = a * 16 + b;
        !(code < 0x20 || code == 0x7f) || (line_breaks && (code == 0x0a || code == 0x0d))
      }
      _ => true,
    }
  })
}

fn mail_allowed(rest: &str) -> bool {
  if rest.is_empty() {
    return false;
  }
  let (to, query) = rest.split_once('?').unwrap_or((rest, ""));
  no_encoded_controls(to, false)
    && query.split('&').filter(|pair| !pair.is_empty()).all(|pair| {
      let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
      match percent_decoded(name).map(|n| n.to_lowercase()) {
        Some(n) => MAIL_SETTINGS.contains(&n.as_str()) && no_encoded_controls(value, n == "body"),
        None => false,
      }
    })
}

fn web_allowed(rest: &str) -> bool {
  let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
  // no user name or password, and nothing a browser would read differently from how it looks
  if authority.is_empty() || authority.contains(['@', '\\', '%', '<', '>', '"', '{', '}', '|', '^', '`']) {
    return false;
  }
  let (host, port) = if let Some(inside) = authority.strip_prefix('[') {
    match inside.split_once(']') {
      Some((address, after)) if !address.is_empty() && address.chars().all(|c| c.is_ascii_hexdigit() || c == ':' || c == '.') => {
        match after.strip_prefix(':') {
          Some(port) => (address, port),
          None if after.is_empty() => (address, ""),
          None => return false,
        }
      }
      _ => return false,
    }
  } else {
    let (host, port) = authority.split_once(':').unwrap_or((authority, ""));
    if host.contains(['[', ']']) {
      return false;
    }
    (host, port)
  };
  !host.is_empty() && (port.is_empty() || (port.chars().all(|c| c.is_ascii_digit()) && port.parse::<u32>().is_ok_and(|p| p <= 65535)))
}

/// Whether a link with this address may be opened.
fn link_allowed(url: &str) -> bool {
  if url.chars().count() > LONGEST_LINK || url.chars().any(is_hidden) {
    return false;
  }
  let starts = |prefix: &str| url.get(..prefix.len()).is_some_and(|s| s.eq_ignore_ascii_case(prefix));
  for prefix in ["http://", "https://"] {
    if starts(prefix) {
      return web_allowed(&url[prefix.len()..]);
    }
  }
  starts("mailto:") && mail_allowed(&url["mailto:".len()..])
}

/// Opens a link from a note in the person's usual browser or mail application.
#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Result<(), String> {
  if !link_allowed(&url) {
    return Err("refused".into());
  }
  app.opener().open_url(url, None::<&str>).map_err(|_| "failed".to_string())
}

/// Whether the window may show this address: only the app's own pages (the local server while developing).
fn is_app_page(url: &tauri::Url, developing: bool) -> bool {
  match (url.scheme(), url.host_str()) {
    ("tauri", Some("localhost")) => true,
    ("http" | "https", Some("tauri.localhost")) => true,
    ("http", Some("localhost")) => developing && url.port() == Some(5173),
    _ => false,
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    // the page opens links only through open_link; the plugin adds no script and the page gets no permission
    .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
    // whatever is clicked or dropped, the window stays on the app's own pages
    .plugin(
      tauri::plugin::Builder::<tauri::Wry, ()>::new("stay-on-app-pages")
        .on_navigation(|_, url| is_app_page(url, cfg!(debug_assertions)))
        .build(),
    )
    .invoke_handler(tauri::generate_handler![
      storage_info, read_data, write_data, set_storage_dir, save_text, save_base64, save_backup, list_backups, read_backup,
      set_aside_data, save_image, read_image, list_libraries, save_library, delete_library, open_link,
      assistant::assistant_state, assistant::assistant_set_enabled, assistant::assistant_new_session,
      assistant::model_add, assistant::model_update, assistant::model_remove, assistant::model_select,
      assistant::consent_describe, assistant::consent_give, assistant::consent_withdraw, assistant::model_list_remote,
      assistant::model_test, assistant::setup_info, assistant::network_get, assistant::network_set,
      assistant::certificate_add, assistant::certificate_remove
    ])
    .setup(|app| {
      // without the assistant everything else must still work
      match assistant::create(app.handle()) {
        Ok(assistant) => {
          app.manage(assistant);
        }
        Err(error) => log::warn!("the assistant is unavailable: {error}"),
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running dayplait application");
}

#[cfg(test)]
mod tests {
  use super::*;

  /// The same table the browser version is tested with (tests/note-links.test.js).
  #[test]
  fn links_open_only_as_the_shared_table_says() {
    let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../tests/fixtures/links.json")).unwrap();
    assert!(cases.len() > 60);
    for case in cases {
      let mut url = case["url"].as_str().unwrap().to_string();
      if let Some(length) = case["pad"].as_u64() {
        url.push_str(&"a".repeat(length as usize - url.chars().count()));
      }
      assert_eq!(link_allowed(&url), case["opens"].as_bool().unwrap(), "{url:?}");
    }
  }

  #[test]
  fn the_window_only_goes_to_the_apps_own_pages() {
    let ok = |u: &str, dev: bool| is_app_page(&tauri::Url::parse(u).unwrap(), dev);
    assert!(ok("tauri://localhost/Notes.dc.html", false));
    assert!(ok("http://tauri.localhost/Task.dc.html", false));
    assert!(ok("https://tauri.localhost/index.html", false));
    assert!(ok("http://localhost:5173/Notes.dc.html", true));
    assert!(!ok("http://localhost:5173/Notes.dc.html", false));
    assert!(!ok("https://example.com/", false));
    assert!(!ok("http://tauri.localhost.example.com/", false));
    assert!(!ok("http://localhost:8000/", true));
    assert!(!ok("file:///etc/passwd", false));
    assert!(!ok("data:text/html,x", false));
    assert!(!ok("mailto:a@example.com", false));
  }

  fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("dayplait-test-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
  }
  fn read(dir: &Path) -> String {
    fs::read_to_string(dir.join(DATA_FILE)).unwrap()
  }
  const V1: &str = r#"{"rev":"a","tasks":[1]}"#;
  const V2: &str = r#"{"rev":"b","tasks":[2]}"#;

  #[test]
  fn missing_chosen_folder_is_an_error_not_the_default() {
    let default = temp_dir("default");
    assert!(resolve_dir(Some("/no/such/dayplait/folder"), default.clone()).is_err());
    assert_eq!(resolve_dir(None, default.clone()).unwrap(), default);
  }

  #[test]
  fn only_a_missing_file_reads_as_none() {
    let dir = temp_dir("read");
    assert_eq!(read_data_in(&dir).unwrap(), None);
    fs::write(dir.join(format!(".{DATA_FILE}.icloud")), "x").unwrap();
    assert!(read_data_in(&dir).is_err());
    fs::write(dir.join(DATA_FILE), [0xff, 0xfe, 0x00]).unwrap();
    assert!(read_data_in(&dir).is_err());
  }

  #[test]
  fn writes_over_a_known_version_and_backs_it_up() {
    let dir = temp_dir("write");
    assert!(write_data_in(&dir, V1, &[], "2026-01-01").unwrap().written);
    assert!(write_data_in(&dir, V2, &["a".into()], "2026-01-01").unwrap().written);
    assert_eq!(read(&dir), V2);
    assert_eq!(fs::read_to_string(dir.join("Backups/daily-2026-01-01.json")).unwrap(), V1);
  }

  #[test]
  fn keeps_a_file_changed_by_someone_else() {
    let dir = temp_dir("conflict");
    fs::write(dir.join(DATA_FILE), V2).unwrap();
    let r = write_data_in(&dir, V1, &["a".into()], "2026-01-01").unwrap();
    assert!(!r.written);
    assert_eq!(r.current.as_deref(), Some(V2));
    assert_eq!(read(&dir), V2);
  }

  #[test]
  fn never_overwrites_a_damaged_file_or_saves_damaged_data() {
    let dir = temp_dir("damaged");
    fs::write(dir.join(DATA_FILE), "{\"tasks\":").unwrap();
    assert!(write_data_in(&dir, V1, &[String::new()], "2026-01-01").is_err());
    assert_eq!(read(&dir), "{\"tasks\":");
    assert!(write_data_in(&temp_dir("bad-input"), "nope", &[], "2026-01-01").is_err());
  }

  #[test]
  fn older_files_are_identified_by_save_time() {
    assert_eq!(identity(r#"{"savedAt":1700000000000}"#).unwrap(), "1700000000000");
    assert_eq!(identity("{}").unwrap(), "");
  }

  #[test]
  fn takes_over_a_data_file_with_the_previous_name_once() {
    let dir = temp_dir("legacy-file");
    fs::write(dir.join(OLD_DATA_FILE), V1).unwrap();
    assert_eq!(read_data_in(&dir).unwrap().as_deref(), Some(V1));
    assert_eq!(read(&dir), V1);
    assert!(!dir.join(OLD_DATA_FILE).exists());
    assert_eq!(fs::read_to_string(dir.join("Backups/before-rename.json")).unwrap(), V1);
    // setting the new file aside must not bring the old data back
    fs::remove_file(dir.join(DATA_FILE)).unwrap();
    assert_eq!(read_data_in(&dir).unwrap(), None);
  }

  #[test]
  fn never_replaces_a_new_data_file_with_the_previous_one() {
    let dir = temp_dir("legacy-both");
    fs::write(dir.join(OLD_DATA_FILE), V1).unwrap();
    fs::write(dir.join(DATA_FILE), V2).unwrap();
    assert_eq!(read_data_in(&dir).unwrap().as_deref(), Some(V2));
    assert!(dir.join(OLD_DATA_FILE).exists());
  }

  #[test]
  fn brings_settings_and_data_from_the_previous_app() {
    let root = temp_dir("legacy-app");
    let (old, new) = (root.join("old"), root.join("new"));
    fs::create_dir_all(old.join("Libraries")).unwrap();
    fs::write(old.join(CONFIG_FILE), r#"{"storage_dir":null,"configured":true}"#).unwrap();
    fs::write(old.join(OLD_DATA_FILE), V1).unwrap();
    fs::write(old.join("Libraries/mine.excalidrawlib"), "lib").unwrap();
    import_previous_app(&old, &old, &new.join(CONFIG_FILE), &new).unwrap();
    assert_eq!(read_data_in(&new).unwrap().as_deref(), Some(V1));
    assert_eq!(fs::read_to_string(new.join("Libraries/mine.excalidrawlib")).unwrap(), "lib");
    assert!(fs::read_to_string(new.join(CONFIG_FILE)).unwrap().contains("configured"));
    // the previous app's files are left where they were
    assert!(old.join(OLD_DATA_FILE).exists());
  }

  #[test]
  fn a_chosen_folder_is_kept_when_coming_from_the_previous_app() {
    let root = temp_dir("legacy-custom");
    let (old, new) = (root.join("old"), root.join("new"));
    fs::create_dir_all(&old).unwrap();
    let chosen = r#"{"storage_dir":"/some/synced/folder","configured":true}"#;
    fs::write(old.join(CONFIG_FILE), chosen).unwrap();
    import_previous_app(&old, &old, &new.join(CONFIG_FILE), &new).unwrap();
    assert_eq!(fs::read_to_string(new.join(CONFIG_FILE)).unwrap(), chosen);
    assert_eq!(read_data_in(&new).unwrap(), None);
  }

  #[test]
  fn a_new_user_gets_no_settings_file() {
    let root = temp_dir("legacy-none");
    import_previous_app(&root.join("old"), &root.join("old"), &root.join("new").join(CONFIG_FILE), &root.join("new")).unwrap();
    assert!(!root.join("new").exists());
  }

  #[test]
  fn accepts_whatever_text_the_app_can_hold_but_only_whole_objects() {
    assert_eq!(identity(r#"{"rev":"a","note":"\ud83d"}"#).unwrap(), "a");
    for bad in ["", "null", "[1]", "{\"rev\":\"a\"", "{} trailing"] {
      assert!(identity(bad).is_err(), "{bad}");
    }
  }

  #[test]
  fn keeps_only_recent_daily_backups() {
    let dir = temp_dir("prune");
    for d in 1..=20 {
      daily_backup(&dir, "{}", &format!("2026-01-{d:02}")).unwrap();
    }
    let names: Vec<String> = list_backups_in(&dir).unwrap().into_iter().map(|b| b.name).collect();
    assert_eq!(names.len(), KEEP_DAILY);
    assert!(names.contains(&"daily-2026-01-20.json".to_string()));
    assert!(!names.contains(&"daily-2026-01-01.json".to_string()));
  }

  #[test]
  fn file_names_are_safe_everywhere() {
    assert_eq!(safe_name("../a/b:c?.md"), "-a-b-c-.md");
    assert_eq!(safe_name("  ...  "), "");
    assert_eq!(safe_name("CON.md"), "_CON.md");
    assert_eq!(safe_name("com1"), "_com1");
    assert_eq!(safe_name("compare.md"), "compare.md");
    let long = safe_name(&format!("{}.md", "\u{6f22}".repeat(120)));
    assert!(long.len() <= MAX_NAME && long.ends_with(".md"));
  }

  #[test]
  fn pictures_have_safe_names_and_are_written_once() {
    let dir = temp_dir("images");
    let name = format!("{}.png", "a1".repeat(32));
    save_image_in(&dir, &name, b"one").unwrap();
    save_image_in(&dir, &name, b"two").unwrap();
    assert_eq!(read_image_in(&dir, &name).unwrap(), b"one");
    for bad in ["x.png", "../secret.png", &format!("{}.exe", "a1".repeat(32)), &format!("../{name}"), &name.to_uppercase()] {
      assert!(save_image_in(&dir, bad, b"x").is_err(), "{bad}");
      assert!(read_image_in(&dir, bad).is_err(), "{bad}");
    }
  }

  #[test]
  fn existing_files_are_not_replaced() {
    let dir = temp_dir("unused");
    fs::write(dir.join("board.png"), "1").unwrap();
    assert_eq!(unused_path(&dir, "board.png"), dir.join("board (2).png"));
  }
}
