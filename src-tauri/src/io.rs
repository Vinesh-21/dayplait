//! `Dayplait --io`: the windowless mode the agent host talks to (specs/005-agent-access,
//! contracts/io-protocol.md).
//!
//! One JSON object per line on standard input, one JSON line back on standard output, and nothing
//! else on standard output. It runs the same functions the app's own commands run, so there is one
//! set of storage rules: compare-and-swap writes under a lock, daily backups, file-name checks.

use super::*;
use serde_json::{json, Value};
use std::io::BufRead;

const NOT_CHOSEN: &str = "Dayplait has no data folder yet. Open Dayplait once and choose where to keep your data.";

/// Run until standard input closes. `args` is what follows `--io`: only `--data-dir <folder>`.
pub fn serve(args: &[String]) -> i32 {
  let mut data_dir: Option<PathBuf> = None;
  let mut it = args.iter();
  while let Some(a) = it.next() {
    match a.as_str() {
      "--data-dir" => match it.next() {
        Some(d) => data_dir = Some(PathBuf::from(d)),
        None => {
          eprintln!("--data-dir needs a folder");
          return 2;
        }
      },
      other => {
        eprintln!("Unknown option {other}");
        return 2;
      }
    }
  }
  let stdin = std::io::stdin();
  let stdout = std::io::stdout();
  let mut out = stdout.lock();
  for line in stdin.lock().lines() {
    let Ok(line) = line else { break };
    if line.trim().is_empty() {
      continue;
    }
    let reply = answer(&line, data_dir.as_deref());
    if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
      break;
    }
  }
  0
}

/// One request line to one reply line.
pub fn answer(line: &str, data_dir: Option<&Path>) -> String {
  let req: Value = match serde_json::from_str(line) {
    Ok(v) => v,
    Err(e) => return json!({ "id": null, "error": format!("That was not JSON: {e}") }).to_string(),
  };
  let id = req.get("id").cloned().unwrap_or(Value::Null);
  let reply = match req.get("cmd").and_then(Value::as_str) {
    Some(cmd) => handle(cmd, &req, data_dir),
    None => Err("A request needs a cmd.".to_string()),
  };
  match reply {
    Ok(v) => json!({ "id": id, "ok": v }),
    Err(e) => json!({ "id": id, "error": e }),
  }
  .to_string()
}

/// The folder that holds the data. Worked out again for every request, so a folder changed in the
/// app is followed and the data is never split across two folders.
fn data_folder(data_dir: Option<&Path>) -> Result<PathBuf, String> {
  if let Some(d) = data_dir {
    return if d.is_dir() { Ok(d.to_path_buf()) } else { Err(format!("Your data folder is not available: {}", d.display())) };
  }
  let folders = folders_from_env()?;
  let cfg = read_config_file(&config_file(&folders))?;
  if !(cfg.configured || cfg.storage_dir.is_some()) {
    return Err(NOT_CHOSEN.into());
  }
  resolve_dir(cfg.storage_dir.as_deref(), folders.data)
}

fn config_file(folders: &Folders) -> PathBuf {
  folders.config.join(CONFIG_FILE)
}

fn text<'a>(req: &'a Value, key: &str) -> Result<&'a str, String> {
  req.get(key).and_then(Value::as_str).ok_or_else(|| format!("The request is missing {key}."))
}

fn b64_encode(bytes: &[u8]) -> String {
  const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
  for c in bytes.chunks(3) {
    let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
    out.push(T[(n >> 18) as usize & 63] as char);
    out.push(T[(n >> 12) as usize & 63] as char);
    out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
    out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
  }
  out
}

fn handle(cmd: &str, req: &Value, data_dir: Option<&Path>) -> Result<Value, String> {
  match cmd {
    "ping" => Ok(json!("pong")),
    "storage_info" => {
      let info = match data_dir {
        Some(d) => storage_info_from(d.to_path_buf(), Ok(Config { storage_dir: Some(d.to_string_lossy().into()), configured: true })),
        None => {
          let folders = folders_from_env()?;
          storage_info_from(folders.data.clone(), read_config_file(&config_file(&folders)))
        }
      };
      Ok(val(&info))
    }
    "read_data" => Ok(read_data_in(&data_folder(data_dir)?)?.map_or(Value::Null, Value::String)),
    "write_data" => {
      let accept: Vec<String> = req.get("accept").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();
      let r = write_data_in(&data_folder(data_dir)?, text(req, "json")?, &accept, req.get("day").and_then(Value::as_str).unwrap_or(""))?;
      Ok(val(&r))
    }
    "save_backup" => {
      Ok(json!(save_backup_in(&data_folder(data_dir)?, text(req, "label")?, text(req, "text")?)?))
    }
    "list_libraries" => Ok(val(&list_libraries_in(&data_folder(data_dir)?)?)),
    "list_backups" => Ok(val(&list_backups_in(&data_folder(data_dir)?)?)),
    "read_backup" => Ok(json!(read_backup_in(&data_folder(data_dir)?, text(req, "name")?)?)),
    "read_image" => Ok(json!(b64_encode(&read_image_in(&data_folder(data_dir)?, text(req, "name")?)?))),
    "save_image" => {
      save_image_in(&data_folder(data_dir)?, text(req, "name")?, &b64_decode(text(req, "data")?)?)?;
      Ok(Value::Null)
    }
    // the host may write exports and nothing else
    "save_text" => {
      if text(req, "subdir")? != "Exports" {
        return Err("The agent host may only save into Exports.".into());
      }
      let overwrite = req.get("overwrite").and_then(Value::as_bool).unwrap_or(false);
      Ok(json!(save_file_in(&data_folder(data_dir)?, "Exports", text(req, "name")?, text(req, "text")?.as_bytes(), overwrite)?))
    }
    "agent_settings_read" => Ok(agent_settings_read_in(&data_folder(data_dir)?)?.map_or(Value::Null, Value::String)),
    "agent_activity_append" => {
      agent_activity_append_in(&data_folder(data_dir)?, text(req, "line")?)?;
      Ok(Value::Null)
    }
    "agent_activity_list" => {
      let limit = req.get("limit").and_then(Value::as_u64).unwrap_or(50) as usize;
      Ok(json!(agent_activity_list_in(&data_folder(data_dir)?, limit)?))
    }
    other => Err(format!("The agent host cannot do {other}.")),
  }
}

fn val<T: Serialize>(v: &T) -> Value {
  serde_json::to_value(v).unwrap_or(Value::Null)
}

#[cfg(test)]
mod tests {
  use super::*;

  fn dir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("dayplait-io-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
  }
  fn ask(dir: &Path, req: Value) -> Value {
    serde_json::from_str(&answer(&req.to_string(), Some(dir))).unwrap()
  }

  #[test]
  fn every_reply_is_one_json_line_with_the_request_id() {
    let d = dir("lines");
    let r = answer(r#"{"id":7,"cmd":"ping"}"#, Some(&d));
    assert!(!r.contains('\n'));
    assert_eq!(serde_json::from_str::<Value>(&r).unwrap(), json!({ "id": 7, "ok": "pong" }));
    let bad = answer("not json", Some(&d));
    assert!(serde_json::from_str::<Value>(&bad).unwrap()["error"].as_str().unwrap().contains("not JSON"));
    assert_eq!(ask(&d, json!({ "id": 1 }))["error"], "A request needs a cmd.");
  }

  #[test]
  fn the_host_can_read_and_swap_the_data_file_like_the_app() {
    let d = dir("data");
    assert_eq!(ask(&d, json!({ "id": 1, "cmd": "read_data" }))["ok"], Value::Null);
    let w = ask(&d, json!({ "id": 2, "cmd": "write_data", "json": r#"{"rev":"a"}"#, "accept": [], "day": "2026-12-10" }));
    assert_eq!(w["ok"]["written"], true);
    assert_eq!(ask(&d, json!({ "id": 3, "cmd": "read_data" }))["ok"], r#"{"rev":"a"}"#);
    // a version the host has not seen is not overwritten
    let stale = ask(&d, json!({ "id": 4, "cmd": "write_data", "json": r#"{"rev":"b"}"#, "accept": ["zzz"], "day": "2026-12-10" }));
    assert_eq!(stale["ok"]["written"], false);
    assert_eq!(stale["ok"]["current"], r#"{"rev":"a"}"#);
    // and one it has seen is
    let fresh = ask(&d, json!({ "id": 5, "cmd": "write_data", "json": r#"{"rev":"b"}"#, "accept": ["a"], "day": "2026-12-10" }));
    assert_eq!(fresh["ok"]["written"], true);
  }

  #[test]
  fn the_host_can_list_the_persons_libraries_and_nothing_else() {
    let d = dir("libs");
    assert_eq!(ask(&d, json!({ "id": 1, "cmd": "list_libraries" }))["ok"], json!([]));
    fs::create_dir_all(d.join("Libraries")).unwrap();
    fs::write(d.join("Libraries/mine.excalidrawlib"), "{}").unwrap();
    fs::write(d.join("Libraries/notes.txt"), "skip").unwrap();
    let r = ask(&d, json!({ "id": 2, "cmd": "list_libraries" }));
    assert_eq!(r["ok"], json!([{ "name": "mine", "text": "{}" }]));
  }

  #[test]
  fn backups_pictures_and_exports_follow_the_app_rules() {
    let d = dir("files");
    let saved = ask(&d, json!({ "id": 1, "cmd": "save_backup", "label": "agent-2026-12-10-143000", "text": "{}" }));
    assert!(saved["ok"].as_str().unwrap().ends_with("agent-2026-12-10-143000.json"));
    assert_eq!(ask(&d, json!({ "id": 2, "cmd": "list_backups" }))["ok"].as_array().unwrap().len(), 1);
    assert_eq!(ask(&d, json!({ "id": 3, "cmd": "read_backup", "name": "agent-2026-12-10-143000.json" }))["ok"], "{}");
    assert!(ask(&d, json!({ "id": 4, "cmd": "read_backup", "name": "../x.json" }))["error"].is_string());
    let name = format!("{}.png", "ab".repeat(16));
    let data = b64_encode(&[1, 2, 3, 4, 5]);
    ask(&d, json!({ "id": 5, "cmd": "save_image", "name": name, "data": data }));
    assert_eq!(ask(&d, json!({ "id": 6, "cmd": "read_image", "name": name }))["ok"], data);
    assert!(ask(&d, json!({ "id": 7, "cmd": "save_image", "name": "../evil.png", "data": "" }))["error"].is_string());
    assert!(ask(&d, json!({ "id": 8, "cmd": "save_text", "subdir": "Exports", "name": "board.svg", "text": "<svg/>" }))["ok"].is_string());
    assert!(d.join("Exports").join("board.svg").is_file());
    assert!(ask(&d, json!({ "id": 9, "cmd": "save_text", "subdir": "Notes", "name": "x.md", "text": "x" }))["error"].is_string());
    assert!(ask(&d, json!({ "id": 10, "cmd": "save_text", "subdir": "Exports", "name": "../../escape.svg", "text": "x" }))["ok"].as_str().unwrap().contains("Exports"));
  }

  #[test]
  fn agent_settings_are_read_here_and_never_written() {
    let d = dir("settings");
    assert_eq!(ask(&d, json!({ "id": 1, "cmd": "agent_settings_read" }))["ok"], Value::Null);
    agent_settings_write_in(&d, r#"{"v":1,"enabled":true,"level":"read"}"#).unwrap();
    assert_eq!(ask(&d, json!({ "id": 2, "cmd": "agent_settings_read" }))["ok"], r#"{"v":1,"enabled":true,"level":"read"}"#);
    for cmd in ["agent_settings_write", "agent_paths", "set_storage_dir", "set_aside_data", "delete_library"] {
      let r = ask(&d, json!({ "id": 3, "cmd": cmd, "text": "{}" }));
      assert!(r["error"].as_str().unwrap().contains("cannot do"), "{cmd}");
    }
  }

  #[test]
  fn the_activity_record_keeps_the_last_thousand_lines_newest_first() {
    let d = dir("activity");
    for n in 0..1005 {
      let r = ask(&d, json!({ "id": n, "cmd": "agent_activity_append", "line": format!(r#"{{"n":{n}}}"#) }));
      assert!(r["error"].is_null());
    }
    let all = ask(&d, json!({ "id": 1, "cmd": "agent_activity_list", "limit": 5000 }));
    let lines = all["ok"].as_array().unwrap();
    assert_eq!(lines.len(), 1000);
    assert_eq!(lines[0], r#"{"n":1004}"#);
    assert_eq!(lines[999], r#"{"n":5}"#);
    assert!(ask(&d, json!({ "id": 2, "cmd": "agent_activity_append", "line": "a\nb" }))["error"].is_string());
    assert!(ask(&d, json!({ "id": 3, "cmd": "agent_activity_append", "line": "[1]" }))["error"].is_string());
  }

  #[test]
  fn a_missing_data_folder_is_refused() {
    let r = serde_json::from_str::<Value>(&answer(r#"{"id":1,"cmd":"read_data"}"#, Some(Path::new("/no/such/dayplait/folder")))).unwrap();
    assert!(r["error"].as_str().unwrap().contains("not available"));
  }

  #[test]
  fn base64_round_trips() {
    for n in 0..20 {
      let bytes: Vec<u8> = (0..n).map(|i| (i * 37 + 11) as u8).collect();
      assert_eq!(b64_decode(&b64_encode(&bytes)).unwrap(), bytes);
    }
  }
}
