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
