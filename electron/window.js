const { BrowserWindow, ipcMain, app, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')
const os = require('os')

// Mirrors the lookup in launch-chrome.js — find the user's real Chrome install
// so job links open there (with their LinkedIn session) instead of whatever
// the OS default browser happens to be.
function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter(Boolean)
  return candidates.find((p) => fs.existsSync(p)) || null
}

function openInChrome(url) {
  const chromePath = findChrome()
  if (chromePath) {
    spawn(chromePath, [url], { detached: true, stdio: 'ignore' }).unref()
  } else {
    shell.openExternal(url)
  }
}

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
  const { x, y, width, height } = win.getBounds()
  fs.writeFileSync(stateFile(), JSON.stringify({ x, y, width, height }))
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

  // Job links use target="_blank" so they'd otherwise open in a bare Electron
  // popup window — a fresh, logged-out browser context. Send them to the
  // user's actual default browser instead, where their LinkedIn session lives.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        openInChrome(url)
      }
    } catch (_) { /* ignore malformed URLs */ }
    return { action: 'deny' }
  })

  ipcMain.removeAllListeners('window:minimize')
  ipcMain.removeAllListeners('window:maximize')
  ipcMain.removeAllListeners('window:close')
  ipcMain.removeHandler('autostart:get')
  ipcMain.removeHandler('autostart:set')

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

let splashWindow = null

function showSplash() {
  splashWindow = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#111114',
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  })
  splashWindow.loadFile(path.join(__dirname, '../assets/splash.html'))
}

function hideSplash() {
  splashWindow?.close()
  splashWindow = null
}

module.exports = { createWindow, getWindow, showWindow, showSplash, hideSplash }
