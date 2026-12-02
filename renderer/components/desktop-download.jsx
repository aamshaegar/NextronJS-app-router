'use client'

import { useState, useSyncExternalStore } from 'react'

/**
 * "Get the desktop app" popup for the WEBSITE version of the app.
 *
 * Off unless these are set at build time (in .env at the project root, see .env.example, or on your host):
 *   NEXT_PUBLIC_DESKTOP_DOWNLOAD=true
 *   NEXT_PUBLIC_DESKTOP_RELEASES=https://github.com/<owner>/<repo>/releases
 *
 * Installers are downloaded from GitHub Releases (published by electron-builder),
 * never from public/: that would put the installers inside the app itself.
 * Hidden inside the desktop app (window.ipc exists there) and once dismissed.
 */
const ENABLED = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD === 'true'
const RELEASES = (process.env.NEXT_PUBLIC_DESKTOP_RELEASES || '').replace(/\/+$/, '')
// Must match artifactName in electron-builder.yml (${name} = package.json "name").
const FILE_PREFIX = 'nextjs-app-router-electron'
const DISMISS_KEY = 'desktop-download-dismissed'

const DOWNLOADS = {
  windows: [{ label: 'Download for Windows', file: `${FILE_PREFIX}-setup.exe` }],
  mac: [{ label: 'Download for macOS', file: `${FILE_PREFIX}-mac.dmg` }],
  linux: [
    { label: 'Download .deb (Ubuntu, Debian)', file: `${FILE_PREFIX}-linux.deb` },
    { label: 'Download AppImage', file: `${FILE_PREFIX}-linux.AppImage` },
  ],
}

function detectOS() {
  const ua = navigator.userAgent
  if (/iPhone|iPad|Android/i.test(ua)) return null // no desktop app for phones
  if (/Windows/i.test(ua)) return 'windows'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac'
  if (/Linux|X11/i.test(ua)) return 'linux'
  return null
}

const subscribe = () => () => {}
const shouldOffer = () =>
  ENABLED && RELEASES !== '' && !window.ipc && !localStorage.getItem(DISMISS_KEY) && detectOS() !== null

export function DesktopDownload() {
  // false on the server and in the static HTML, real value after hydration.
  const offered = useSyncExternalStore(subscribe, shouldOffer, () => false)
  const [dismissed, setDismissed] = useState(false)

  if (!offered || dismissed) return null
  const os = detectOS()
  if (!os) return null

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1')
    setDismissed(true)
  }

  return (
    <div className="dd-popup" role="dialog" aria-label="Get the desktop app">
      <style>{CSS}</style>
      <button className="dd-close" onClick={dismiss} aria-label="Dismiss">
        ×
      </button>
      <p className="dd-title">💻 Get the desktop app</p>
      <p className="dd-text">Use this app on your computer, in its own window.</p>
      {DOWNLOADS[os].map((d) => (
        <a key={d.file} className="dd-button" href={`${RELEASES}/latest/download/${d.file}`} onClick={dismiss}>
          {d.label}
        </a>
      ))}
      <a className="dd-other" href={`${RELEASES}/latest`} target="_blank" rel="noreferrer">
        Other platforms
      </a>
    </div>
  )
}

const CSS = `
.dd-popup { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; width: 300px;
  display: flex; flex-direction: column; gap: 8px; padding: 16px; border-radius: 12px;
  background: #fff; color: #151821; border: 1px solid rgba(0,0,0,.1);
  box-shadow: 0 10px 30px rgba(0,0,0,.18); font: 14px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
.dd-title { margin: 0; font-weight: 600; font-size: 15px; }
.dd-text { margin: 0 0 4px; color: #5b6475; }
.dd-button { display: block; text-align: center; padding: 8px 12px; border-radius: 8px;
  background: #6d4aff; color: #fff; text-decoration: none; font-weight: 500; }
.dd-button:hover { background: #5b3ae6; }
.dd-other { font-size: 12px; color: #5b6475; text-align: center; }
.dd-close { position: absolute; top: 6px; right: 8px; border: 0; background: none; cursor: pointer;
  font-size: 20px; line-height: 1; color: #5b6475; }
@media (prefers-color-scheme: dark) {
  .dd-popup { background: #141821; color: #e6e9ef; border-color: rgba(255,255,255,.1); }
  .dd-text, .dd-other, .dd-close { color: #8a93a6; }
}
.dark .dd-popup { background: #141821; color: #e6e9ef; border-color: rgba(255,255,255,.1); }
.dark .dd-text, .dark .dd-other, .dark .dd-close { color: #8a93a6; }
`
