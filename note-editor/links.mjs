/**
 * Which addresses a link in a note may open, and how an address is shown.
 * The rules are in specs/001-wysiwyg-note-editor/contracts/open-link.md. The desktop app has the
 * same rule in src-tauri/src/lib.rs, and both are tested with tests/fixtures/links.json.
 */
const LONGEST = 2048;

/* spaces, control characters and characters that hide themselves or change the direction of text */
const HIDDEN = /[\u0000-\u0020\u007f-\u00a0\u00ad\u034f\u0600-\u0605\u061c\u06dd\u070f\u0890\u0891\u08e2\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2066-\u206f\u3000\u3164\ufeff\uffa0\ufff9-\ufffb]|\ud804\udcbd|\ud804\udccd|\ud80d[\udc30-\udc3f]|\ud82f[\udca0-\udca3]|\ud834[\udd73-\udd7a]|\udb40\udc01|\udb40[\udc20-\udc7f]/;

const MAIL_SETTINGS = ['to', 'cc', 'bcc', 'subject', 'body'];

function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/* no encoded control characters, apart from line breaks where they are named */
function clean(text, lineBreaks) {
  return (text.match(/%(?:[01][0-9a-f]|7f)/gi) || []).every((code) => lineBreaks && /%0[ad]/i.test(code));
}

function mailAllowed(rest) {
  if (!rest) return false;
  const query = rest.indexOf('?');
  if (!clean(query < 0 ? rest : rest.slice(0, query))) return false;
  if (query < 0) return true;
  return rest.slice(query + 1).split('&').every((pair) => {
    if (!pair) return true;
    const eq = pair.indexOf('=');
    const name = decoded(eq < 0 ? pair : pair.slice(0, eq));
    if (name === null || !MAIL_SETTINGS.includes(name.toLowerCase())) return false;
    return eq < 0 || clean(pair.slice(eq + 1), name.toLowerCase() === 'body');
  });
}

/* the part of a web address between "//" and the path */
const authorityOf = (rest) => rest.split(/[/?#]/)[0];

function webAllowed(rest) {
  const authority = authorityOf(rest);
  /* no user name or password, and nothing a browser would read differently from how it looks */
  if (!authority || /[@\\%<>"{}|^`]/.test(authority)) return false;
  const m = /^(\[[0-9a-fA-F:.]+\]|[^:[\]]+)(?::(\d*))?$/.exec(authority);
  return !!m && Number(m[2] || 0) <= 65535;
}

/** Whether a link with this address may be opened. */
export function allowed(address) {
  if (typeof address !== 'string' || Array.from(address).length > LONGEST || HIDDEN.test(address)) return false;
  const scheme = /^(https?:\/\/|mailto:)/i.exec(address);
  if (!scheme) return false;
  const rest = address.slice(scheme[0].length);
  return scheme[0].toLowerCase() === 'mailto:' ? mailAllowed(rest) : webAllowed(rest);
}

/** The address as it is shown to a person: a host name in another script appears encoded. */
export function shown(address) {
  const text = String(address || '');
  const m = /^(https?:\/\/)([^/?#]*)([\s\S]*)$/i.exec(text);
  if (!m || !/[^\u0000-\u007f]/.test(m[2])) return text;
  try {
    const url = new URL(m[1] + m[2]);
    return m[1] + (url.username ? url.username + '@' : '') + url.host + m[3];
  } catch {
    return text;
  }
}
