// Opens the built app (dist/) in a test browser, under the same rules as the desktop app:
//  - every file is served from dist/ with the desktop app's Content Security Policy
//  - in desktop mode the Rust commands are replaced by the stand-in from tests/helpers.js, and the
//    assistant's commands go to the real Rust code in a test program (harness.js)
//  - nothing outside the app may be requested
// A test fails if the policy was violated, a script failed, or anything outside was requested.
const base = require('@playwright/test');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { backend, data, task, day } = require('../../helpers');
const { Harness, ASSISTANT } = require('./harness');

const root = path.join(__dirname, '..', '..', '..');
const dist = path.join(root, 'dist');
/* https, so that the page is as trusted as in the app: pictures are named with the browser's hashing */
const ORIGIN = 'https://app.test';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

const policy = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security.csp;
const hash = (text) => "'sha256-" + crypto.createHash('sha256').update(text, 'utf8').digest('base64') + "'";

/* Tauri adds the hashes of a page's own scripts and styles to the policy. A browser then ignores
   'unsafe-inline', so nothing added while the app runs is allowed. */
function pagePolicy(html) {
  const inline = (re) => Array.from(html.replace(/\r\n/g, '\n').matchAll(re), (m) => m[1]);
  const scripts = inline(/<script(?![^>]*\bsrc=)(?![^>]*type="text\/x-wd-template")[^>]*>([\s\S]*?)<\/script>/g).map(hash);
  const styles = inline(/<style[^>]*>([\s\S]*?)<\/style>/g).map(hash);
  return policy.split(';').map((part) => {
    const text = part.trim();
    const add = text.startsWith('script-src') ? scripts : text.startsWith('style-src') ? styles : null;
    if (!add) return text;
    return text.replace(" 'unsafe-inline'", '') + ' ' + (add.length ? add : [hash('')]).join(' ');
  }).filter(Boolean).join('; ') + ';';
}

/* the desktop commands the shared stand-in does not cover */
function otherCommand(command, args, app) {
  if (command === 'open_link') {
    app.opened.push(args.url);
    if (app.failOpen) throw new Error('failed');
    return null;
  }
  if (command === 'list_libraries' || command === 'list_backups') return [];
  if (command === 'save_library' || command === 'delete_library') return null;
  if (command === 'save_text' || command === 'save_base64') return '/data/Exports/file';
  return undefined;
}

class App {
  constructor(page) {
    this.page = page;
    this.disk = null;
    this.problems = [];
    this.opened = [];
    this.failOpen = false;
    this.assistantProgram = null;
  }

  /** Runs a command of the assistant, or one that sets its scene (harness_…). Started when first used. */
  assistant(command, args) {
    if (!this.assistantProgram) this.assistantProgram = new Harness();
    return this.assistantProgram.send(command, args);
  }

  async prepare() {
    const page = this.page;
    await page.context().route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
      if (url.origin !== ORIGIN) {
        this.problems.push('outside request: ' + url.href);
        return route.abort();
      }
      const file = path.join(dist, decodeURIComponent(url.pathname));
      if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: 'Not found' });
      const body = fs.readFileSync(file);
      const headers = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' };
      if (path.extname(file) === '.html') headers['content-security-policy'] = pagePolicy(body.toString('utf8'));
      return route.fulfill({ status: 200, headers, body });
    });
    page.on('pageerror', (error) => this.problems.push('script error: ' + error.message));
    page.on('console', (message) => { if (message.type() === 'error') this.problems.push('console error: ' + message.text()); });
    await page.exposeFunction('__wdProblem', (text) => this.problems.push(text));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => window.__wdProblem('policy violation: ' + e.violatedDirective + ' ' + e.blockedURI));
    });
  }

  /** Desktop mode: `file` is the data file's contents, as an object. */
  async desktop(file) {
    if (!fs.existsSync(path.join(dist, 'Main.dc.html'))) throw new Error('Run "npm run build" before the browser tests.');
    this.disk = backend({ file: file ? JSON.stringify(file) : null });
    await this.page.exposeFunction('__wdCommand', async (command, args) => {
      try {
        if (ASSISTANT.test(command)) return await this.assistant(command, args);
        const other = otherCommand(command, args, this);
        if (other !== undefined) return { value: other };
        const value = await this.disk.invoke(command, args || {});
        if (command === 'read_image') return { bytes: Buffer.from(value).toString('base64') };
        return { value: value === undefined ? null : value };
      } catch (error) {
        return { error: String((error && error.message) || error) };
      }
    });
    await this.page.addInitScript(() => {
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => {
          const reply = await window.__wdCommand(command, args);
          if ('error' in reply) throw reply.error;
          if ('bytes' in reply) return Uint8Array.from(atob(reply.bytes), (c) => c.charCodeAt(0)).buffer;
          return reply.value;
        },
      };
    });
  }

  /** Browser mode: the data is kept by the page itself. */
  async browser(file) {
    await this.page.addInitScript((text) => {
      if (!window.sessionStorage.getItem('seeded')) {
        window.localStorage.setItem('dayplait-store-v1', text);
        window.sessionStorage.setItem('seeded', '1');
      }
    }, JSON.stringify(file));
  }

  async open(name) {
    await this.page.goto(ORIGIN + '/' + name);
    await this.page.locator('.app-shell').waitFor();
  }

  /** What the stand-in for the desktop currently has on disk. */
  saved() {
    return this.disk && this.disk.file ? JSON.parse(this.disk.file) : null;
  }
}

const test = base.test.extend({
  app: async ({ page }, use) => {
    const app = new App(page);
    await app.prepare();
    await use(app);
    app.assistantProgram?.stop();
    base.expect(app.problems, 'no policy violation, script error or outside request').toEqual([]);
  },
});

/** Invented data for the tests. Never use real data here. */
function sample(extra) {
  const now = new Date().toISOString();
  return data(Object.assign({
    tasks: [task(101, { title: 'Prepare the garden plan' })],
    notes: [
      { id: 'n1', title: 'Garden plan', tags: ['home'], task: 'TASK-101', pinned: false, body: '# Beds\n- tomatoes\n- [ ] order seeds\n\nSee [[Seed list]] and #TASK-101.\n', createdAt: now, updatedAt: now },
      { id: 'n2', title: 'Seed list', tags: [], task: '', pinned: false, body: '**basil**\n', createdAt: now, updatedAt: '2026-01-01T00:00:00.000Z' },
    ],
  }, extra));
}

module.exports = { test, expect: base.expect, sample, day, task };
