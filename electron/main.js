const { app } = require('electron')
const { createWindow, showWindow, showSplash, hideSplash } = require('./window')
const { createTray } = require('./tray')
const { startServer, stopServer } = require('./server')
const http = require('http')
const fs = require('fs')
const path = require('path')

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
    showSplash()
    await startServer()
    hideSplash()
  }
  await createWindow(isDev)
  createTray()

  // Auto-scrape on login if the user enabled it in Scheduler settings
  if (!isDev) {
    try {
      const configDir = process.env.CONFIG_DIR || path.join(path.dirname(app.getPath('exe')), '..', 'config')
      const kwPath = path.join(configDir, 'keywords.json')
      const kw = JSON.parse(fs.readFileSync(kwPath, 'utf8'))
      if (kw?.autoScrapeOnLogin) {
        // Wait 5s for the window to fully load before firing the scrape
        setTimeout(() => {
          const body = JSON.stringify({ source: 'linkedin' })
          const req = http.request(
            { hostname: 'localhost', port: 3001, path: '/api/jobs/scrape', method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
            () => {}
          )
          req.on('error', () => {})
          req.write(body)
          req.end()
        }, 5000)
      }
    } catch (_) { /* config not readable yet — skip */ }
  }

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
