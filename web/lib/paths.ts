import path from 'path'

// In dev: process.env.PROJECT_ROOT is not set; resolve from cwd (web/)
// In packaged: electron/server.js sets PROJECT_ROOT to resources/app/
export const PROJECT_ROOT: string =
  process.env.PROJECT_ROOT || path.resolve(process.cwd(), '..')

export const SRC_ROOT = path.join(PROJECT_ROOT, 'src')

// Config/data/logs/output are mutated at runtime (settings writes, scraping,
// resume generation). In packaged builds PROJECT_ROOT points inside the
// read-only app.asar, so electron/server.js redirects these to writable
// directories under app.getPath('userData') via env vars.
export const CONFIG_ROOT = process.env.CONFIG_DIR || path.join(PROJECT_ROOT, 'config')
export const DATA_ROOT = process.env.DATA_DIR || path.join(PROJECT_ROOT, 'data')
export const LOGS_ROOT = process.env.LOGS_DIR || path.join(PROJECT_ROOT, 'logs')
export const OUTPUT_ROOT = process.env.OUTPUT_DIR || path.join(PROJECT_ROOT, 'output')
