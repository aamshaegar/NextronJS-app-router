#!/usr/bin/env node
/**
 * Turns an existing Next.js app into a Nextron (Electron + Next.js) desktop app
 * with the same setup as this template.
 *
 *   npx next-to-nextron <path-to-next-app> [--dry-run] [--force] [--skip-install]
 *   npx next-to-nextron --new <app-name>          (create-next-app, then convert)
 *   npm run convert -- <path-to-next-app> …      (from a clone of this repo)
 *
 * What it does, in the target folder:
 *   1. Moves the Next.js project (app/, src/, public/, configs…) into renderer/
 *   2. Wraps next.config so it does a static export into ../app (required by Electron)
 *   3. Copies main/ (window, splash, menu, tray, updater, IPC preload) from this template
 *   4. Adds the splash screen (renderer/public/splash.html), electron-builder.yml, the run script
 *   5. Updates package.json (scripts, main, Electron packages) and installs them
 *
 * Commit or back up the target first: files are moved, not copied.
 */
import { execSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

// Inside the repo: use the repo itself (always current).
// Published package: template files are bundled in ./template (see sync-template.mjs).
const BUNDLED = path.join(import.meta.dirname, 'template')
const REPO = path.resolve(import.meta.dirname, '..')
const TEMPLATE = fs.existsSync(path.join(REPO, 'main', 'main.js')) ? REPO : BUNDLED
const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('--')))
const target = args.find((a) => !a.startsWith('--'))
const DRY = flags.has('--dry-run')
let FORCE = flags.has('--force')
const SKIP_INSTALL = flags.has('--skip-install')
const NEW = flags.has('--new')
const IGNORE_SERVER = flags.has('--ignore-server')

if (flags.has('--revert')) {
  if (!target) {
    console.error('Usage: npx next-to-nextron --revert <path-to-app> [--dry-run] [--force] [--skip-install]')
    process.exit(1)
  }
  const { revert } = await import('./revert.mjs')
  revert(path.resolve(target), { dry: DRY, force: FORCE, skipInstall: SKIP_INSTALL })
  process.exit(0)
}

const log = (m) => console.log(`\x1b[36m[convert]\x1b[0m ${m}`)
const warn = (m) => console.log(`\x1b[33m[convert] warning:\x1b[0m ${m}`)
const fail = (m) => {
  console.error(`\x1b[31m[convert]\x1b[0m ${m}`)
  process.exit(1)
}

if (!target || flags.has('--help')) {
  console.log(`Usage: npx next-to-nextron <path-to-next-app> [--dry-run] [--force] [--skip-install]

  --dry-run       show what would change, change nothing
  --force         run even if the target has uncommitted git changes
  --skip-install  don't run the package manager install at the end
  --ignore-server convert even if the app uses server-only features (API routes,
                  proxy/middleware, Server Actions, auth…); you fix them afterwards
  --new           create the app first with create-next-app (App Router, TypeScript,
                  Tailwind, ESLint), then convert it:  npx next-to-nextron --new my-app
  --revert        undo a conversion: back to the plain Next.js app
                  npx next-to-nextron --revert <path-to-app>`)
  process.exit(target ? 0 : 1)
}

const ROOT = path.resolve(target)

// --new: scaffold a fresh Next.js app with create-next-app, then convert it below.
if (NEW) {
  if (fs.existsSync(ROOT)) fail(`${ROOT} already exists. --new needs a name for a new folder.`)
  if (DRY) fail('--dry-run cannot be combined with --new (there is nothing to look at yet).')
  console.log(`\x1b[36m[convert]\x1b[0m Creating a Next.js app in ${ROOT} with create-next-app…`)
  const r = spawnSync('npx', ['--yes', 'create-next-app@latest', ROOT, '--yes'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  })
  if (r.status !== 0 || !fs.existsSync(path.join(ROOT, 'package.json'))) {
    console.error('\x1b[31m[convert]\x1b[0m create-next-app failed, see the error above.')
    process.exit(1)
  }
  FORCE = true // the folder is brand new: nothing of the user's can be lost
}
const R = (...p) => path.join(ROOT, ...p)
const exists = (p) => fs.existsSync(p)

// ---------------------------------------------------------------- checks
if (!exists(R('package.json'))) fail(`No package.json in ${ROOT}`)
if (ROOT === REPO || ROOT === TEMPLATE) fail('That is this template itself. Point it at another Next.js app.')
const pkg = JSON.parse(fs.readFileSync(R('package.json'), 'utf8'))
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies }
if (!allDeps.next) fail('"next" is not in package.json: this does not look like a Next.js app.')
for (const dir of ['renderer', 'main']) {
  if (exists(R(dir))) fail(`${dir}/ already exists in the target. Is it already converted?`)
}
const hasAppDir = exists(R('app')) || exists(R('src', 'app'))
const hasPagesDir = exists(R('pages')) || exists(R('src', 'pages'))
if (!hasAppDir && !hasPagesDir) fail('No app/, src/app/, pages/ or src/pages/ found.')
const nextMajor = parseInt(String(allDeps.next).replace(/^[^\d]*/, ''), 10)
if (nextMajor && nextMajor < 13) warn(`next ${allDeps.next} is old; nextron needs Next.js 13 or later.`)

if (exists(R('.git')) && !FORCE && !DRY) {
  const dirty = execSync('git status --porcelain', { cwd: ROOT }).toString().trim()
  if (dirty) fail('The target has uncommitted changes. Commit them first (or pass --force).')
}
if (!exists(R('.git')) && !FORCE && !DRY) {
  fail('The target is not a git repository, so the changes could not be undone. Back it up and pass --force.')
}

// ---------------------------------------------------------------- helpers
const actions = []
const plan = (desc, fn) => actions.push({ desc, fn })
// Everything the conversion does is recorded in MANIFEST, so --revert can undo it.
const MANIFEST = '.next-to-nextron.json'
const manifest = { version: 1, moved: [], config: null, created: [], layout: null, gitignore: [], packageJson: null }
const write = (rel, content) => {
  manifest.created.push(rel)
  plan(`write ${rel}`, () => {
    fs.mkdirSync(path.dirname(R(rel)), { recursive: true })
    fs.writeFileSync(R(rel), content)
  })
}
const copy = (fromRel, toRel = fromRel) => {
  manifest.created.push(toRel)
  plan(`copy ${toRel} (from template)`, () => {
    fs.mkdirSync(path.dirname(R(toRel)), { recursive: true })
    fs.cpSync(path.join(TEMPLATE, fromRel), R(toRel), { recursive: true })
  })
}

// ---------------------------------------------------------------- 1. move the Next app into renderer/
// Everything stays at the root except what belongs to the Next.js project.
// Moving the whole project keeps relative imports and tsconfig path aliases working.
const KEEP_AT_ROOT = new Set([
  'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb',
  'node_modules', '.git', '.gitignore', '.gitattributes', '.github', '.vscode', '.idea', '.husky', '.changeset',
  '.devcontainer', '.claude', 'CLAUDE.md', 'AGENTS.md', '.npmrc', '.nvmrc', '.node-version', '.yarnrc.yml', '.yarn',
  '.editorconfig', 'docs', 'scripts', '.next', 'out', 'Dockerfile', '.dockerignore', 'vercel.json',
])
const keepByPattern = (name) =>
  /^(README|LICENSE|LICENCE|CHANGELOG|CONTRIBUTING|NOTICE)/i.test(name) ||
  /^(eslint\.config\.|\.eslintrc|\.eslintignore|\.prettierrc|prettier\.config\.|\.prettierignore)/.test(name)

const toMove = fs.readdirSync(ROOT).filter((n) => !KEEP_AT_ROOT.has(n) && !keepByPattern(n))
plan(`create renderer/`, () => fs.mkdirSync(R('renderer')))
manifest.moved = toMove
for (const name of toMove) plan(`move ${name} → renderer/${name}`, () => fs.renameSync(R(name), R('renderer', name)))

// ---------------------------------------------------------------- 2. next.config wrapper
const CONFIG_NAMES = ['next.config.ts', 'next.config.mts', 'next.config.mjs', 'next.config.js', 'next.config.cjs']
const userConfig = CONFIG_NAMES.find((n) => toMove.includes(n))
const isTsConfig = userConfig && /\.m?ts$/.test(userConfig)
const wrapperName = isTsConfig ? 'next.config.ts' : 'next.config.mjs'
const renamedConfig = userConfig && userConfig.replace('next.config.', 'next.config.original.')

// Next reads .env files from renderer/; this also reads the one at the project root
// (cwd: every script runs from there), so one .env configures everything.
const loadRootEnv = `// Also read the .env at the project root (see .env.example). Set variables are kept.
try {
  process.loadEnvFile('.env')
} catch {}
`
const electronOptions = `  // Electron loads static files, so Next must do a static export (required by nextron).
  output: 'export',
  // nextron expects the production build in <project>/app.
  distDir: process.env.NODE_ENV === 'production' ? '../app' : '.next',
  trailingSlash: true,`

if (userConfig) {
  manifest.config = { original: userConfig, renamed: renamedConfig }
  plan(`rename renderer/${userConfig} → renderer/${renamedConfig}`, () =>
    fs.renameSync(R('renderer', userConfig), R('renderer', renamedConfig)),
  )
  const importPath = `./${renamedConfig.replace(/\.m?ts$/, '')}`
  write(
    `renderer/${wrapperName}`,
    `${loadRootEnv}
// Added by the nextron converter. Your own settings are in ${renamedConfig}:
// edit them there. This file adds the options Electron needs on top.
import userConfig from '${isTsConfig ? importPath : `./${renamedConfig}`}'

if (typeof userConfig === 'function') {
  throw new Error(
    'next.config exports a function. Make ${renamedConfig} export a plain object, ' +
      'or merge the Electron options from ${wrapperName} into it by hand.',
  )
}

export default {
  ...userConfig,
${electronOptions}
  images: { ...userConfig.images, unoptimized: true }, // no image server inside Electron
  // Cache Components / Partial Prefetching need a Next server: not supported with a static export.
  ...(userConfig.cacheComponents && { cacheComponents: false }),
  ...(userConfig.partialPrefetching && { partialPrefetching: false }),
}
`,
  )
} else {
  write(
    'renderer/next.config.mjs',
    `${loadRootEnv}
/** @type {import('next').NextConfig} */
export default {
${electronOptions}
  images: { unoptimized: true }, // no image server inside Electron
}
`,
  )
}

// ---------------------------------------------------------------- 3. main process
const isModule = pkg.type === 'module'
const mainFiles = ['main.js', 'preload.js', ...fs.readdirSync(path.join(TEMPLATE, 'main', 'helpers')).map((f) => `helpers/${f}`)]
for (const f of mainFiles) {
  let src = fs.readFileSync(path.join(TEMPLATE, 'main', f), 'utf8')
  // The splash is a plain HTML file in public/, so it works with any root layout.
  src = src.replace("routeURL('/splash')", "routeURL('/splash.html')")
  // In a CommonJS package nextron bundles main as UMD, where import.meta is not available.
  if (!isModule) src = src.replaceAll('import.meta.dirname', '__dirname')
  if (f === 'helpers/menu.js') {
    src = src.replace(/\s*\{\s*label: 'Learn more',[\s\S]*?\},\n/, '\n')
    src = src.replace("import { app, Menu, shell } from 'electron'", "import { app, Menu } from 'electron'")
  }
  write(`main/${f}`, src)
}

// ---------------------------------------------------------------- 4. splash, icons, builder config, run script
const productName = pkg.productName || titleCase(pkg.name || path.basename(ROOT))
write(
  'renderer/public/splash.html',
  fs.readFileSync(path.join(import.meta.dirname, 'splash.html'), 'utf8').replace('__APP_NAME__', JSON.stringify(productName)),
)
if (!exists(R('public', 'tray.png'))) copy('renderer/public/tray.png', 'renderer/public/tray.png')
if (!exists(R('resources'))) copy('resources')

const maintainer = (typeof pkg.author === 'string' ? pkg.author.replace(/\s*[<(].*$/, '') : pkg.author?.name) || productName
const appId = `com.example.${String(pkg.name || 'app').replace(/[^a-z0-9]/gi, '').toLowerCase()}`
write(
  'electron-builder.yml',
  `appId: ${appId}
productName: ${productName}
directories:
  output: dist
  buildResources: resources
files:
  - from: .
    filter:
      - package.json
      - app
# Uncomment to publish releases (and get auto-updates) through GitHub Releases:
# publish:
#   provider: github
#   owner: <your-github-user>
#   repo: <your-repo>
# Installer names have no version, so the website's download popup can link to
# <releases>/latest/download/<file> (see the DesktopDownload component).
linux:
  icon: resources/icon.png
  syncDesktopName: true
  target: [AppImage, deb]
  artifactName: \${name}-linux.\${ext}
  maintainer: ${JSON.stringify(maintainer)}
# Signing reads CSC_LINK / CSC_KEY_PASSWORD (and APPLE_* for notarization) from the environment.
mac:
  icon: resources/icon.icns
  hardenedRuntime: true
  artifactName: \${name}-mac.\${ext}
win:
  icon: resources/icon.ico
  artifactName: \${name}-setup.\${ext}
`,
)
copy('scripts/run.mjs', 'scripts/electron-run.mjs')
// Bakes DEVTOOLS / SPLASH from .env into the main process (works for CommonJS and ESM packages as .mjs).
if (['nextron.config.js', 'nextron.config.mjs', 'nextron.config.ts', 'nextron.config.mts'].some((n) => exists(R(n)))) {
  warn('A nextron.config already exists: add the DEVTOOLS/SPLASH webpack setting from the template by hand.')
} else {
  write('nextron.config.mjs', fs.readFileSync(path.join(TEMPLATE, 'nextron.config.js'), 'utf8'))
}

// All the env settings this tool adds, in one root file. The user's own .env.example
// (if any) moved to renderer/ with the app, where Next keeps reading it.
write(
  '.env.example',
  fs.readFileSync(path.join(TEMPLATE, '.env.example'), 'utf8')
    .replace('renderer/next.config.js', `renderer/${userConfig ? wrapperName : 'next.config.mjs'}`)
    .replace('renderer/components/desktop-download.jsx', 'the DesktopDownload component')
    .replace('nextron.config.js', 'nextron.config.mjs')
    .replace(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/releases/, 'https://github.com/<owner>/<repo>/releases'),
)

// TypeScript: declare window.ipc
if (exists(R('tsconfig.json'))) {
  write(
    'renderer/electron-ipc.d.ts',
    `// Added by the nextron converter: the API exposed by main/preload.js.
// It only exists inside Electron, so check \`if (window.ipc)\` before using it.
interface Window {
  ipc?: {
    send(channel: string, value?: unknown): void
    invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>
    on(channel: string, callback: (...args: any[]) => void): () => void
  }
}
`,
  )
}

// ---------------------------------------------------------------- download popup (website only)
const isTs = exists(R('tsconfig.json'))
const hasSrc = exists(R('src'))
const compDir = hasSrc ? 'renderer/src/components' : 'renderer/components'
const compFile = `${compDir}/desktop-download.${isTs ? 'tsx' : 'jsx'}`
const filePrefix = String(pkg.name || 'app')
const popupManual = []
if (exists(R(compFile.replace(/^renderer\//, '')))) {
  warn(`${compFile.replace(/^renderer\//, '')} already exists: the download popup was not added.`)
} else {
  write(
    compFile,
    fs.readFileSync(path.join(TEMPLATE, 'renderer/components/desktop-download.jsx'), 'utf8')
      .replace("const FILE_PREFIX = 'nextjs-app-router-electron'", `const FILE_PREFIX = ${JSON.stringify(filePrefix)}`)
  )
  // Insert <DesktopDownload /> into the root layout, or explain how to.
  const layoutDir = ['src/app', 'app'].find((d) => exists(R(d)))
  const layoutName = layoutDir && ['layout.tsx', 'layout.jsx', 'layout.js', 'layout.ts'].find((n) => exists(R(layoutDir, n)))
  const importFrom = (fromDir) => {
    let rel = path.relative(R('renderer', fromDir), R(compDir.replace(/^renderer\//, 'renderer/'), 'desktop-download')).split(path.sep).join('/')
    return rel.startsWith('.') ? rel : `./${rel}`
  }
  if (layoutName) {
    const layoutRel = `${layoutDir}/${layoutName}`
    const src = fs.readFileSync(R(layoutRel), 'utf8')
    const imp = `import { DesktopDownload } from '${importFrom(layoutDir)}'`
    if (src.split('</body>').length === 2) {
      manifest.layout = { file: `renderer/${layoutRel}`, import: imp }
      plan(`add <DesktopDownload /> to renderer/${layoutRel}`, () => {
        const lines = src.split('\n')
        let last = -1
        lines.forEach((l, i) => /^import\b/.test(l) && (last = i))
        // no imports: go after a leading 'use client' / 'use strict' directive, if any
        if (last === -1 && /^\s*['"]use [a-z]+['"];?\s*$/.test(lines[0])) last = 0
        // skip to the end of a multi-line import
        while (last >= 0 && last < lines.length - 1 && !/['"];?\s*$/.test(lines[last])) last++
        lines.splice(last + 1, 0, imp)
        const out = lines.join('\n').replace(/(\n?)([ \t]*)<\/body>/, (m, nl, indent) =>
          nl ? `\n${indent}  <DesktopDownload />\n${indent}</body>` : `${indent}<DesktopDownload /></body>`,
        )
        fs.writeFileSync(R('renderer', layoutRel), out)
      })
    } else popupManual.push(`renderer/${layoutRel}`, imp)
  } else popupManual.push('your root layout', `import { DesktopDownload } from '<path to>/components/desktop-download'`)
}

// .gitignore
const ignoreLines = ['/app/', '/dist/', 'renderer/.next/', 'renderer/out/', '!.env.example']
plan('update .gitignore', () => {
  const file = R('.gitignore')
  const current = exists(file) ? fs.readFileSync(file, 'utf8') : ''
  const missing = ignoreLines.filter((l) => !current.split(/\r?\n/).includes(l))
  if (missing.length) fs.writeFileSync(file, `${current.trimEnd()}\n\n# Electron (nextron)\n${missing.join('\n')}\n`)
  manifest.gitignore = missing
  manifest.gitignoreCreated = !current
})

// ---------------------------------------------------------------- 5. package.json
const tpl = JSON.parse(fs.readFileSync(path.join(TEMPLATE, 'package.json'), 'utf8'))
const tv = (name) => tpl.dependencies?.[name] || tpl.devDependencies?.[name]
plan('update package.json', () => {
  const p = JSON.parse(fs.readFileSync(R('package.json'), 'utf8'))
  manifest.packageJson = structuredClone(p)
  p.main = 'app/main.js'
  if (p.name) p.desktopName = `${p.name}.desktop`
  p.productName ??= productName
  p.description ??= productName
  // The .deb installer needs a homepage.
  if (!p.homepage) {
    const repoUrl = typeof p.repository === 'string' ? p.repository : p.repository?.url
    let remote = ''
    try {
      remote = execSync('git remote get-url origin', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    } catch {}
    const url = (repoUrl || remote).replace(/^git\+/, '').replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '')
    p.homepage = /^https?:\/\//.test(url) ? url : 'https://example.com'
    if (p.homepage === 'https://example.com') warn('Set "homepage" in package.json: the .deb installer shows it.')
  }
  p.scripts ??= {}
  // Keep the old web scripts under web:*, pointed at renderer/.
  for (const s of ['dev', 'build', 'start']) {
    if (p.scripts[s] && !p.scripts[`web:${s}`]) p.scripts[`web:${s}`] = p.scripts[s].replace(/\bnext (dev|build|start)\b/, 'next $1 renderer')
  }
  if (p.scripts.lint) p.scripts.lint = p.scripts.lint.replace(/\bnext lint\b/, 'next lint renderer')
  Object.assign(p.scripts, {
    dev: 'node scripts/electron-run.mjs dev',
    build: 'node scripts/electron-run.mjs build',
    start: 'node scripts/electron-run.mjs start',
    postinstall: p.scripts.postinstall
      ? `${p.scripts.postinstall} && electron-builder install-app-deps`
      : 'electron-builder install-app-deps',
  })
  // Everything already in "dependencies" is bundled into the static export, so it moves to
  // devDependencies: electron-builder would otherwise pack all of it (next, react…) into the app.
  p.devDependencies = { ...p.devDependencies, ...p.dependencies }
  p.dependencies = {}
  for (const d of ['electron-serve', 'electron-store', 'electron-updater']) p.dependencies[d] = tv(d)
  for (const d of ['electron', 'electron-builder', 'nextron', 'serve']) p.devDependencies[d] ??= tv(d)
  p.devDependencies = sortKeys(p.devDependencies)
  fs.writeFileSync(R('package.json'), `${JSON.stringify(p, null, 2)}\n`)
})

plan(`write ${MANIFEST} (lets --revert undo this; commit it)`, () =>
  fs.writeFileSync(R(MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`),
)

// ---------------------------------------------------------------- static export check, BEFORE changing anything
// nextron loads a static export: plain HTML files, no Next.js server. An app that needs a
// server would convert "fine" and then fail to build or silently lose features, so stop here.
const findings = scanForServerFeatures()
if (findings.length) {
  console.log('')
  warn('This app uses features that need a running Next.js server:')
  for (const f of findings) console.log(`  ✗ ${f}`)
  console.log(`
  A nextron app loads a static export (plain HTML, no server), so these would
  stop the build or stop working.${DRY ? '' : ' Nothing was changed.'}

  What you can do:
    • Rework them for a static app: move server logic to the Electron main process
      and call it with window.ipc.invoke(...), add generateStaticParams() to dynamic
      routes, do auth checks on the client. Then run this again.
    • Convert anyway and fix them afterwards:  --ignore-server
`)
  if (!DRY && !IGNORE_SERVER) process.exit(1)
}

// ---------------------------------------------------------------- run
log(`${DRY ? 'Dry run for' : 'Converting'} ${ROOT}`)
for (const a of actions) {
  console.log(`  • ${a.desc}`)
  if (!DRY) a.fn()
}

if (DRY) {
  log('Dry run: nothing was changed.')
  process.exit(0)
}

const pm = exists(R('pnpm-lock.yaml')) ? 'pnpm' : exists(R('yarn.lock')) ? 'yarn' : exists(R('bun.lock')) || exists(R('bun.lockb')) ? 'bun' : 'npm'
if (!SKIP_INSTALL) {
  log(`Installing packages with ${pm}…`)
  const r = spawnSync(pm, ['install'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) warn(`"${pm} install" failed. Fix the error above, then run it again in ${ROOT}.`)
}
if (pm === 'pnpm') warn('pnpm: allow the electron build scripts (pnpm approve-builds) and consider node-linker=hoisted in .npmrc.')

if (popupManual.length) {
  warn(`Add the download popup to ${popupManual[0]} by hand:
      ${popupManual[1]}
      …and put <DesktopDownload /> just before </body>.`)
}

const npmRun = pm === 'npm' ? 'npm run' : pm
log(`Done. In ${ROOT}:
    ${npmRun} dev --desktop     desktop app with hot reload
    ${npmRun} dev               the web app in your browser
    ${npmRun} build             installers in dist/
  Main process: main/main.js · Splash: renderer/public/splash.html · Icons: resources/
  Settings (DevTools, splash, download popup): see .env.example
  Undo everything: npx next-to-nextron --revert ${path.relative(process.cwd(), ROOT) || '.'}`)

// ---------------------------------------------------------------- utils
function titleCase(s) {
  return String(s).replace(/^@[^/]+\//, '').split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}
function sortKeys(o) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))
}

// Static export can't run server code. List what will break so the user can fix it.
function scanForServerFeatures() {
  const out = []
  const files = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.next', '.git', 'out'].includes(e.name)) continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(m?[jt]sx?)$/.test(e.name)) files.push(p)
    }
  }
  for (const name of toMove) {
    const p = R(name)
    if (fs.statSync(p).isDirectory()) walk(p)
    else if (/\.(m?[jt]sx?)$/.test(name)) files.push(p)
  }
  const rel = (p) => path.relative(ROOT, p)
  const hit = (msg, list) => list.length && out.push(`${msg}:\n        ${list.slice(0, 8).map(rel).join('\n        ')}${list.length > 8 ? '\n        …' : ''}`)

  hit('API route handlers (route.ts) only work with static GET responses in a static export', files.filter((f) => /[/\\]route\.m?[jt]sx?$/.test(f)))
  hit('pages/api routes do not exist in a static export', files.filter((f) => /[/\\]pages[/\\]api[/\\]/.test(f)))
  hit('middleware / proxy does not run in a static export', files.filter((f) => /^(src[/\\])?(middleware|proxy)\.m?[jt]s$/.test(rel(f))))
  const read = (f) => fs.readFileSync(f, 'utf8')
  hit('Server Actions ("use server") need a server: move that logic to the main process over IPC', files.filter((f) => /['"]use server['"]/.test(read(f))))
  hit('cookies()/headers() from next/headers need a server', files.filter((f) => /from ['"]next\/headers['"]/.test(read(f))))
  hit("'use cache' needs cacheComponents, which a static export turns off: remove the directive", files.filter((f) => /['"]use cache(:[\w-]+)?['"]/.test(read(f))))
  hit('getServerSideProps needs a server', files.filter((f) => /getServerSideProps/.test(read(f))))
  hit("'server-only' modules run only on a server", files.filter((f) => /from ['"]server-only['"]|import ['"]server-only['"]/.test(read(f))))
  const AUTH = ['next-auth', '@auth/nextjs', '@clerk/nextjs', '@supabase/ssr', '@supabase/auth-helpers-nextjs', 'iron-session', 'better-auth', 'lucia', '@kinde-oss/kinde-auth-nextjs', '@workos-inc/authkit-nextjs']
  const authDeps = AUTH.filter((d) => allDeps[d])
  if (authDeps.length) out.push(`Server-side auth (${authDeps.join(', ')}) needs a server: sign-in callbacks, sessions and protected pages won't work`)
  const dynamic = files.filter((f) => /[/\\]\[[^/\\]+\][/\\]page\.m?[jt]sx?$/.test(f) && !/generateStaticParams/.test(read(f)))
  hit('Dynamic routes need generateStaticParams() in a static export', dynamic)
  return out
}
