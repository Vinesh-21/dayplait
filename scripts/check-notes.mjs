#!/usr/bin/env node
// Checks that every note in a Dayplait data file is read and written back without any change:
//
//     node scripts/check-notes.mjs <path to dayplait-data.json or a JSON backup>
//
// It only reads the file. It writes nothing, sends nothing and prints counts and note ids,
// never titles or text.
import { readFileSync } from 'node:fs';
import { read, split, write } from '../note-editor/markdown.mjs';

const stop = (message) => { console.error(message); process.exit(2); };
const file = process.argv[2];
if (!file) stop('Usage: node scripts/check-notes.mjs <data file>');
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
  // the parser's message can quote the file, so only the kind of failure is shown
  stop(error instanceof SyntaxError ? 'That file is not valid JSON.' : 'That file could not be read (' + (error.code || 'unknown error') + ').');
}
if (!data || !Array.isArray(data.notes)) stop('That file holds no list of notes.');

let blocks = 0;
const different = [];
data.notes.forEach((note, index) => {
  const body = typeof note.body === 'string' ? note.body : '';
  try {
    const pieces = split(body);
    const list = read(body);
    const out = write(list, body);
    blocks += list.length;
    if (pieces.segments.map((s) => s.gap + s.raw).join('') + pieces.tail !== body || out.body !== body || out.fellBack.length) throw new Error('differs');
  } catch {
    different.push(String(note.id ?? 'note ' + (index + 1)));
  }
});

console.log(`Notes checked: ${data.notes.length}, blocks read: ${blocks}.`);
if (different.length) {
  console.log(`NOT identical: ${different.length}. Note ids: ${different.join(', ')}`);
  process.exit(1);
}
console.log('Every note is identical after reading and writing it back.');
