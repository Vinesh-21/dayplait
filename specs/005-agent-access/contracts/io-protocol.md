# Contract: host and `Dayplait --io`

`Dayplait --io` runs without a window. It reads one JSON object per line on standard input, answers each
with one JSON line on standard output, and exits when input closes. It writes nothing else to standard
output. Errors are `{ "id": n, "error": "<plain message>" }`.

It finds the data folder the way the app does: the folder chosen in `settings.json` in the app's config
folder, else the app data folder. A chosen folder that is missing is an error, never a fallback
(the existing rule that stops the data being split). `--data-dir <path>` overrides this for tests.

## Requests

Same names and meanings as the app's own commands, so `store.js` runs unchanged:

| Request | Meaning |
|---|---|
| `read_data` | The data file text, or null. Errors for a damaged or missing folder |
| `write_data` `{json, accept[], day}` | Compare-and-swap write under the lock, daily backup, as in the app |
| `save_backup` `{label, text}` / `list_backups` / `read_backup` | As in the app. Labels go through `safe_name` |
| `read_image` / `save_image` | As in the app |
| `save_text` `{subdir, name, text, overwrite}` | Used only for `Exports/` |
| `storage_info` | Folder, availability, error |
| `agent_settings_read` | The text of `agent-access.json`, or null |
| `agent_activity_append` `{line}` | Appends a line, keeps the last 1,000 |
| `agent_activity_list` `{limit}` | Newest first |

`agent_settings_write` and `agent_paths` exist only for the app's window and are not served in `--io` mode,
so the host cannot change its own permissions.

## App-only commands added by this feature

| Command | Meaning |
|---|---|
| `data_stamp` | Modified time and size of the data file (no read). Polled every 2 seconds while a page is open |
| `agent_settings_read` / `agent_settings_write` | Read, and replace, `agent-access.json` |
| `agent_activity_list` | For the Settings list |
| `agent_paths` | The executable and host file to show in the setup text |

## Files

See [data-model.md](../data-model.md). `write_data_in` takes `dayplait-data.lock` around the
read-compare-rename: created with `create_new`, holds process id and time, stale after 10 seconds,
removed on completion. On Windows a rename that fails because the file is open is retried for up to 2
seconds.

## Host start-up

1. Start `Dayplait --io` and ask for `agent_settings_read`. Missing or `enabled: false`: every request
   is refused with "Agent access is off. Turn it on in Dayplait, Settings."
2. Check the key against `keyHash`.
3. Load the scripts into the sandbox and call `WD.load()`. A damaged file or missing folder is reported
   with the app's own message, and nothing is written.
4. Serve MCP, or run one command and print JSON.

## Example session (host side)

```text
-> {"id":1,"cmd":"agent_settings_read"}
<- {"id":1,"ok":"{\"v\":1,\"enabled\":true,\"level\":\"write\",...}"}
-> {"id":2,"cmd":"read_data"}
<- {"id":2,"ok":"{\"v\":2,\"rev\":\"r1k...\",...}"}
-> {"id":3,"cmd":"write_data","json":"{...}","accept":["r1k..."],"day":"2026-12-10"}
<- {"id":3,"ok":{"written":true,"current":null}}
```
