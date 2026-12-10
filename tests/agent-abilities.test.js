// Each ability of the agent host against the app scripts and a stand-in backend.
const test = require('node:test');
const assert = require('node:assert/strict');
const { page, backend, storage, plain, day, data, task } = require('./helpers');
