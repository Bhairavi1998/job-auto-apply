import path from 'path'

// In dev: process.env.PROJECT_ROOT is not set; resolve from cwd (web/)
// In packaged: electron/server.js sets PROJECT_ROOT to resources/app/
export const PROJECT_ROOT: string =
  process.env.PROJECT_ROOT || path.resolve(process.cwd(), '..')

export const SRC_ROOT = path.join(PROJECT_ROOT, 'src')
export const CONFIG_ROOT = path.join(PROJECT_ROOT, 'config')
export const DATA_ROOT = path.join(PROJECT_ROOT, 'data')
export const LOGS_ROOT = path.join(PROJECT_ROOT, 'logs')
export const OUTPUT_ROOT = path.join(PROJECT_ROOT, 'output')
