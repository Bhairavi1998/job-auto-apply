# Job Auto-Apply — Electron Desktop App Design Spec

**Date:** 2026-06-05
**Author:** Bhairavi Jangale + Claude
**Status:** Approved

---

## 1. Overview

Wrap the existing Job Auto-Apply system in an Electron desktop application so it can be used without opening VS Code or a terminal. The app lives in the Windows system tray, auto-starts with Windows, and opens a full 8-screen dashboard in a native window.

**Goal:** A real installable `.exe` that works as a daily-use tool and portfolio showcase — demonstrating the full Figma-to-built pipeline.

**Extends:** [2026-04-14-web-dashboard-design.md](./2026-04-14-web-dashboard-design.md) — the 8-screen Next.js dashboard spec is unchanged. This spec covers only the Electron layer on top.

---

## 2. Architecture

```
Windows
├── Electron (main process)
│   ├── Tray icon + context menu
│   ├── BrowserWindow (1280×800)
│   ├── Auto-start on Windows login
│   └── Spawns Next.js server on port 3001
│                 │ localhost:3001
├── Next.js (web/ folder)
│   ├── 8-screen dashboard UI  ← existing spec, unchanged
│   └── API routes → existing src/ modules
│                 │
└── Existing automation (src/)
    scraper.js · applier.js · resume-tailor.js
    tracker.js · data/applications.db
```

**Startup sequence:**
1. Electron launches → tray icon appears immediately
2. Spawns `next start` on port 3001 as a child process
3. Polls `localhost:3001` every 500ms until ready (~5s, timeout 30s — shows error dialog if server fails to start)
4. Splash window shown during boot; dismissed automatically when server responds
5. Main BrowserWindow loads `localhost:3001`

**Shutdown:**
- Window close button → minimizes to tray (does not quit)
- Tray → Quit → kills Next.js child process, then `app.quit()`

---

## 3. Tray Icon & Menu

Icon: 16×16 purple circle with "A" glyph (`assets/tray-icon.png`)

```
AutoApply
├── Open Dashboard
├── ─────────────────────
├── Scrape Jobs           → show window, navigate to /jobs, trigger scrape panel
├── Apply to Jobs         → show window, navigate to /applications
├── Tailor Resume         → show window, navigate to /resume-tailor
├── ─────────────────────
├── View Logs             → open small 600×400 log viewer window
├── Settings              → show window, navigate to /settings
├── ─────────────────────
└── Quit
```

Deep-link navigation is done by sending an IPC message to the renderer (`navigate:/applications`) which the Next.js app handles via `router.push()`.

---

## 4. BrowserWindow

| Property | Value |
|---|---|
| Default size | 1280 × 800 |
| Minimum size | 900 × 600 |
| Frame | `false` (custom title bar) |
| Background | `#111114` (dark) / `#F8F8F9` (light) — prevents white flash |
| Position | Saved to `userData/window-state.json` on close, restored on open |

**Custom title bar** (rendered in Next.js, not native):
```
● AutoApply    [─]  [□]  [✕→tray]
```
- Draggable region covers the title bar area
- Close (✕) tooltip: "Minimizes to system tray"
- Min/max use `ipcRenderer` → `ipcMain` → `win.minimize()` / `win.maximize()`

**Taskbar:** App icon shown while window is open (`assets/icon.png`, 256×256)

---

## 5. Splash Screen

Shown during the ~5s Next.js boot. Separate frameless BrowserWindow (400×300, centered).

```
┌──────────────────────────────────┐
│                                  │
│          ● AutoApply             │
│                                  │
│    Starting up...   ████░░  83%  │
│                                  │
└──────────────────────────────────┘
```

- Purple spinner + animated progress bar
- Plain HTML/CSS file loaded directly (no Next.js dependency)
- Dismissed when `localhost:3001` responds, main window shown

---

## 6. Auto-Start

Enabled by default on first launch using:
```js
app.setLoginItemSettings({ openAtLogin: true })
```

Toggled from Settings → Scheduler tab (the "Run on Startup" toggle already in the web dashboard spec). Settings write calls back to main process via IPC to update login item settings.

---

## 7. Log Viewer Window

A secondary BrowserWindow (600×400, resizable) opened via Tray → View Logs.

- Reads `logs/scrape.log` via `fs.watchFile` and streams new lines in real time
- Simple monospace text display with auto-scroll
- Clear button + Close button
- Independent of main window (can be open while main is minimized)

---

## 8. File Structure

New files added on top of the existing project:

```
Job_Auto_Apply/
├── electron/
│   ├── main.js          ← Electron entry point, wires tray + window + server
│   ├── tray.js          ← Tray icon creation, menu, deep-link IPC dispatch
│   ├── window.js        ← BrowserWindow lifecycle, position memory, splash
│   └── server.js        ← Spawns/kills Next.js child process, readiness poll
├── assets/
│   ├── icon.png         ← 256×256 app icon (purple AutoApply)
│   ├── tray-icon.png    ← 16×16 tray icon
│   └── splash.html      ← Standalone splash screen HTML
├── web/                 ← Next.js app (existing spec, no changes)
│   └── ...
├── src/                 ← Existing automation modules (no changes)
└── package.json         ← Updated (see §9)
```

---

## 9. Package Changes

**New devDependencies:**
```json
"electron": "^30.0.0",
"electron-builder": "^24.0.0",
"concurrently": "^8.0.0",
"wait-on": "^7.0.0"
```

**New scripts:**
```json
"dev":         "concurrently \"npm run web:dev\" \"electron .\"",
"web:dev":     "cd web && next dev -p 3001",
"web:build":   "cd web && next build",
"build:app":   "npm run web:build && electron-builder",
"electron:dev":"ELECTRON_DEV=true electron ."
```

**New top-level `electron-builder` config in `package.json`:**
```json
"build": {
  "appId": "com.bhairavi.autoapply",
  "productName": "AutoApply",
  "main": "electron/main.js",
  "directories": { "output": "dist" },
  "files": ["electron/**", "assets/**", "web/.next/standalone/**", "src/**", "config/**"],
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
```

**`web/next.config.js` change:**
```js
output: 'standalone'   // enables self-contained server for packaging
```

---

## 10. Data Paths

The app reads config and data from the project root (`d:\Job_Auto_Apply\`), not from the installed app directory. In packaged builds, paths resolve relative to `process.resourcesPath`. A `paths.js` utility in `electron/` resolves the correct root in both dev and packaged modes.

---

## 11. Build Output

```
dist/
  AutoApply Setup 1.0.0.exe    ← NSIS installer (~150MB)
```

After install:
- Desktop shortcut + Start Menu entry
- Auto-start registered via Windows Login Items
- App data (window state) stored in `%APPDATA%\AutoApply\`
- Job data (SQLite, configs, resumes) stays in `d:\Job_Auto_Apply\`

---

## 12. Verification

| Check | How |
|---|---|
| Tray icon appears on launch | Launch `electron .` in dev, check taskbar tray |
| Splash shows then dismisses | Kill Next.js manually, relaunch — splash should wait |
| Deep links work | Click each tray menu item, confirm correct page opens |
| Window minimizes to tray on close | Click ✕, confirm window gone, tray icon still present |
| Auto-start works | Enable in Settings, log out + log in, confirm tray icon appears |
| Packaged `.exe` installs and runs | Run `npm run build:app`, install output, verify full flow |
| Next.js server killed on Quit | Open Task Manager, Quit app, confirm node process gone |
