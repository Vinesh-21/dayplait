# Contract: Opening a Link

## Desktop command

`open_link(url: String) -> Result<(), String>` in `src-tauri/src/lib.rs`, exposed through
`TauriBridge.openLink(url)`.

1. Check the address with a pure function (unit tested).
2. If allowed, call the opener plugin's `open_url` with no chosen program, so the system's
   default browser or mail application handles it.
3. Otherwise return an error that the editor shows. Nothing is opened.

Plugin setup: `tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build()`.
No opener permission is added to `src-tauri/capabilities/default.json`.

Defence in depth: a navigation guard refuses to let the app window leave the app's own pages.

## Allowed

All of the following must hold:
- starts with `http://`, `https://` or `mailto:` (letter case ignored)
- no spaces or control characters
- at most 2,048 characters
- for `http` and `https`, a host name is present
- for `mailto`, something follows the colon, and the only settings are `to`, `cc`, `bcc`,
  `subject` and `body`, compared after decoding their names
- for `http` and `https`, no user name or password before the host
- no hidden or direction-changing characters (Unicode control and format characters)
- for `mailto`, no encoded control characters (`%00`-`%1F`, `%7F`) anywhere, except line breaks
  (`%0D`, `%0A`) in the `body` value

A host name with non-English characters is allowed and shown in its encoded (`xn--`) form.

## Test table

| Address | Result |
|---|---|
| `https://example.com/a?b=1#c` | opens |
| `HTTP://example.com` | opens |
| `mailto:person@example.com` | opens |
| `file:///etc/passwd` | refused |
| `javascript:alert(1)` | refused |
| `data:text/html,x` | refused |
| `tel:123` | refused |
| `ssh://host`, `vscode://x`, `x-apple.systempreferences:` | refused |
| ` https://example.com` (leading space) | refused |
| `https:///nohost` | refused |
| `https://a.com/` followed by a line break and more | refused |
| `//example.com`, `example.com` | refused |
| `\\server\share`, `C:\x.exe` | refused |
| `mailto:a@example.com?subject=Hi&body=Text` | opens |
| `mailto:a@example.com?attach=/etc/passwd` | refused |
| `mailto:a@example.com?%61ttachment=x` | refused |
| `mailto:a@example.com?body=one%0D%0Atwo` | opens |
| `mailto:a@example.com?subject=Hi%0D%0ABcc:x@evil.example` | refused |
| `mailto:a@example.com?body=x%00y` | refused |
| `https://user@example.com`, `https://bank.com:pw@evil.example` | refused |
| a web address containing U+202E or a zero-width character | refused |

## How links are drawn
In the editor and in static notes a web link has no `href`: its address is held in a data attribute
and shown on hover. Middle-click, dragging and the system's own menu therefore have nothing to
open. It keeps the link role, so it is announced as a link. Copying puts the real address on the
clipboard.

## Browser version
The same check in JavaScript, then `window.open(url, '_blank', 'noopener,noreferrer')`.
Both checks use the same table so they cannot drift apart.

## When it is called
Only from an explicit action: **Open** on the link card, or Ctrl/Cmd + click. Never on load,
paste or hover. Middle-click, Shift + click, Enter, the system's own menu, and an address or file
dropped on the window do not open anything, and the navigation guard stops any of them replacing the app's page.

## What the person sees
| Case | Message | Offered |
|---|---|---|
| address refused | "Dayplait only opens web pages and ordinary email links." | Copy address |
| the computer cannot open it (desktop app only; a browser does not report this) | "Your computer could not open this link." | Copy address |

Hovering over a link shows its address.
