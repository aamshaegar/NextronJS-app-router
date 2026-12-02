import path from 'path'
import { app, ipcMain } from 'electron'
import serve from 'electron-serve'
import { createWindow } from './helpers/create-window.js'
import { createSplash } from './helpers/splash.js'
import { routeURL } from './helpers/routes.js'
import { createMenu } from './helpers/menu.js'
import { createTray } from './helpers/tray.js'
import { initUpdater, installUpdate } from './helpers/updater.js'

const isProd = process.env.NODE_ENV === 'production'

// Minimum time the splash stays visible, so it never just "flashes".
const SPLASH_MIN_MS = 1800

if (isProd) {
  serve({ directory: 'app' })
} else {
  app.setPath('userData', `${app.getPath('userData')} (development)`)
}

// DEVTOOLS and SPLASH come from .env at the project root and are written into this
// file when it is built (see nextron.config.js), so they apply to the installed app too.

// DevTools (the F12 panel). DEVTOOLS unset: open in dev, disabled in production.
// DEVTOOLS=false: don't open them automatically. DEVTOOLS=true: also allow them in production.
const DEVTOOLS = process.env.DEVTOOLS
const devToolsAllowed = !isProd || DEVTOOLS === 'true'
const devToolsOpen = DEVTOOLS ? DEVTOOLS === 'true' : !isProd

// Splash screen. SPLASH=false: no splash, the main window opens as soon as it has loaded.
const splashEnabled = process.env.SPLASH !== 'false'

let mainWindow = null
const getMainWindow = () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null)

const createMainWindow = (options = {}) => {
  mainWindow = createWindow('main', {
    width: 1000,
    height: 600,
    ...options,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.js'),
      devTools: devToolsAllowed,
    },
  })
  mainWindow.on('closed', () => (mainWindow = null))
  return mainWindow
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  await app.whenReady()
  const startedAt = Date.now()

  // 1. Splash first - it is tiny and appears almost instantly.
  //    With SPLASH=false a stand-in does nothing, so the steps below stay the same.
  const splash = splashEnabled ? createSplash({ devTools: devToolsAllowed }) : { window: null, progress: () => {} }
  splash.progress(10, 'Starting…')

  // 2. Main window is created hidden and loads in the background.
  createMainWindow({ show: false })
  createMenu()
  createTray(getMainWindow)

  splash.progress(35, 'Loading interface…')

  // ---- Put your real startup work here (DB, config, updates…) ----
  // await initDatabase(); splash.progress(60, 'Opening database…')
  await wait(400)
  splash.progress(65, 'Preparing workspace…')

  await mainWindow.loadURL(routeURL('/'))
  splash.progress(100, 'Ready')

  // 3. Respect the minimum splash time, then swap windows.
  const elapsed = Date.now() - startedAt
  if (splashEnabled && elapsed < SPLASH_MIN_MS) await wait(SPLASH_MIN_MS - elapsed)

  mainWindow.show()
  if (splash.window && !splash.window.isDestroyed()) splash.window.close()
  if (devToolsOpen) mainWindow.webContents.openDevTools()

  initUpdater(getMainWindow)
})()

// macOS apps stay running with no windows open; other platforms quit.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// macOS: clicking the dock icon with no windows open re-creates one.
app.on('activate', async () => {
  if (!getMainWindow() && app.isReady()) {
    await createMainWindow().loadURL(routeURL('/'))
  }
})

ipcMain.handle('app:version', () => app.getVersion())
ipcMain.on('updater:install', () => installUpdate())

ipcMain.on('message', async (event, arg) => {
  event.reply('message', `${arg} World!`)
})
