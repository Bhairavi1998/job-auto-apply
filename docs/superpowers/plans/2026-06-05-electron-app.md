# AutoApply Electron Desktop App — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wrap the existing Job Auto-Apply system in an Electron desktop app with a system tray icon, BrowserWindow, and full 8-screen Next.js dashboard that runs locally without VS Code.

**Architecture:** Electron main process spawns a Next.js server on port 3001 as a child process. BrowserWindow loads `localhost:3001`. Tray menu provides deep-link navigation via IPC. The Next.js API routes import existing `src/` automation modules via a `PROJECT_ROOT` env var resolved at startup. Packaged with `electron-builder` to a Windows `.exe` installer.

**Tech Stack:** Electron 30, Next.js 14 (App Router), TypeScript, Tailwind CSS 3, Recharts, @dnd-kit, next-themes, sonner, cmdk, better-sqlite3 (existing), electron-builder

**Specs:**
- Electron layer: `docs/superpowers/specs/2026-06-05-electron-app-design.md`
- Dashboard UI: `docs/superpowers/specs/2026-04-14-web-dashboard-design.md`
- Prior Next.js plan (scaffold reference): `docs/superpowers/plans/2026-04-14-web-dashboard.md`

---

## File Structure

```
Job_Auto_Apply/               ← project root (existing)
  electron/
    main.js                   ← Electron entry point
    preload.js                ← contextBridge IPC exposure
    window.js                 ← BrowserWindow lifecycle + position memory
    tray.js                   ← system tray icon + context menu
    server.js                 ← spawn/kill Next.js child process
  assets/
    icon.png                  ← 256×256 app icon
    tray-icon.png             ← 16×16 tray icon
    splash.html               ← standalone splash screen
  web/                        ← Next.js app
    package.json
    next.config.js            ← output: standalone + better-sqlite3 external
    tsconfig.json
    tailwind.config.ts
    postcss.config.js
    app/
      layout.tsx              ← root layout: sidebar + theme + IPC listener
      page.tsx                ← Dashboard
      jobs/page.tsx
      applications/page.tsx
      resume-tailor/page.tsx
      saved-resumes/page.tsx
      hiring-posts/page.tsx
      analytics/page.tsx
      settings/page.tsx
      logs/page.tsx           ← log viewer (opened by tray → View Logs)
      globals.css
      api/
        stats/route.ts
        jobs/route.ts
        jobs/[id]/route.ts
        jobs/scrape/route.ts
        applications/route.ts
        resume/generate/route.ts
        resumes/route.ts
        hiring-posts/route.ts
        hiring-posts/[id]/route.ts
        analytics/route.ts
        settings/profile/route.ts
        settings/keywords/route.ts
        answers/route.ts
    components/
      layout/
        Sidebar.tsx
        TitleBar.tsx           ← custom frameless title bar with IPC controls
        ContextPanel.tsx
        CommandPalette.tsx
      ui/
        StatCard.tsx
        StatusBadge.tsx
        DataTable.tsx
        EmptyState.tsx
        ConfirmModal.tsx
        Skeleton.tsx
    lib/
      db.ts                   ← imports tracker.js using PROJECT_ROOT
      paths.ts                ← resolves PROJECT_ROOT in dev vs packaged
      utils.ts
      types.ts
  package.json                ← MODIFIED: add electron scripts + devDeps
```

---

## Task 1: Root package.json — add Electron layer

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Add Electron devDependencies and scripts**

Open `package.json` and merge the following. Keep all existing scripts and dependencies intact — only add the new keys shown.

```json
{
  "main": "electron/main.js",
  "scripts": {
    "dev": "concurrently -n NEXT,ELECTRON -c cyan,magenta \"npm run web:dev\" \"npm run electron:dev\"",
    "web:dev": "cd web && npm run dev",
    "web:build": "cd web && npm run build",
    "electron:dev": "wait-on http://localhost:3001 && cross-env ELECTRON_DEV=true electron .",
    "build:app": "npm run web:build && electron-builder",
    "postinstall": "cd web && npm install"
  },
  "devDependencies": {
    "electron": "^30.0.0",
    "electron-builder": "^24.0.0",
    "concurrently": "^8.0.0",
    "wait-on": "^7.0.0",
    "cross-env": "^7.0.0"
  },
  "build": {
    "appId": "com.bhairavi.autoapply",
    "productName": "AutoApply",
    "directories": { "output": "dist" },
    "files": [
      "electron/**",
      "assets/**",
      "web/.next/standalone/**",
      "src/**",
      "config/**"
    ],
    "win": {
      "target": "nsis",
      "icon": "assets/icon.png"
    },
    "nsis": {
      "oneClick": false,
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true
    }
  }
}
```

- [ ] **Step 2: Install root devDependencies**

```bash
npm install --save-dev electron electron-builder concurrently wait-on cross-env
```

Expected: packages added to `node_modules/`, no errors.

- [ ] **Step 3: Create assets directory with placeholder icons**

```bash
mkdir assets
```

Create `assets/icon.png` — a 256×256 PNG. For now, use any placeholder image. (Replace before packaging.)
Create `assets/tray-icon.png` — a 16×16 PNG. Same placeholder.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json assets/
git commit -m "feat: add electron devDependencies and build config"
```

---

## Task 2: Electron main.js + preload.js

**Files:**
- Create: `electron/main.js`
- Create: `electron/preload.js`

- [ ] **Step 1: Create `electron/main.js`**

```js
const { app } = require('electron')
const { createWindow, showWindow } = require('./window')
const { createTray } = require('./tray')
const { startServer, stopServer } = require('./server')

const isDev = process.env.ELECTRON_DEV === 'true'
global.isQuitting = false

app.setName('AutoApply')

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
}

app.whenReady().then(async () => {
  if (!isDev) await startServer()
  await createWindow(isDev)
  createTray()

  app.on('activate', () => showWindow())
})

app.on('window-all-closed', (e) => {
  // Never quit on window close — minimize to tray instead
  e.preventDefault()
})

app.on('before-quit', () => {
  global.isQuitting = true
  stopServer()
})
```

- [ ] **Step 2: Create `electron/preload.js`**

```js
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),

  // Deep-link navigation from tray
  onNavigate: (callback) => {
    const handler = (_, url) => callback(url)
    ipcRenderer.on('navigate', handler)
    return () => ipcRenderer.removeListener('navigate', handler)
  },

  // Auto-start
  getAutoStart: () => ipcRenderer.invoke('autostart:get'),
  setAutoStart: (enable) => ipcRenderer.invoke('autostart:set', enable),

  // Platform detection
  isElectron: true,
})
```

- [ ] **Step 3: Commit**

```bash
git add electron/main.js electron/preload.js
git commit -m "feat: electron main process and preload IPC bridge"
```

---

## Task 3: electron/window.js — BrowserWindow lifecycle

**Files:**
- Create: `electron/window.js`

- [ ] **Step 1: Create `electron/window.js`**

```js
const { BrowserWindow, ipcMain, app } = require('electron')
const path = require('path')
const fs = require('fs')

function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    return { width: 1280, height: 800 }
  }
}

function saveState(win) {
  const b = win.getBounds()
  fs.writeFileSync(stateFile(), JSON.stringify(b))
}

let mainWindow = null

async function createWindow(isDev) {
  const state = loadState()

  mainWindow = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#111114',
    show: false,
    icon: path.join(__dirname, '../assets/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  })

  mainWindow.on('close', (e) => {
    if (!global.isQuitting) {
      e.preventDefault()
      saveState(mainWindow)
      mainWindow.hide()
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())

  ipcMain.removeAllListeners('window:minimize')
  ipcMain.removeAllListeners('window:maximize')
  ipcMain.removeAllListeners('window:close')
  ipcMain.removeAllListeners('autostart:get')
  ipcMain.removeAllListeners('autostart:set')

  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:maximize', () => {
    mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize()
  })
  ipcMain.on('window:close', () => {
    saveState(mainWindow)
    mainWindow?.hide()
  })
  ipcMain.handle('autostart:get', () => app.getLoginItemSettings().openAtLogin)
  ipcMain.handle('autostart:set', (_, enable) => {
    app.setLoginItemSettings({ openAtLogin: enable })
  })

  await mainWindow.loadURL('http://localhost:3001')
  return mainWindow
}

function getWindow() { return mainWindow }

function showWindow() {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

module.exports = { createWindow, getWindow, showWindow }
```

- [ ] **Step 2: Commit**

```bash
git add electron/window.js
git commit -m "feat: BrowserWindow with position memory and IPC handlers"
```

---

## Task 4: electron/tray.js — system tray + deep links

**Files:**
- Create: `electron/tray.js`

- [ ] **Step 1: Create `electron/tray.js`**

```js
const { Tray, Menu, app } = require('electron')
const path = require('path')
const { showWindow, getWindow } = require('./window')

let tray = null

function navigate(url) {
  showWindow()
  const win = getWindow()
  win?.webContents.send('navigate', url)
}

function createTray() {
  const iconPath = path.join(__dirname, '../assets/tray-icon.png')
  tray = new Tray(iconPath)
  tray.setToolTip('AutoApply')

  const menu = Menu.buildFromTemplate([
    { label: 'Open Dashboard', click: () => navigate('/') },
    { type: 'separator' },
    { label: 'Scrape Jobs',    click: () => navigate('/jobs?scrape=1') },
    { label: 'Apply to Jobs',  click: () => navigate('/applications') },
    { label: 'Tailor Resume',  click: () => navigate('/resume-tailor') },
    { type: 'separator' },
    { label: 'View Logs',      click: () => navigate('/logs') },
    { label: 'Settings',       click: () => navigate('/settings') },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        global.isQuitting = true
        app.quit()
      },
    },
  ])

  tray.setContextMenu(menu)
  tray.on('click', () => showWindow())
}

module.exports = { createTray }
```

- [ ] **Step 2: Commit**

```bash
git add electron/tray.js
git commit -m "feat: system tray with context menu and deep-link navigation"
```

---

## Task 5: electron/server.js + assets/splash.html

**Files:**
- Create: `electron/server.js`
- Create: `assets/splash.html`

- [ ] **Step 1: Create `electron/server.js`**

```js
const { spawn } = require('child_process')
const http = require('http')
const path = require('path')

let serverProcess = null

function startServer() {
  return new Promise((resolve, reject) => {
    const rp = process.resourcesPath
    const serverDir = path.join(rp, 'web/.next/standalone')
    const projectRoot = path.join(rp, 'app')

    serverProcess = spawn(process.execPath, ['server.js'], {
      cwd: serverDir,
      env: {
        ...process.env,
        PORT: '3001',
        PROJECT_ROOT: projectRoot,
        NODE_ENV: 'production',
      },
    })

    serverProcess.stdout.on('data', (d) => console.log('[next]', d.toString().trim()))
    serverProcess.stderr.on('data', (d) => console.error('[next]', d.toString().trim()))
    serverProcess.on('error', reject)

    const deadline = setTimeout(() => reject(new Error('Next.js server timed out after 30s')), 30000)

    const poll = setInterval(() => {
      http.get('http://localhost:3001/api/stats', (res) => {
        if (res.statusCode < 500) {
          clearInterval(poll)
          clearTimeout(deadline)
          resolve()
        }
      }).on('error', () => {})
    }, 500)
  })
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill('SIGTERM')
    serverProcess = null
  }
}

module.exports = { startServer, stopServer }
```

- [ ] **Step 2: Create `assets/splash.html`**

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #111114;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      font-family: -apple-system, system-ui, 'Segoe UI', sans-serif;
      color: #F0F0F2;
      user-select: none;
      -webkit-app-region: drag;
    }
    .logo {
      width: 56px; height: 56px;
      background: #7054C7;
      border-radius: 14px;
      display: flex; align-items: center; justify-content: center;
      font-size: 26px; font-weight: 700;
      margin-bottom: 16px;
    }
    h1 { font-size: 20px; font-weight: 600; margin-bottom: 28px; letter-spacing: -0.3px; }
    .bar { width: 200px; height: 3px; background: #2E2E35; border-radius: 2px; overflow: hidden; }
    .fill {
      height: 100%; background: #7054C7; border-radius: 2px;
      animation: load 5s ease-in-out forwards;
    }
    @keyframes load {
      0%  { width: 0% }
      40% { width: 60% }
      80% { width: 85% }
      100%{ width: 93% }
    }
    p { margin-top: 14px; font-size: 12px; color: #66666E; }
  </style>
</head>
<body>
  <div class="logo">A</div>
  <h1>AutoApply</h1>
  <div class="bar"><div class="fill"></div></div>
  <p>Starting up…</p>
</body>
</html>
```

- [ ] **Step 3: Update `electron/window.js` to show splash during startup**

Add a splash window that shows while the server boots. Prepend this function to `window.js` and call it from `main.js` before `createWindow`:

```js
// Add to electron/window.js

const { BrowserWindow: _BW } = require('electron') // already required at top

let splashWindow = null

function showSplash() {
  splashWindow = new BrowserWindow({
    width: 400, height: 300,
    frame: false, resizable: false, alwaysOnTop: true,
    transparent: false,
    backgroundColor: '#111114',
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  })
  splashWindow.loadFile(require('path').join(__dirname, '../assets/splash.html'))
}

function hideSplash() {
  splashWindow?.close()
  splashWindow = null
}

module.exports = { createWindow, getWindow, showWindow, showSplash, hideSplash }
```

Update `electron/main.js` to use the splash:

```js
// Replace the app.whenReady() block in main.js with:
app.whenReady().then(async () => {
  const { showSplash, hideSplash, createWindow } = require('./window')
  if (!isDev) {
    showSplash()
    await startServer()
    hideSplash()
  }
  await createWindow(isDev)
  createTray()
  app.on('activate', () => showWindow())
})
```

- [ ] **Step 4: Verify dev mode works**

```bash
npm run web:dev
# In a second terminal:
cross-env ELECTRON_DEV=true electron .
```

Expected: Electron window opens showing `localhost:3001` (Next.js not yet built — it will show the Next.js default page or 404 until web app is built in later tasks).

- [ ] **Step 5: Commit**

```bash
git add electron/server.js assets/splash.html electron/window.js electron/main.js
git commit -m "feat: Next.js server spawning, splash screen, and window updates"
```

---

## Task 6: web/ Next.js scaffold with Electron adaptations

**Files:**
- Create: `web/package.json`
- Create: `web/next.config.js`
- Create: `web/tsconfig.json`
- Create: `web/postcss.config.js`
- Create: `web/tailwind.config.ts`
- Create: `web/lib/paths.ts`
- Create: `web/app/globals.css`

> **Note:** This task adapts Task 1 from the prior plan (`2026-04-14-web-dashboard.md`). The key difference is `output: 'standalone'` in `next.config.js` and the `paths.ts` utility.

- [ ] **Step 1: Create `web/package.json`**

```json
{
  "name": "autoapply-web",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3001",
    "build": "next build",
    "start": "next start -p 3001"
  },
  "dependencies": {
    "next": "^14.2.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "next-themes": "^0.3.0",
    "better-sqlite3": "^11.5.0",
    "sonner": "^1.7.0",
    "cmdk": "^1.0.0",
    "recharts": "^2.12.0",
    "@dnd-kit/core": "^6.1.0",
    "@dnd-kit/sortable": "^8.0.0",
    "@dnd-kit/utilities": "^3.2.0",
    "mammoth": "^1.12.0",
    "lucide-react": "^0.460.0",
    "clsx": "^2.1.0",
    "tailwind-merge": "^2.3.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/node": "^20.0.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@types/better-sqlite3": "^7.6.0",
    "tailwindcss": "^3.4.0",
    "postcss": "^8.4.0",
    "autoprefixer": "^10.4.0",
    "jest": "^29.0.0",
    "@types/jest": "^29.0.0",
    "jest-environment-node": "^29.0.0",
    "ts-jest": "^29.0.0"
  }
}
```

- [ ] **Step 2: Create `web/next.config.js`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  webpack: (config) => {
    config.externals = [...(config.externals || []), 'better-sqlite3']
    return config
  },
}

module.exports = nextConfig
```

- [ ] **Step 3: Create `web/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "es2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create `web/postcss.config.js`**

```js
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } }
```

- [ ] **Step 5: Create `web/tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: 'var(--primary)', subtle: 'var(--primary-subtle)' },
        accent: {
          teal: 'var(--accent-teal)',
          orange: 'var(--accent-orange)',
          red: 'var(--accent-red)',
          green: 'var(--accent-green)',
        },
        bg: {
          page: 'var(--bg-page)',
          card: 'var(--bg-card)',
          elevated: 'var(--bg-elevated)',
        },
        border: 'var(--border)',
        text: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
}
export default config
```

- [ ] **Step 6: Create `web/lib/paths.ts`**

```ts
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
```

- [ ] **Step 7: Create `web/app/globals.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

:root {
  --primary: #7054C7;
  --primary-subtle: #F5F2FA;
  --accent-teal: #33BFA6;
  --accent-orange: #F29933;
  --accent-red: #E54D4D;
  --accent-green: #21B873;
  --bg-page: #F8F8F9;
  --bg-card: #FFFFFF;
  --bg-elevated: #F9F9FA;
  --border: #EDEDF0;
  --text-primary: #212126;
  --text-secondary: #808087;
  --text-muted: #A6A6AD;
}

.dark {
  --primary: #9B85E3;
  --primary-subtle: #2A2440;
  --accent-teal: #4DD9BE;
  --accent-orange: #FFB35C;
  --accent-red: #FF6B6B;
  --accent-green: #3DD994;
  --bg-page: #111114;
  --bg-card: #1C1C21;
  --bg-elevated: #252529;
  --border: #2E2E35;
  --text-primary: #F0F0F2;
  --text-secondary: #9999A1;
  --text-muted: #66666E;
}

* { border-color: var(--border); }
body { background: var(--bg-page); color: var(--text-primary); }
```

- [ ] **Step 8: Install web dependencies**

```bash
cd web && npm install
```

Expected: `node_modules/` created, no errors.

- [ ] **Step 9: Commit**

```bash
git add web/
git commit -m "feat: Next.js web app scaffold with Electron-adapted config"
```

---

## Task 7: web/lib/db.ts + web/lib/types.ts

**Files:**
- Create: `web/lib/db.ts`
- Create: `web/lib/types.ts`
- Create: `web/lib/utils.ts`

- [ ] **Step 1: Write failing test for `db.ts`**

Create `web/lib/__tests__/db.test.ts`:

```ts
import { getDb, getStats } from '../db'

describe('db bridge', () => {
  it('returns stats with numeric fields', () => {
    const stats = getStats()
    expect(typeof stats.total).toBe('number')
    expect(typeof stats.applied).toBe('number')
    expect(typeof stats.pending).toBe('number')
    expect(typeof stats.successRate).toBe('number')
  })
})
```

- [ ] **Step 2: Run test — expect failure**

```bash
cd web && npx jest lib/__tests__/db.test.ts
```

Expected: FAIL — `db` module not found.

- [ ] **Step 3: Create `web/lib/db.ts`**

```ts
import path from 'path'
import { DATA_ROOT, SRC_ROOT } from './paths'

// tracker.js is CommonJS — require at runtime to avoid Next.js bundling issues
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tracker = require(path.join(SRC_ROOT, 'tracker.js'))

export interface Stats {
  total: number
  applied: number
  pending: number
  successRate: number
  newToday: number
}

export interface Job {
  id: number
  job_id: string
  title: string
  company: string
  location: string
  job_url: string
  linkedin_url: string
  score: number
  matched_keywords: string
  easy_apply: number
  status: string
  date_posted: string | null
  date_found: string
  created_at: string
}

export interface Application {
  id: number
  job_id: number
  status: string
  resume_path: string | null
  screenshot_path: string | null
  error_message: string | null
  started_at: string | null
  submitted_at: string | null
}

export interface HiringPost {
  id: number
  post_id: string
  poster_name: string
  poster_headline: string
  location: string
  post_preview: string
  post_url: string
  date_found: string
  message_sent: string
  notes: string | null
}

export interface StoredAnswer {
  id: number
  question_hash: string
  question_text: string
  answer_text: string
  category: string | null
  times_used: number
  last_used: string
}

let _tracker: ReturnType<typeof tracker.createTracker> | null = null

function getTracker() {
  if (!_tracker) {
    const dbPath = path.join(DATA_ROOT, 'applications.db')
    _tracker = tracker.createTracker(dbPath)
  }
  return _tracker
}

export function getDb() {
  return getTracker()
}

export function getStats(): Stats {
  const t = getTracker()
  const raw = t.getStats()
  const applied = raw.applied ?? 0
  const total = raw.total ?? 0
  return {
    total,
    applied,
    pending: raw.pending ?? 0,
    successRate: total > 0 ? Math.round((applied / total) * 100) : 0,
    newToday: raw.newToday ?? 0,
  }
}

export function getAllJobs(filters?: { status?: string; search?: string; minScore?: number }): Job[] {
  const t = getTracker()
  let jobs: Job[] = t.getAllJobs ? t.getAllJobs() : []
  if (filters?.status && filters.status !== 'all') {
    jobs = jobs.filter((j: Job) => j.status === filters.status)
  }
  if (filters?.search) {
    const q = filters.search.toLowerCase()
    jobs = jobs.filter((j: Job) =>
      j.title.toLowerCase().includes(q) || j.company.toLowerCase().includes(q)
    )
  }
  if (filters?.minScore !== undefined) {
    jobs = jobs.filter((j: Job) => j.score >= (filters.minScore ?? 0))
  }
  return jobs
}

export function updateJob(id: number, data: Partial<Pick<Job, 'status'>>) {
  const t = getTracker()
  return t.updateJobStatus(id, data.status)
}

export function getApplications(): Array<Job & { application?: Application }> {
  const t = getTracker()
  return t.getApplicationsWithJobs ? t.getApplicationsWithJobs() : []
}

export function getHiringPosts(): HiringPost[] {
  const t = getTracker()
  return t.getPendingHiringPosts ? t.getPendingHiringPosts() : []
}

export function updateHiringPost(id: number, data: { message_sent?: string; notes?: string }) {
  const t = getTracker()
  return t.updateHiringPostStatus(id, data)
}

export function getStoredAnswers(): StoredAnswer[] {
  const t = getTracker()
  return t.getAllStoredAnswers ? t.getAllStoredAnswers() : []
}
```

- [ ] **Step 4: Run test — expect pass**

```bash
cd web && npx jest lib/__tests__/db.test.ts
```

Expected: PASS (requires `data/applications.db` to exist at project root).

- [ ] **Step 5: Create `web/lib/types.ts`**

Re-export types from db.ts for convenience:

```ts
export type { Stats, Job, Application, HiringPost, StoredAnswer } from './db'
```

- [ ] **Step 6: Create `web/lib/utils.ts`**

```ts
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function relativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays}d ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
  return `${Math.floor(diffDays / 30)}mo ago`
}

export function scoreColor(score: number): string {
  if (score >= 80) return 'text-accent-green'
  if (score >= 60) return 'text-accent-orange'
  return 'text-accent-red'
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    new: 'New',
    pending_review: 'Reviewing',
    applied: 'Applied',
    skipped: 'Skipped',
    error: 'Error',
    draft: 'Draft',
  }
  return map[status] ?? status
}
```

- [ ] **Step 7: Commit**

```bash
git add web/lib/
git commit -m "feat: db bridge, types, and utility helpers"
```

---

## Task 8: App layout shell — layout.tsx, TitleBar, Sidebar

**Files:**
- Create: `web/app/layout.tsx`
- Create: `web/components/layout/TitleBar.tsx`
- Create: `web/components/layout/Sidebar.tsx`

- [ ] **Step 1: Create `web/components/layout/TitleBar.tsx`**

```tsx
'use client'

import { Minus, Square, X } from 'lucide-react'

declare global {
  interface Window {
    electronAPI?: {
      minimize: () => void
      maximize: () => void
      close: () => void
      isElectron: boolean
      onNavigate: (cb: (url: string) => void) => () => void
      getAutoStart: () => Promise<boolean>
      setAutoStart: (v: boolean) => Promise<void>
    }
  }
}

export default function TitleBar() {
  if (typeof window === 'undefined' || !window.electronAPI) return null

  return (
    <div
      className="h-10 flex items-center justify-between px-4 bg-bg-card border-b border-border select-none shrink-0"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex items-center gap-2">
        <div className="w-5 h-5 rounded-md bg-primary flex items-center justify-center text-white text-xs font-bold">
          A
        </div>
        <span className="text-xs font-semibold text-text-primary">AutoApply</span>
      </div>
      <div
        className="flex items-center gap-1"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={() => window.electronAPI?.minimize()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-bg-elevated text-text-muted hover:text-text-primary transition-colors"
          title="Minimize"
        >
          <Minus size={12} />
        </button>
        <button
          onClick={() => window.electronAPI?.maximize()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-bg-elevated text-text-muted hover:text-text-primary transition-colors"
          title="Maximize"
        >
          <Square size={11} />
        </button>
        <button
          onClick={() => window.electronAPI?.close()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-accent-red/10 text-text-muted hover:text-accent-red transition-colors"
          title="Minimize to tray"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Create `web/components/layout/Sidebar.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Briefcase, CheckSquare, Megaphone,
  FileText, FolderOpen, BarChart2, Settings,
  ChevronLeft, ChevronRight, Moon, Sun
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useState } from 'react'
import { cn } from '@/lib/utils'

const NAV = [
  { group: 'MAIN', items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    group: 'JOB BOARD',
    items: [
      { href: '/jobs', label: 'Jobs', icon: Briefcase },
      { href: '/applications', label: 'Applications', icon: CheckSquare },
      { href: '/hiring-posts', label: 'Hiring Posts', icon: Megaphone },
    ],
  },
  {
    group: 'RESUME',
    items: [
      { href: '/resume-tailor', label: 'Resume Tailor', icon: FileText },
      { href: '/saved-resumes', label: 'Saved Resumes', icon: FolderOpen },
    ],
  },
  { group: 'INSIGHTS', items: [{ href: '/analytics', label: 'Analytics', icon: BarChart2 }] },
  { group: 'SYSTEM', items: [{ href: '/settings', label: 'Settings', icon: Settings }] },
]

export default function Sidebar() {
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      className={cn(
        'flex flex-col bg-bg-card border-r border-border shrink-0 transition-all duration-200',
        collapsed ? 'w-16' : 'w-56'
      )}
    >
      {/* Logo */}
      <div className="h-14 flex items-center px-4 border-b border-border gap-3">
        <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white font-bold text-sm shrink-0">
          A
        </div>
        {!collapsed && <span className="font-semibold text-text-primary text-sm">AutoApply</span>}
      </div>

      {/* Nav groups */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
        {NAV.map(({ group, items }) => (
          <div key={group}>
            {!collapsed && (
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider px-2 mb-1">
                {group}
              </p>
            )}
            {items.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || (href !== '/' && pathname.startsWith(href))
              return (
                <Link
                  key={href}
                  href={href}
                  title={collapsed ? label : undefined}
                  className={cn(
                    'flex items-center gap-3 px-2 py-2 rounded-lg text-sm transition-colors',
                    'relative group',
                    active
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-r" />
                  )}
                  <Icon size={16} className="shrink-0" />
                  {!collapsed && label}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Footer: dark mode + collapse */}
      <div className="border-t border-border p-2 space-y-1">
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-text-secondary hover:bg-bg-elevated hover:text-text-primary transition-colors"
          title="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          {!collapsed && (theme === 'dark' ? 'Light mode' : 'Dark mode')}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-text-secondary hover:bg-bg-elevated hover:text-text-primary transition-colors"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          {!collapsed && 'Collapse'}
        </button>
      </div>
    </aside>
  )
}
```

- [ ] **Step 3: Create `web/app/layout.tsx`**

```tsx
import type { Metadata } from 'next'
import { ThemeProvider } from 'next-themes'
import { Toaster } from 'sonner'
import Sidebar from '@/components/layout/Sidebar'
import TitleBar from '@/components/layout/TitleBar'
import './globals.css'

export const metadata: Metadata = {
  title: 'AutoApply',
  description: 'Job application automation dashboard',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <div className="flex flex-col h-screen overflow-hidden">
            <TitleBar />
            <div className="flex flex-1 overflow-hidden">
              <Sidebar />
              <main className="flex-1 overflow-y-auto bg-bg-page">
                {children}
              </main>
            </div>
          </div>
          <Toaster richColors position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  )
}
```

- [ ] **Step 4: Create IPC navigation listener**

Add this to a client component at `web/components/layout/IpcNavigator.tsx`:

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

export default function IpcNavigator() {
  const router = useRouter()

  useEffect(() => {
    const cleanup = window.electronAPI?.onNavigate((url) => {
      router.push(url)
    })
    return cleanup
  }, [router])

  return null
}
```

Import it in `layout.tsx` inside `<ThemeProvider>`:

```tsx
import IpcNavigator from '@/components/layout/IpcNavigator'
// Inside <ThemeProvider>:
<IpcNavigator />
```

- [ ] **Step 5: Commit**

```bash
git add web/app/layout.tsx web/components/
git commit -m "feat: app layout shell with sidebar, title bar, and IPC navigator"
```

---

## Task 9: Shared UI components

**Files:**
- Create: `web/components/ui/StatCard.tsx`
- Create: `web/components/ui/StatusBadge.tsx`
- Create: `web/components/ui/DataTable.tsx`
- Create: `web/components/ui/Skeleton.tsx`
- Create: `web/components/ui/EmptyState.tsx`

- [ ] **Step 1: Create `web/components/ui/StatusBadge.tsx`**

```tsx
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<string, string> = {
  new: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  pending_review: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  applied: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  skipped: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
  error: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  draft: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
}

const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  pending_review: 'Reviewing',
  applied: 'Applied',
  skipped: 'Skipped',
  error: 'Error',
  draft: 'Draft',
}

export default function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
        STATUS_STYLES[status] ?? 'bg-gray-100 text-gray-600'
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
```

- [ ] **Step 2: Create `web/components/ui/StatCard.tsx`**

```tsx
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StatCardProps {
  label: string
  value: string | number
  trend?: number
  icon?: React.ReactNode
  accent?: boolean
}

export default function StatCard({ label, value, trend, icon, accent }: StatCardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border p-5 transition-transform hover:-translate-y-0.5 hover:shadow-md',
        accent
          ? 'bg-primary text-white border-primary'
          : 'bg-bg-card border-border'
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <p className={cn('text-xs font-medium uppercase tracking-wide', accent ? 'text-white/70' : 'text-text-secondary')}>
          {label}
        </p>
        {icon && <div className={cn('opacity-60', accent && 'text-white')}>{icon}</div>}
      </div>
      <p className={cn('text-3xl font-bold', accent ? 'text-white' : 'text-text-primary')}>
        {value}
      </p>
      {trend !== undefined && (
        <div className={cn('flex items-center gap-1 mt-2 text-xs', accent ? 'text-white/70' : '')}>
          {trend > 0 ? (
            <TrendingUp size={12} className="text-accent-green" />
          ) : trend < 0 ? (
            <TrendingDown size={12} className="text-accent-red" />
          ) : (
            <Minus size={12} className="text-text-muted" />
          )}
          <span className={trend > 0 ? 'text-accent-green' : trend < 0 ? 'text-accent-red' : 'text-text-muted'}>
            {trend > 0 ? '+' : ''}{trend}% vs last week
          </span>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Create `web/components/ui/Skeleton.tsx`**

```tsx
import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn('animate-pulse rounded bg-bg-elevated', className)} />
  )
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-bg-card p-5">
      <Skeleton className="h-3 w-24 mb-3" />
      <Skeleton className="h-8 w-16 mb-2" />
      <Skeleton className="h-3 w-28" />
    </div>
  )
}

export function TableRowSkeleton({ cols = 5 }: { cols?: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <Skeleton className={`h-4 ${i === 0 ? 'w-8' : i === 1 ? 'w-40' : 'w-24'}`} />
        </td>
      ))}
    </tr>
  )
}
```

- [ ] **Step 4: Create `web/components/ui/EmptyState.tsx`**

```tsx
interface EmptyStateProps {
  title: string
  description: string
  action?: { label: string; onClick: () => void }
}

export default function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
        <span className="text-2xl">🔍</span>
      </div>
      <h3 className="text-base font-semibold text-text-primary mb-1">{title}</h3>
      <p className="text-sm text-text-secondary max-w-xs mb-4">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 5: Commit**

```bash
git add web/components/ui/
git commit -m "feat: shared UI components — StatCard, StatusBadge, Skeleton, EmptyState"
```

---

## Task 10: API routes — stats, jobs, applications

**Files:**
- Create: `web/app/api/stats/route.ts`
- Create: `web/app/api/jobs/route.ts`
- Create: `web/app/api/jobs/[id]/route.ts`
- Create: `web/app/api/jobs/scrape/route.ts`
- Create: `web/app/api/applications/route.ts`

- [ ] **Step 1: Write failing test for stats route**

Create `web/app/api/__tests__/stats.test.ts`:

```ts
import { GET } from '../stats/route'
import { NextRequest } from 'next/server'

describe('GET /api/stats', () => {
  it('returns stats object with required fields', async () => {
    const req = new NextRequest('http://localhost/api/stats')
    const res = await GET(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('total')
    expect(body).toHaveProperty('applied')
    expect(body).toHaveProperty('pending')
    expect(body).toHaveProperty('successRate')
  })
})
```

- [ ] **Step 2: Create `web/app/api/stats/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getStats } from '@/lib/db'

export async function GET() {
  try {
    const stats = getStats()
    return NextResponse.json(stats)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 3: Run stats test**

```bash
cd web && npx jest app/api/__tests__/stats.test.ts
```

Expected: PASS.

- [ ] **Step 4: Create `web/app/api/jobs/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import { getAllJobs } from '@/lib/db'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status') ?? undefined
    const search = searchParams.get('search') ?? undefined
    const minScore = searchParams.get('minScore') ? Number(searchParams.get('minScore')) : undefined
    const jobs = getAllJobs({ status, search, minScore })
    return NextResponse.json(jobs)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 5: Create `web/app/api/jobs/[id]/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import { updateJob } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json()
    updateJob(Number(params.id), body)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 6: Create `web/app/api/jobs/scrape/route.ts`**

```ts
import { NextResponse } from 'next/server'
import path from 'path'
import { SRC_ROOT } from '@/lib/paths'

export async function POST() {
  try {
    // Import scraper at runtime — it uses Playwright which must not be bundled
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { scrapeAll } = require(path.join(SRC_ROOT, 'scraper.js'))
    // Run async — respond immediately, results update DB
    scrapeAll().catch(console.error)
    return NextResponse.json({ ok: true, message: 'Scrape started' })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 7: Create `web/app/api/applications/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getApplications } from '@/lib/db'

export async function GET() {
  try {
    const data = getApplications()
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 8: Commit**

```bash
git add web/app/api/
git commit -m "feat: stats, jobs, and applications API routes"
```

---

## Task 11: Dashboard page

**Files:**
- Create: `web/app/page.tsx`

- [ ] **Step 1: Create `web/app/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { Briefcase, CheckCircle, Clock, TrendingUp } from 'lucide-react'
import StatCard from '@/components/ui/StatCard'
import { StatCardSkeleton } from '@/components/ui/Skeleton'
import type { Stats } from '@/lib/types'

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((d) => { setStats(d); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">{greeting}, Bhairavi!</h1>
        <p className="text-sm text-text-secondary mt-1">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard label="Total Jobs Found" value={stats?.total ?? 0} icon={<Briefcase size={16} />} accent />
            <StatCard label="Applied" value={stats?.applied ?? 0} icon={<CheckCircle size={16} />} />
            <StatCard label="Pending Review" value={stats?.pending ?? 0} icon={<Clock size={16} />} />
            <StatCard
              label="Success Rate"
              value={`${stats?.successRate ?? 0}%`}
              icon={<TrendingUp size={16} />}
            />
          </>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Scrape Jobs', href: '/jobs?scrape=1', desc: 'Find new opportunities' },
          { label: 'Apply to Jobs', href: '/applications', desc: 'Review pending applications' },
          { label: 'Tailor Resume', href: '/resume-tailor', desc: 'Customize for a role' },
        ].map(({ label, href, desc }) => (
          <a
            key={href}
            href={href}
            className="rounded-xl border border-border bg-bg-card p-5 hover:border-primary/40 hover:shadow-sm transition-all group"
          >
            <p className="font-semibold text-text-primary group-hover:text-primary transition-colors">{label}</p>
            <p className="text-sm text-text-secondary mt-1">{desc}</p>
          </a>
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Start the dev server and verify the Dashboard loads**

```bash
cd web && npm run dev
```

Open `http://localhost:3001` in a browser. Expected: sidebar shows, stat cards render (with real data or skeletons if DB is empty).

- [ ] **Step 3: Commit**

```bash
git add web/app/page.tsx
git commit -m "feat: dashboard page with stat cards and quick actions"
```

---

## Task 12: Jobs Board page

**Files:**
- Create: `web/app/jobs/page.tsx`

- [ ] **Step 1: Create `web/app/jobs/page.tsx`**

```tsx
'use client'

import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import { TableRowSkeleton } from '@/components/ui/Skeleton'
import { relativeTime, scoreColor, cn } from '@/lib/utils'
import type { Job } from '@/lib/types'

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [scraping, setScraping] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const searchParams = useSearchParams()

  const fetchJobs = useCallback(() => {
    const params = new URLSearchParams()
    if (statusFilter !== 'all') params.set('status', statusFilter)
    if (search) params.set('search', search)
    fetch(`/api/jobs?${params}`)
      .then((r) => r.json())
      .then((d) => { setJobs(Array.isArray(d) ? d : []); setLoading(false) })
  }, [statusFilter, search])

  useEffect(() => { fetchJobs() }, [fetchJobs])

  // Auto-trigger scrape if navigated via tray with ?scrape=1
  useEffect(() => {
    if (searchParams.get('scrape') === '1') handleScrape()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleScrape() {
    setScraping(true)
    toast.info('Scraping jobs…')
    const res = await fetch('/api/jobs/scrape', { method: 'POST' })
    if (res.ok) {
      toast.success('Scrape started — jobs will appear shortly')
      setTimeout(() => { fetchJobs(); setScraping(false) }, 5000)
    } else {
      toast.error('Scrape failed')
      setScraping(false)
    }
  }

  async function updateStatus(id: number, status: string) {
    await fetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status } : j)))
    toast.success('Status updated')
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-text-primary">Jobs</h1>
          <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">
            {jobs.length}
          </span>
        </div>
        <button
          onClick={handleScrape}
          disabled={scraping}
          className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {scraping ? 'Scraping…' : 'Scrape Now'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4">
        <input
          type="text"
          placeholder="Search by title or company…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary"
        >
          {['all', 'new', 'pending_review', 'applied', 'skipped', 'error'].map((s) => (
            <option key={s} value={s}>{s === 'all' ? 'All statuses' : s}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-bg-elevated border-b border-border">
            <tr>
              {['Score', 'Title', 'Company', 'Location', 'Status', 'Found', ''].map((h) => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => <TableRowSkeleton key={i} cols={7} />)
            ) : jobs.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title="No jobs found"
                    description="Run a scrape to find new opportunities"
                    action={{ label: 'Scrape Now', onClick: handleScrape }}
                  />
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr key={job.id} className="border-b border-border hover:bg-bg-elevated transition-colors">
                  <td className="px-4 py-3">
                    <span className={cn('font-semibold', scoreColor(job.score))}>{job.score}</span>
                  </td>
                  <td className="px-4 py-3">
                    <a href={job.job_url} target="_blank" rel="noreferrer"
                      className="font-medium text-text-primary hover:text-primary">{job.title}</a>
                  </td>
                  <td className="px-4 py-3 text-text-secondary">{job.company}</td>
                  <td className="px-4 py-3 text-text-secondary">{job.location}</td>
                  <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                  <td className="px-4 py-3 text-text-muted">{relativeTime(job.date_found)}</td>
                  <td className="px-4 py-3">
                    <select
                      value={job.status}
                      onChange={(e) => updateStatus(job.id, e.target.value)}
                      className="text-xs bg-transparent border border-border rounded px-1 py-0.5 text-text-secondary"
                    >
                      {['new', 'pending_review', 'applied', 'skipped'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add web/app/jobs/
git commit -m "feat: jobs board page with scrape trigger and status updates"
```

---

## Task 13: Applications page (Kanban)

**Files:**
- Create: `web/app/applications/page.tsx`

- [ ] **Step 1: Create `web/app/applications/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import StatusBadge from '@/components/ui/StatusBadge'
import { Skeleton } from '@/components/ui/Skeleton'
import { relativeTime, scoreColor, cn } from '@/lib/utils'

const COLUMNS = [
  { id: 'new', label: 'New' },
  { id: 'pending_review', label: 'Reviewing' },
  { id: 'applied', label: 'Applied' },
  { id: 'skipped', label: 'Skipped' },
  { id: 'error', label: 'Error' },
]

interface JobWithApp {
  id: number
  title: string
  company: string
  score: number
  status: string
  date_found: string
  matched_keywords: string
}

export default function ApplicationsPage() {
  const [jobs, setJobs] = useState<JobWithApp[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'kanban' | 'table'>('kanban')

  useEffect(() => {
    fetch('/api/jobs')
      .then((r) => r.json())
      .then((d) => { setJobs(Array.isArray(d) ? d : []); setLoading(false) })
  }, [])

  async function moveCard(id: number, newStatus: string) {
    setJobs((prev) => prev.map((j) => j.id === id ? { ...j, status: newStatus } : j))
    await fetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
  }

  const byStatus = (status: string) => jobs.filter((j) => j.status === status)

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-text-primary">Applications</h1>
          <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">{jobs.length}</span>
        </div>
        <div className="flex gap-1 bg-bg-elevated rounded-lg p-1">
          {(['kanban', 'table'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                'px-3 py-1 rounded text-sm font-medium transition-colors capitalize',
                view === v ? 'bg-bg-card text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4 flex-1 min-h-0">
          {COLUMNS.map((col) => (
            <div
              key={col.id}
              className="w-64 shrink-0 flex flex-col"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = Number(e.dataTransfer.getData('jobId'))
                if (id) moveCard(id, col.id)
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wide">{col.label}</span>
                <span className="text-xs text-text-muted">{byStatus(col.id).length}</span>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {loading
                  ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
                  : byStatus(col.id).map((job) => (
                    <div
                      key={job.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('jobId', String(job.id))}
                      className="bg-bg-card border border-border rounded-xl p-3 cursor-grab active:cursor-grabbing hover:border-primary/40 transition-colors"
                    >
                      <p className="font-medium text-sm text-text-primary leading-tight">{job.title}</p>
                      <p className="text-xs text-text-secondary mt-0.5">{job.company}</p>
                      <div className="flex items-center justify-between mt-2">
                        <span className={cn('text-xs font-semibold', scoreColor(job.score))}>{job.score}</span>
                        <span className="text-xs text-text-muted">{relativeTime(job.date_found)}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-bg-card overflow-hidden flex-1">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated border-b border-border">
              <tr>
                {['Score', 'Title', 'Company', 'Status', 'Found'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b border-border hover:bg-bg-elevated">
                  <td className="px-4 py-3"><span className={cn('font-semibold', scoreColor(job.score))}>{job.score}</span></td>
                  <td className="px-4 py-3 font-medium text-text-primary">{job.title}</td>
                  <td className="px-4 py-3 text-text-secondary">{job.company}</td>
                  <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                  <td className="px-4 py-3 text-text-muted">{relativeTime(job.date_found)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add web/app/applications/
git commit -m "feat: applications page with Kanban (drag-and-drop) and table views"
```

---

## Task 14: Resume Tailor page + API

**Files:**
- Create: `web/app/api/resume/generate/route.ts`
- Create: `web/app/resume-tailor/page.tsx`

- [ ] **Step 1: Create `web/app/api/resume/generate/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import { SRC_ROOT } from '@/lib/paths'

export async function POST(req: NextRequest) {
  try {
    const { jobId, jobDescription, company, title, mode } = await req.json()
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { tailorResume } = require(path.join(SRC_ROOT, 'resume-tailor.js'))
    const result = await tailorResume({ jobId, jobDescription, company, title, mode: mode ?? 'auto' })
    return NextResponse.json({ ok: true, outputPath: result.outputPath, atsScore: result.atsScore ?? null })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 2: Create `web/app/resume-tailor/page.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { toast } from 'sonner'

export default function ResumeTailorPage() {
  const [jd, setJd] = useState('')
  const [company, setCompany] = useState('')
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ outputPath: string; atsScore: number | null } | null>(null)

  async function handleGenerate() {
    if (!jd.trim()) { toast.error('Paste a job description first'); return }
    setLoading(true)
    setResult(null)
    try {
      const res = await fetch('/api/resume/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobDescription: jd, company, title }),
      })
      const data = await res.json()
      if (res.ok) {
        setResult(data)
        toast.success('Resume generated!')
      } else {
        toast.error(data.error ?? 'Generation failed')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Resume Tailor</h1>
      <div className="flex gap-6 flex-1 min-h-0">
        {/* Left — input */}
        <div className="w-1/2 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Company</label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Google"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Job Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. UX Designer"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
          <div className="flex-1 flex flex-col">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Job Description</label>
            <textarea
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder="Paste the full job description here…"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 font-mono"
            />
          </div>
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="w-full py-3 bg-primary text-white rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Generating…' : 'Generate Tailored Resume'}
          </button>
        </div>

        {/* Right — result */}
        <div className="w-1/2 rounded-xl border border-border bg-bg-card p-5">
          {result ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-text-primary">Resume Ready</h2>
                {result.atsScore && (
                  <span className="text-sm font-bold text-accent-green">ATS: {result.atsScore}%</span>
                )}
              </div>
              <p className="text-sm text-text-secondary break-all">{result.outputPath}</p>
              <a
                href={`/api/resumes/${encodeURIComponent(result.outputPath.split(/[\\/]/).pop() ?? '')}`}
                download
                className="inline-block px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                Download DOCX
              </a>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-text-muted text-sm">
              Generated resume will appear here
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add web/app/resume-tailor/ web/app/api/resume/
git commit -m "feat: resume tailor page with split-panel UI and generate API"
```

---

## Task 15: Remaining pages + API routes

**Files:**
- Create: `web/app/api/resumes/route.ts`
- Create: `web/app/api/hiring-posts/route.ts`
- Create: `web/app/api/hiring-posts/[id]/route.ts`
- Create: `web/app/api/analytics/route.ts`
- Create: `web/app/saved-resumes/page.tsx`
- Create: `web/app/hiring-posts/page.tsx`
- Create: `web/app/analytics/page.tsx`

- [ ] **Step 1: Create `web/app/api/resumes/route.ts`**

```ts
import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { OUTPUT_ROOT } from '@/lib/paths'

export async function GET() {
  try {
    const dir = path.join(OUTPUT_ROOT, 'resumes')
    if (!fs.existsSync(dir)) return NextResponse.json([])
    const files = fs.readdirSync(dir)
      .filter((f) => f.endsWith('.docx') || f.endsWith('.pdf'))
      .map((f) => {
        const stat = fs.statSync(path.join(dir, f))
        return { name: f, size: stat.size, modified: stat.mtime.toISOString() }
      })
      .sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime())
    return NextResponse.json(files)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 2: Create `web/app/api/hiring-posts/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getHiringPosts } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getHiringPosts())
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 3: Create `web/app/api/hiring-posts/[id]/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import { updateHiringPost } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json()
    updateHiringPost(Number(params.id), body)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 4: Create `web/app/api/analytics/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getAllJobs } from '@/lib/db'

export async function GET() {
  try {
    const jobs = getAllJobs()
    const byStatus = jobs.reduce((acc: Record<string, number>, j) => {
      acc[j.status] = (acc[j.status] ?? 0) + 1
      return acc
    }, {})
    const byCompany = jobs.reduce((acc: Record<string, number>, j) => {
      acc[j.company] = (acc[j.company] ?? 0) + 1
      return acc
    }, {})
    const topCompanies = Object.entries(byCompany)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }))
    const scoreDistribution = [0, 20, 40, 60, 80].map((min) => ({
      range: `${min}–${min + 19}`,
      count: jobs.filter((j) => j.score >= min && j.score < min + 20).length,
    }))
    return NextResponse.json({ byStatus, topCompanies, scoreDistribution, total: jobs.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 5: Create `web/app/saved-resumes/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { relativeTime } from '@/lib/utils'
import { useRouter } from 'next/navigation'

interface ResumeFile { name: string; size: number; modified: string }

export default function SavedResumesPage() {
  const [resumes, setResumes] = useState<ResumeFile[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    fetch('/api/resumes').then((r) => r.json()).then((d) => { setResumes(d); setLoading(false) })
  }, [])

  if (loading) return (
    <div className="p-6 grid grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
    </div>
  )

  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-4">
        <h1 className="text-lg font-semibold text-text-primary">Saved Resumes</h1>
        <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">{resumes.length}</span>
      </div>
      {resumes.length === 0 ? (
        <EmptyState
          title="No resumes yet"
          description="Generate a tailored resume from the Resume Tailor page"
          action={{ label: 'Go to Resume Tailor', onClick: () => router.push('/resume-tailor') }}
        />
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {resumes.map((r) => (
            <div key={r.name} className="bg-bg-card border border-border rounded-xl p-4 hover:border-primary/40 transition-colors group">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <FileText size={18} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">{r.name}</p>
                  <p className="text-xs text-text-muted mt-0.5">{relativeTime(r.modified)}</p>
                </div>
              </div>
              <a
                href={`/api/resumes/${encodeURIComponent(r.name)}`}
                download
                className="mt-3 w-full flex items-center justify-center gap-2 py-1.5 rounded-lg border border-border text-xs font-medium text-text-secondary hover:text-primary hover:border-primary/40 transition-colors"
              >
                <Download size={12} /> Download
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 6: Create `web/app/hiring-posts/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import EmptyState from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { relativeTime } from '@/lib/utils'
import type { HiringPost } from '@/lib/types'

export default function HiringPostsPage() {
  const [posts, setPosts] = useState<HiringPost[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/hiring-posts').then((r) => r.json()).then((d) => { setPosts(Array.isArray(d) ? d : []); setLoading(false) })
  }, [])

  async function markReplied(id: number) {
    await fetch(`/api/hiring-posts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_sent: 'Yes' }),
    })
    setPosts((prev) => prev.map((p) => p.id === id ? { ...p, message_sent: 'Yes' } : p))
    toast.success('Marked as replied')
  }

  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Hiring Posts</h1>
      {loading ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
      ) : posts.length === 0 ? (
        <EmptyState title="No hiring posts" description="Scrape hiring posts from the Jobs page" />
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <div key={post.id} className="bg-bg-card border border-border rounded-xl p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-text-primary">{post.poster_name}</p>
                  <p className="text-xs text-text-secondary">{post.poster_headline}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${post.message_sent === 'Yes' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'}`}>
                  {post.message_sent === 'Yes' ? 'Replied' : 'Pending'}
                </span>
              </div>
              <p className="text-sm text-text-secondary mt-2 line-clamp-2">{post.post_preview}</p>
              <div className="flex items-center gap-3 mt-3">
                <span className="text-xs text-text-muted">{relativeTime(post.date_found)}</span>
                <a href={post.post_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">View Post</a>
                {post.message_sent !== 'Yes' && (
                  <button onClick={() => markReplied(post.id)} className="text-xs text-accent-green hover:underline">
                    Mark Replied
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 7: Create `web/app/analytics/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { Skeleton } from '@/components/ui/Skeleton'

interface AnalyticsData {
  byStatus: Record<string, number>
  topCompanies: { name: string; count: number }[]
  scoreDistribution: { range: string; count: number }[]
  total: number
}

const STATUS_COLORS: Record<string, string> = {
  new: '#3B82F6', pending_review: '#F29933', applied: '#21B873', skipped: '#9999A1', error: '#E54D4D',
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/analytics').then((r) => r.json()).then((d) => { setData(d); setLoading(false) })
  }, [])

  if (loading) return (
    <div className="p-6 space-y-4">
      <Skeleton className="h-8 w-40" />
      <div className="grid grid-cols-2 gap-4">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}</div>
    </div>
  )

  const statusData = Object.entries(data?.byStatus ?? {}).map(([name, count]) => ({ name, count }))

  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold text-text-primary mb-6">Analytics</h1>
      <div className="grid grid-cols-2 gap-6">
        {/* Status breakdown */}
        <div className="bg-bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Jobs by Status</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={statusData}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {statusData.map((entry) => (
                  <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#7054C7'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Top companies */}
        <div className="bg-bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Top Companies</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data?.topCompanies ?? []} layout="vertical">
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={100} />
              <Tooltip />
              <Bar dataKey="count" fill="#7054C7" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Score distribution */}
        <div className="bg-bg-card border border-border rounded-xl p-5 col-span-2">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Score Distribution</h2>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={data?.scoreDistribution ?? []}>
              <XAxis dataKey="range" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#33BFA6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 8: Commit**

```bash
git add web/app/saved-resumes/ web/app/hiring-posts/ web/app/analytics/ web/app/api/
git commit -m "feat: saved resumes, hiring posts, analytics pages and their API routes"
```

---

## Task 16: Settings page + settings API routes

**Files:**
- Create: `web/app/api/settings/profile/route.ts`
- Create: `web/app/api/settings/keywords/route.ts`
- Create: `web/app/api/answers/route.ts`
- Create: `web/app/settings/page.tsx`

- [ ] **Step 1: Create `web/app/api/settings/profile/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { CONFIG_ROOT } from '@/lib/paths'

const PROFILE_PATH = path.join(CONFIG_ROOT, 'profile.json')

export async function GET() {
  try {
    const data = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'))
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json()
    fs.writeFileSync(PROFILE_PATH, JSON.stringify(body, null, 2))
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 2: Create `web/app/api/settings/keywords/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { CONFIG_ROOT } from '@/lib/paths'

const KW_PATH = path.join(CONFIG_ROOT, 'keywords.json')

export async function GET() {
  try {
    return NextResponse.json(JSON.parse(fs.readFileSync(KW_PATH, 'utf8')))
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    fs.writeFileSync(KW_PATH, JSON.stringify(await req.json(), null, 2))
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 3: Create `web/app/api/answers/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getStoredAnswers } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getStoredAnswers())
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 4: Create `web/app/settings/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

const TABS = ['Profile', 'Keywords', 'API Keys', 'Scheduler', 'Answers'] as const
type Tab = typeof TABS[number]

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>('Profile')
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [keywords, setKeywords] = useState<Record<string, unknown> | null>(null)
  const [autoStart, setAutoStart] = useState(false)

  useEffect(() => {
    fetch('/api/settings/profile').then((r) => r.json()).then(setProfile)
    fetch('/api/settings/keywords').then((r) => r.json()).then(setKeywords)
    window.electronAPI?.getAutoStart().then(setAutoStart)
  }, [])

  async function saveProfile() {
    const res = await fetch('/api/settings/profile', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    })
    res.ok ? toast.success('Profile saved') : toast.error('Save failed')
  }

  async function saveKeywords() {
    const res = await fetch('/api/settings/keywords', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(keywords),
    })
    res.ok ? toast.success('Keywords saved') : toast.error('Save failed')
  }

  async function toggleAutoStart(v: boolean) {
    setAutoStart(v)
    await window.electronAPI?.setAutoStart(v)
    toast.success(v ? 'Auto-start enabled' : 'Auto-start disabled')
  }

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Settings</h1>
      {/* Tabs */}
      <div className="flex gap-1 bg-bg-elevated rounded-lg p-1 mb-6 w-fit">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 rounded text-sm font-medium transition-colors ${tab === t ? 'bg-bg-card text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Profile' && profile && (
        <div className="space-y-4">
          {['firstName', 'lastName', 'email', 'phone', 'linkedin', 'portfolio'].map((key) => (
            <div key={key}>
              <label className="text-xs font-medium text-text-secondary block mb-1 capitalize">{key}</label>
              <input
                value={String((profile as Record<string,unknown>)[key] ?? '')}
                onChange={(e) => setProfile({ ...profile, [key]: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          ))}
          <button onClick={saveProfile} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90">
            Save Profile
          </button>
        </div>
      )}

      {tab === 'Keywords' && keywords && (
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-text-secondary block mb-1">Search Terms (one per line)</label>
            <textarea
              value={((keywords as Record<string,unknown>).searchTerms as string[] ?? []).join('\n')}
              onChange={(e) => setKeywords({ ...keywords, searchTerms: e.target.value.split('\n').filter(Boolean) })}
              rows={6}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary font-mono resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <button onClick={saveKeywords} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90">
            Save Keywords
          </button>
        </div>
      )}

      {tab === 'Scheduler' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 rounded-xl border border-border bg-bg-card">
            <div>
              <p className="text-sm font-medium text-text-primary">Auto-start with Windows</p>
              <p className="text-xs text-text-secondary mt-0.5">Launch AutoApply when you log in</p>
            </div>
            <button
              onClick={() => toggleAutoStart(!autoStart)}
              className={`w-11 h-6 rounded-full transition-colors relative ${autoStart ? 'bg-primary' : 'bg-bg-elevated'}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${autoStart ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>
        </div>
      )}

      {tab === 'API Keys' && (
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">API keys are stored in the <code className="text-xs bg-bg-elevated px-1 rounded">.env</code> file at the project root. Edit it directly to update keys.</p>
        </div>
      )}

      {tab === 'Answers' && (
        <AnswersTab />
      )}
    </div>
  )
}

function AnswersTab() {
  const [answers, setAnswers] = useState<Array<{ id: number; question_text: string; answer_text: string; times_used: number }>>([])
  useEffect(() => {
    fetch('/api/answers').then((r) => r.json()).then((d) => setAnswers(Array.isArray(d) ? d : []))
  }, [])
  return (
    <div className="space-y-2">
      {answers.map((a) => (
        <div key={a.id} className="bg-bg-card border border-border rounded-xl p-4">
          <p className="text-xs font-medium text-text-secondary mb-1">{a.question_text}</p>
          <p className="text-sm text-text-primary">{a.answer_text}</p>
          <p className="text-xs text-text-muted mt-1">Used {a.times_used} times</p>
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 5: Commit**

```bash
git add web/app/settings/ web/app/api/settings/ web/app/api/answers/
git commit -m "feat: settings page (profile, keywords, auto-start, answers) + settings API"
```

---

## Task 17: Log viewer page

**Files:**
- Create: `web/app/logs/page.tsx`
- Create: `web/app/api/logs/route.ts`

- [ ] **Step 1: Create `web/app/api/logs/route.ts`**

```ts
import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { LOGS_ROOT } from '@/lib/paths'

export async function GET() {
  try {
    const logPath = path.join(LOGS_ROOT, 'scrape.log')
    if (!fs.existsSync(logPath)) return NextResponse.json({ lines: [] })
    const content = fs.readFileSync(logPath, 'utf8')
    const lines = content.split('\n').filter(Boolean).slice(-200)
    return NextResponse.json({ lines })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 2: Create `web/app/logs/page.tsx`**

```tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Trash2 } from 'lucide-react'

export default function LogsPage() {
  const [lines, setLines] = useState<string[]>([])
  const [autoRefresh, setAutoRefresh] = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)

  function fetchLogs() {
    fetch('/api/logs').then((r) => r.json()).then((d) => {
      setLines(d.lines ?? [])
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    })
  }

  useEffect(() => {
    fetchLogs()
    if (!autoRefresh) return
    const id = setInterval(fetchLogs, 3000)
    return () => clearInterval(id)
  }, [autoRefresh])

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 shrink-0">
        <h1 className="text-lg font-semibold text-text-primary">Scrape Log</h1>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-primary"
            />
            Auto-refresh
          </label>
          <button onClick={fetchLogs} className="p-2 rounded-lg hover:bg-bg-elevated text-text-secondary">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>
      <div className="flex-1 bg-bg-card border border-border rounded-xl overflow-y-auto p-4 font-mono text-xs text-text-secondary leading-relaxed">
        {lines.length === 0 ? (
          <p className="text-text-muted">No log entries yet.</p>
        ) : (
          lines.map((line, i) => (
            <div key={i} className={line.includes('ERROR') || line.includes('error') ? 'text-accent-red' : line.includes('✓') || line.includes('found') ? 'text-accent-green' : ''}>
              {line}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add web/app/logs/ web/app/api/logs/
git commit -m "feat: log viewer page with auto-refresh"
```

---

## Task 18: End-to-end dev verification

- [ ] **Step 1: Start the full dev environment**

```bash
npm run dev
```

Expected: Two processes start in parallel — `[NEXT]` on port 3001 and `[ELECTRON]` waiting for port 3001 then launching.

- [ ] **Step 2: Verify each screen loads without errors**

In the Electron window, navigate to each route and confirm no console errors:
- `/` — Dashboard: stat cards visible
- `/jobs` — Jobs table renders (empty state OK if DB has no data)
- `/applications` — Kanban columns render
- `/resume-tailor` — Split panel renders
- `/saved-resumes` — Grid or empty state
- `/hiring-posts` — Cards or empty state
- `/analytics` — Charts render (may be empty)
- `/settings` — All 5 tabs accessible
- `/logs` — Log output or empty state

- [ ] **Step 3: Verify tray menu navigation**

Right-click the tray icon. Click each item:
- "Open Dashboard" → window focuses, shows `/`
- "Scrape Jobs" → navigates to `/jobs`, scrape starts (toast appears)
- "Apply to Jobs" → navigates to `/applications`
- "Tailor Resume" → navigates to `/resume-tailor`
- "View Logs" → navigates to `/logs`
- "Settings" → navigates to `/settings`
- Close window → window hides, tray remains
- Tray icon click → window reappears
- "Quit" → app exits

- [ ] **Step 4: Verify auto-start toggle**

In Settings → Scheduler, toggle "Auto-start with Windows" on. Log out of Windows and back in. Tray icon should appear automatically.

- [ ] **Step 5: Commit any fixes found during verification**

```bash
git add -p
git commit -m "fix: issues found during end-to-end dev verification"
```

---

## Task 19: electron-builder packaging

**Files:**
- Modify: `web/next.config.js` (already has `output: 'standalone'`)
- Modify: `package.json` (build config already added in Task 1)

- [ ] **Step 1: Build the Next.js standalone output**

```bash
npm run web:build
```

Expected: `web/.next/standalone/` directory created. Verify:
```bash
ls web/.next/standalone/
```
Should contain `server.js`, `node_modules/`, and `web/` subdirectory.

- [ ] **Step 2: Copy static assets into standalone**

Next.js standalone doesn't include `public/` or `.next/static/` — add a copy step.

Add to `package.json` scripts:
```json
"web:postbuild": "xcopy /E /I /Y web\\.next\\static web\\.next\\standalone\\web\\.next\\static"
```

Then run:
```bash
npm run web:postbuild
```

On PowerShell:
```powershell
Copy-Item -Recurse -Force web\.next\static web\.next\standalone\web\.next\static
```

- [ ] **Step 3: Test the standalone server manually**

```bash
node web/.next/standalone/server.js
```

Expected: Next.js listens on port 3000. Open `http://localhost:3000` — dashboard should load with all assets.

- [ ] **Step 4: Replace placeholder icons with real assets**

Create a 256×256 `assets/icon.png` and a 16×16 `assets/tray-icon.png` with the AutoApply branding (purple `A` logo). You can generate these using any image editor or Figma export.

- [ ] **Step 5: Run electron-builder**

```bash
npm run build:app
```

Expected: `dist/AutoApply Setup 1.0.0.exe` created.

- [ ] **Step 6: Test the installer**

Run `dist/AutoApply Setup 1.0.0.exe`. Walk through the NSIS installer. After installation:
- Desktop shortcut appears
- Start Menu entry appears
- App launches from shortcut
- Tray icon appears
- All 8 screens load
- Quit works cleanly

- [ ] **Step 7: Commit**

```bash
git add package.json
git commit -m "feat: electron-builder packaging — produces AutoApply Setup .exe"
```

---

## Verification Checklist

| Check | How to verify |
|---|---|
| Electron launches without errors | `npm run dev` — no crash in terminal |
| Tray icon appears | Check Windows system tray |
| All 8 screens load | Navigate each route, no white screen or 500 |
| DB data shows in dashboard | Stats cards show real numbers |
| Scrape trigger works | Tray → Scrape Jobs → toast appears |
| Drag-and-drop Kanban | Drag card between columns, status updates |
| Resume generate works | Paste JD, click Generate, file downloads |
| Dark/light mode persists | Toggle, close, reopen — theme persists |
| Window position remembered | Resize/move, close, reopen — same position |
| Minimize to tray | Click ✕ — window hides, tray icon stays |
| Auto-start toggle | Enable in Settings, log out/in — app starts |
| Packaged .exe installs | Run installer, app works without dev server |
