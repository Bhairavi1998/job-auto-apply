const { spawn } = require('child_process')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { app } = require('electron')

let serverProcess = null

// app.asar (the bundled app directory) is read-only, but the server needs to
// write the SQLite DB, generated resumes, scrape logs, and edited config/
// answers. Mirror those directories under app.getPath('userData') — seeding
// config/ from the bundled defaults on first run — and point the server at
// the writable copies via env vars.
function ensureWritableDirs(appPath) {
  const userData = app.getPath('userData')
  const dirs = {
    CONFIG_DIR: path.join(userData, 'config'),
    DATA_DIR: path.join(userData, 'data'),
    OUTPUT_DIR: path.join(userData, 'output'),
    LOGS_DIR: path.join(userData, 'logs'),
  }

  for (const dir of Object.values(dirs)) {
    fs.mkdirSync(dir, { recursive: true })
  }

  const bundledConfigDir = path.join(appPath, 'config')
  if (fs.existsSync(bundledConfigDir)) {
    for (const entry of fs.readdirSync(bundledConfigDir)) {
      const dest = path.join(dirs.CONFIG_DIR, entry)
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(path.join(bundledConfigDir, entry), dest)
      }
    }
  }

  return dirs
}

function startServer() {
  return new Promise((resolve, reject) => {
    const rp = process.resourcesPath
    const serverDir = path.join(rp, 'web/.next/standalone')
    const projectRoot = app.getAppPath()
    const writableDirs = ensureWritableDirs(projectRoot)

    serverProcess = spawn(process.execPath, ['server.js'], {
      cwd: serverDir,
      env: {
        ...process.env,
        ...writableDirs,
        ELECTRON_RUN_AS_NODE: '1',
        PORT: '3001',
        PROJECT_ROOT: projectRoot,
        NODE_ENV: 'production',
      },
    })

    // In the packaged GUI app there is no attached console, so process.stdout/
    // stderr are not connected — calling console.log/console.error on that data
    // throws EPIPE ("broken pipe, write"), which is an uncaught exception that
    // crashes the whole app. Write to a log file instead, and never let a
    // logging failure propagate.
    const serverLogPath = path.join(writableDirs.LOGS_DIR, 'server.log')
    const appendLog = (prefix, d) => {
      try {
        fs.appendFileSync(serverLogPath, `${new Date().toISOString()} ${prefix} ${d.toString().trim()}\n`)
      } catch (_) {}
    }
    serverProcess.stdout.on('data', (d) => appendLog('[next]', d))
    serverProcess.stderr.on('data', (d) => appendLog('[next:err]', d))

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

    serverProcess.on('error', (err) => {
      clearInterval(poll)
      clearTimeout(deadline)
      reject(err)
    })
  })
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill('SIGTERM')
    serverProcess = null
  }
}

module.exports = { startServer, stopServer }
