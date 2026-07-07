const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const svgPath = path.join(__dirname, '../assets/icon.svg')
const svgContent = fs.readFileSync(svgPath, 'utf8')

const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { margin: 0; padding: 0; }
  body { width: 512px; height: 512px; background: transparent !important; }
  svg { width: 512px; height: 512px; display: block; }
</style>
</head>
<body>${svgContent}</body>
</html>`

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.setViewportSize({ width: 512, height: 512 })
  await page.setContent(html)

  // 512x512 main icon
  await page.screenshot({
    path: path.join(__dirname, '../assets/icon.png'),
    clip: { x: 0, y: 0, width: 512, height: 512 },
    omitBackground: true,
  })
  console.log('✓ assets/icon.png generated (512x512)')

  // 32x32 tray icon
  await page.setViewportSize({ width: 32, height: 32 })
  await page.evaluate(() => {
    document.body.style.width = '32px'
    document.body.style.height = '32px'
    document.querySelector('svg').style.width = '32px'
    document.querySelector('svg').style.height = '32px'
  })
  await page.screenshot({
    path: path.join(__dirname, '../assets/tray-icon.png'),
    clip: { x: 0, y: 0, width: 32, height: 32 },
  })
  console.log('✓ assets/tray-icon.png generated (32x32)')

  // 1024x1024 for dist logos
  await page.setViewportSize({ width: 1024, height: 1024 })
  await page.evaluate(() => {
    document.body.style.width = '1024px'
    document.body.style.height = '1024px'
    document.querySelector('svg').style.width = '1024px'
    document.querySelector('svg').style.height = '1024px'
  })
  const logo1024 = await page.screenshot({
    clip: { x: 0, y: 0, width: 1024, height: 1024 },
    omitBackground: true,
  })

  // Write 1024x1024 logos
  fs.writeFileSync(path.join(__dirname, '../dist/logo.png'), logo1024)
  fs.writeFileSync(path.join(__dirname, '../dist/logo black.png'), logo1024)
  console.log('✓ dist/logo.png & dist/logo black.png generated (1024x1024)')

  // Copy 512x512 to web/public logos
  const icon512 = path.join(__dirname, '../assets/icon.png')
  const publicDir = path.join(__dirname, '../web/public')
  fs.copyFileSync(icon512, path.join(publicDir, 'logo-badge.png'))
  fs.copyFileSync(icon512, path.join(publicDir, 'logo-white.png'))
  fs.copyFileSync(icon512, path.join(publicDir, 'logo-black.png'))
  console.log('✓ web/public/logo-badge.png, logo-white.png, logo-black.png updated (512x512)')

  await browser.close()
})()
