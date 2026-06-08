'use strict';

const path = require('path');

// In dev/CLI: resolve relative to the project root (one level up from src/).
// In the packaged Electron app: electron/server.js sets these env vars to
// writable directories under app.getPath('userData'), since the bundled app
// directory (inside app.asar) is read-only.
const PROJECT_ROOT = path.join(__dirname, '..');

const CONFIG_DIR = process.env.CONFIG_DIR || path.join(PROJECT_ROOT, 'config');
const DATA_DIR = process.env.DATA_DIR || path.join(PROJECT_ROOT, 'data');
const OUTPUT_DIR = process.env.OUTPUT_DIR || path.join(PROJECT_ROOT, 'output');
const LOGS_DIR = process.env.LOGS_DIR || path.join(PROJECT_ROOT, 'logs');

module.exports = { PROJECT_ROOT, CONFIG_DIR, DATA_DIR, OUTPUT_DIR, LOGS_DIR };
