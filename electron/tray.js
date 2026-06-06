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
