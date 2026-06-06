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
