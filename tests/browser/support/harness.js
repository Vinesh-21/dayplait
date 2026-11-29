// The assistant's desktop commands, answered by the real Rust code in a test program with pretend
// key storage and a pretend model service (src-tauri/assistant/examples/harness.rs).
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const root = path.join(__dirname, '..', '..', '..');
const program = process.env.DAYPLAIT_HARNESS
  || path.join(root, 'src-tauri', 'target', 'debug', 'examples', 'harness' + (process.platform === 'win32' ? '.exe' : ''));

/* which commands belong to the assistant */
const ASSISTANT = /^(?:assistant|setup|model|consent|network|certificate|voice|ollama|harness)_/;

class Harness {
  constructor() {
    if (!fs.existsSync(program)) throw new Error('Build the assistant\'s test program first: cargo build -p dayplait-assistant --example harness --manifest-path src-tauri/Cargo.toml (npm run test:browser does it)');
    this.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dayplait-harness-'));
    this.waiting = new Map();
    this.next = 1;
    this.process = spawn(program, [this.folder], { stdio: ['pipe', 'pipe', 'inherit'] });
    readline.createInterface({ input: this.process.stdout }).on('line', (line) => {
      const reply = JSON.parse(line);
      const call = this.waiting.get(reply.id);
      if (!call) return;
      this.waiting.delete(reply.id);
      call.resolve('error' in reply ? { error: reply.error } : { value: reply.value });
    });
    const ended = () => {
      for (const call of this.waiting.values()) call.reject(new Error('The assistant\'s test program stopped.'));
      this.waiting.clear();
    };
    this.process.on('exit', ended);
    this.process.on('error', ended);
  }

  /** Resolves to { value } or { error }, as the desktop command would answer. */
  send(command, args) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.process.stdin.write(JSON.stringify({ id, command, args: args || {} }) + '\n');
    });
  }

  stop() {
    this.process.kill();
    fs.rmSync(this.folder, { recursive: true, force: true });
  }
}

module.exports = { Harness, ASSISTANT };
