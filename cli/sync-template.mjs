// Runs before `npm pack` / `npm publish` (prepack): copies the template files the
// converter needs from the repo into cli/template/, so the package works on its own.
import fs from 'node:fs'
import path from 'node:path'

const REPO = path.resolve(import.meta.dirname, '..')
const OUT = path.join(import.meta.dirname, 'template')
const FILES = ['main', 'resources', 'renderer/public/tray.png', 'renderer/components/desktop-download.jsx', 'scripts/run.mjs', 'package.json', '.env.example', 'nextron.config.js']

fs.rmSync(OUT, { recursive: true, force: true })
for (const f of FILES) {
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true })
  fs.cpSync(path.join(REPO, f), path.join(OUT, f), { recursive: true })
}
console.log(`template synced to ${path.relative(process.cwd(), OUT) || '.'}`)
