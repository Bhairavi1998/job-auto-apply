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
  if (!isDev) {
    const { showSplash, hideSplash } = require('./window')
    showSplash()
    await startServer()
    hideSplash()
  }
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
