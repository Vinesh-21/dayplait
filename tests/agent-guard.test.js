// The agent host gate: key, level, page switches, restore points, activity record, recently deleted.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');
