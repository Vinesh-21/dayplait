// The diagram description, layout, build, read, update and check (specs/005-agent-access, diagram.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');
