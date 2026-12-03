/**
 * Tauri v2 bridge for Dayplait.
 *  - Desktop: all data lives in one JSON file (dayplait-data.json) inside the
 *    storage folder chosen on the Settings page (default: the app data folder).
 *    Reads and writes go through Rust commands, so no file-system permissions
 *    or path scopes are needed in the webview.
 *  - Browser: the store keeps everything in window.localStorage.
 *  store.js decides what to write and when.
 */
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { allowed } from './note-editor/links.mjs';

const isTauriEnv = typeof window !== 'undefined' && !!(window.__TAURI_INTERNALS__ || window.__TAURI__);

/* The same clean-up the backend applies, done first so that two notes can never end up with one file name. */
function noteFileName(title) {
  const trim = (x) => x.replace(/^[.\s]+|[.\s]+$/g, '');
  let name = trim(String(title || '').replace(/[\/\\:*?"<>|\u0000-\u001f\u007f]/g, '-'));
  const chars = Array.from(name);
  const bytes = new TextEncoder();
  while (bytes.encode(chars.join('')).length > 180) chars.pop();
  return trim(chars.join('')) || 'Untitled note';
}

export const TauriBridge = {
  isTauri() { return isTauriEnv; },

  /** The data file: { exists: false } only if there is none. Throws if it cannot be read or is not JSON. */
  async loadData() {
    const text = await invoke('read_data');
    if (text === null || text === undefined) return { exists: false };
    try {
      return { exists: true, data: JSON.parse(text), text };
    } catch (err) {
      const damaged = new Error('The data file is damaged (it is not valid JSON).');
      damaged.damaged = true;
      throw damaged;
    }
  },

  /** Replace the data file if it still holds a version in `accept`.
      Resolves to { written, current } where current is the file's text if it was changed elsewhere. */
  async writeData(json, accept, day) {
    return invoke('write_data', { json, accept, day });
  },

  async saveBackup(label, text) { return invoke('save_backup', { label, text }); },
  async listBackups() { return invoke('list_backups'); },
  async readBackup(name) { return invoke('read_backup', { name }); },
  /** Move a damaged data file into the Backups folder. */
  async setAsideData(label) { return invoke('set_aside_data', { label }); },

  /** Pictures live in <storage folder>/Images. */
  async saveImage(name, base64) { return invoke('save_image', { name, data: base64 }); },
  /** Resolves to an ArrayBuffer. */
  async readImage(name) { return invoke('read_image', { name }); },

  /** The assistant's settings and models. Rejects with { code, message, next }. Contacts nothing. */
  async assistantState() { return invoke('assistant_state'); },
  /** Turn the assistant on or off. Off cancels anything it is doing. */
  async assistantSetEnabled(enabled) { return invoke('assistant_set_enabled', { enabled: !!enabled }); },
  async assistantNewSession() { return invoke('assistant_new_session'); },
  /** Add or change a model. The entry may hold a key, which is passed on once and never comes back. */
  async modelAdd(entry) { return invoke('model_add', { entry }); },
  async modelUpdate(id, entry) { return invoke('model_update', { id, entry }); },
  /** Remove a model and delete its key. */
  async modelRemove(id) { return invoke('model_remove', { id }); },
  async modelSelect(id, carryOver) { return invoke('model_select', { id, carryOver: !!carryOver }); },
  /** What agreeing to a model would allow; giving the agreement and taking it back. */
  async consentDescribe(id) { return invoke('consent_describe', { id }); },
  async consentGive(id) { return invoke('consent_give', { id }); },
  async consentWithdraw(id) { return invoke('consent_withdraw', { id }); },
  /** These two contact an agreed model's service, and send nothing of the workspace. */
  async modelListRemote(id) { return invoke('model_list_remote', { id }); },
  async modelTest(id) { return invoke('model_test', { id }); },

  /** What each type of model needs, the ways of keeping a key this computer offers, and company-network notes. */
  async setupInfo() { return invoke('setup_info'); },
  /** The network settings and the proxy a request would use. Contacts nothing. */
  async networkGet() { return invoke('network_get'); },
  /** Change the proxy, its login (passed once, never returned), where the login is kept, and streaming. */
  async networkSet(edit) { return invoke('network_set', { edit }); },
  /** The desktop app opens its own window to choose the certificate file. Resolves to the list of certificates. */
  async certificateAdd() { return invoke('certificate_add'); },
  async certificateRemove(fingerprint) { return invoke('certificate_remove', { fingerprint }); },

  async storageInfo() {
    if (!isTauriEnv) return null;
    return invoke('storage_info');
  },

  /** Open a folder picker. Resolves to the chosen path, or null if cancelled. */
  async pickFolder() {
    if (!isTauriEnv) return null;
    const res = await open({ directory: true, multiple: false, title: 'Choose where Dayplait stores its data' });
    return typeof res === 'string' ? res : null;
  },

  /** Switch the storage folder (null = default). Existing data is carried over. */
  async setStorageDir(dir) {
    if (!isTauriEnv) throw new Error('Only available in the desktop app');
    return invoke('set_storage_dir', { dir: dir || null });
  },

  /** Save an export into <storage folder>/Exports. Resolves to { success, path | error }. */
  async saveTextToDocuments(fileName, text) {
    if (!isTauriEnv) return { success: false, message: 'Browser mode' };
    try {
      const path = await invoke('save_text', { subdir: 'Exports', name: fileName, text, overwrite: false });
      return { success: true, path };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  },

  /** Excalidraw libraries kept as files in <storage folder>/Libraries. */
  async listLibraries() {
    if (!isTauriEnv) return [];
    try { return await invoke('list_libraries'); } catch (err) { console.error('[TauriBridge] list libraries:', err); return []; }
  },
  async saveLibrary(name, text) {
    if (!isTauriEnv) throw new Error('Desktop only');
    return invoke('save_library', { name, text });
  },
  async deleteLibrary(name) {
    if (!isTauriEnv) return;
    return invoke('delete_library', { name });
  },

  /** Open a link from a note in the usual browser or mail application. Resolves to { ok, reason }:
      reason is "refused" or "failed". A browser does not say when it could not open one. */
  async openLink(address) {
    if (!allowed(address)) return { ok: false, reason: 'refused' };
    if (!isTauriEnv) {
      window.open(address, '_blank', 'noopener,noreferrer');
      return { ok: true };
    }
    try {
      await invoke('open_link', { url: address });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: String(err) === 'refused' ? 'refused' : 'failed' };
    }
  },

  /** Save a binary export (base64) into <storage folder>/Exports. */
  async saveBinary(fileName, base64) {
    if (!isTauriEnv) return { success: false, message: 'Browser mode' };
    try {
      const path = await invoke('save_base64', { subdir: 'Exports', name: fileName, data: base64 });
      return { success: true, path };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  },

  /** Export every note as its own .md file into <storage folder>/Notes. */
  async exportNotesToMarkdownFolder(notes) {
    if (!isTauriEnv) return { success: false, message: 'Only available in desktop app' };
    try {
      let count = 0;
      let path = '';
      const used = {};
      for (const note of notes || []) {
        const base = noteFileName(note.title);
        let name = base;
        for (let i = 2; used[name.toLowerCase()]; i++) name = base + ' ' + i;
        used[name.toLowerCase()] = true;
        const content = [
          '# ' + (note.title || 'Untitled note'),
          '',
          'Tags: ' + (note.tags || []).join(', '),
          note.task ? 'Task: ' + note.task : '',
          'Updated: ' + (note.updatedAt || ''),
          '',
          '---',
          '',
          /* note files sit in Notes, beside the Images folder */
          window.WDNotes ? window.WDNotes.exportBody(note.body || '', '../') : note.body || ''
        ].join('\n');
        path = await invoke('save_text', { subdir: 'Notes', name: name + '.md', text: content, overwrite: true });
        count++;
      }
      return { success: true, count, path };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  }
};

if (typeof window !== 'undefined') {
  window.TauriBridge = TauriBridge;
}
