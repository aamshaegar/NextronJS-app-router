// npx next-to-nextron --revert <path>
// Undoes a conversion using the record the converter left in .next-to-nextron.json:
// moves the app back out of renderer/, restores next.config and package.json, and
// removes what the converter added. Work done since the conversion is kept: files you
// added to renderer/ move back too, and only the converter's own edits are undone.
import { execSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const MANIFEST = '.next-to-nextron.json'
const ELECTRON_DEPS = ['electron-serve', 'electron-store', 'electron-updater']
const ELECTRON_DEV_DEPS = ['electron', 'electron-builder', 'nextron', 'serve']
const PKG_FIELDS = ['main', 'desktopName', 'productName', 'description', 'homepage']
const PKG_SCRIPTS = ['dev', 'build', 'start', 'postinstall', 'lint']

const log = (m) => console.log(`\x1b[36m[revert]\x1b[0m ${m}`)
const warn = (m) => console.log(`\x1b[33m[revert] warning:\x1b[0m ${m}`)
const fail = (m) => {
  console.error(`\x1b[31m[revert]\x1b[0m ${m}`)
  process.exit(1)
}

export function revert(ROOT, { dry, force, skipInstall }) {
  const R = (...p) => path.join(ROOT, ...p)
  const exists = (p) => fs.existsSync(p)

  // ---------------------------------------------------------------- checks
  if (!exists(R(MANIFEST))) {
    fail(
      `No ${MANIFEST} in ${ROOT}: this app was not converted by next-to-nextron 0.1.5 or later.\n` +
        '  Run --update once to create it, or go back to the commit before the conversion with git.',
    )
  }
  const m = JSON.parse(fs.readFileSync(R(MANIFEST), 'utf8'))
  if (!exists(R('renderer'))) fail('renderer/ is missing: nothing to move back.')
  if (exists(R('.git')) && !force && !dry) {
    const dirty = execSync('git status --porcelain', { cwd: ROOT }).toString().trim()
    if (dirty) fail('The app has uncommitted changes. Commit them first (or pass --force).')
  }
  if (!exists(R('.git')) && !force && !dry) {
    fail('The app is not a git repository, so the revert could not be undone. Back it up and pass --force.')
  }

  // Files the converter created. renderer/… paths are where they live now.
  const created = new Set(m.created)
  const createdInRenderer = new Set(m.created.filter((c) => c.startsWith('renderer/')).map((c) => c.slice('renderer/'.length)))

  // Everything in renderer/ goes back to the root, except the converter's files and build caches.
  const CACHES = new Set(['.next', 'out'])
  const toMoveBack = fs.readdirSync(R('renderer')).filter((n) => !CACHES.has(n) && !createdInRenderer.has(n))
  const conflicts = toMoveBack.filter((n) => exists(R(n)) && !created.has(n) && !['app', 'dist'].includes(n))
  if (conflicts.length) {
    fail(`These exist both in renderer/ and at the root, so they can't be moved back:\n    ${conflicts.join('\n    ')}`)
  }

  const actions = []
  const plan = (desc, fn) => actions.push({ desc, fn })
  const rm = (rel) => fs.rmSync(R(rel), { recursive: true, force: true })

  // ---------------------------------------------------------------- 1. build output
  // Root app/ and dist/ are nextron's build output (the real app/ folder is in renderer/).
  for (const out of ['app', 'dist']) if (exists(R(out))) plan(`delete build output ${out}/`, () => rm(out))
  for (const c of CACHES) if (exists(R('renderer', c))) plan(`delete renderer/${c}/ (build cache)`, () => rm(`renderer/${c}`))

  // ---------------------------------------------------------------- 2. undo the layout edit
  if (m.layout && exists(R(m.layout.file))) {
    plan(`remove <DesktopDownload /> from ${m.layout.file}`, () => {
      let src = fs.readFileSync(R(m.layout.file), 'utf8')
      src = src.replace(`${m.layout.import}\n`, '').replace(m.layout.import, '')
      src = src.replace(/\n[ \t]*<DesktopDownload \/>[ \t]*(?=\n)/g, '').replace(/<DesktopDownload \/>/g, '')
      fs.writeFileSync(R(m.layout.file), src)
    })
  }

  // ---------------------------------------------------------------- 3. delete what the converter added
  for (const rel of [...m.created].reverse()) {
    if (exists(R(rel))) plan(`delete ${rel}`, () => rm(rel))
  }
  plan('remove folders left empty', () => {
    const dirs = new Set()
    for (const rel of m.created) for (let d = path.dirname(rel); d !== '.'; d = path.dirname(d)) dirs.add(d)
    ;[...dirs]
      .filter((d) => d !== 'renderer')
      .sort((a, b) => b.length - a.length)
      .forEach((d) => {
        try {
          if (exists(R(d)) && fs.readdirSync(R(d)).length === 0) fs.rmdirSync(R(d))
        } catch {}
      })
  })

  // ---------------------------------------------------------------- 4. next.config back to its name
  if (m.config) {
    plan(`rename renderer/${m.config.renamed} → ${m.config.original}`, () =>
      fs.renameSync(R('renderer', m.config.renamed), R('renderer', m.config.original)),
    )
  }

  // ---------------------------------------------------------------- 5. move the app back to the root
  plan(`move back ${toMoveBack.length} items from renderer/ to the root`, () => {
    for (const n of fs.readdirSync(R('renderer'))) fs.renameSync(R('renderer', n), R(n))
    fs.rmdirSync(R('renderer'))
  })
  for (const n of toMoveBack) actions.at(-1).desc += `\n      ${n === m.config?.renamed ? m.config.original : n}`

  // ---------------------------------------------------------------- 6. .gitignore
  if (m.gitignore?.length && exists(R('.gitignore'))) {
    plan('remove the Electron lines from .gitignore', () => {
      if (m.gitignoreCreated) return rm('.gitignore')
      const remove = new Set([...m.gitignore, '# Electron (nextron)'])
      const out = fs
        .readFileSync(R('.gitignore'), 'utf8')
        .split('\n')
        .filter((l) => !remove.has(l))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trimEnd()
      fs.writeFileSync(R('.gitignore'), `${out}\n`)
    })
  }

  // ---------------------------------------------------------------- 7. package.json
  if (m.packageJson) {
    plan('restore package.json (scripts, fields, dependencies)', () => {
      const before = m.packageJson
      const p = JSON.parse(fs.readFileSync(R('package.json'), 'utf8'))
      const restore = (obj, key, value) => (value === undefined ? delete obj[key] : (obj[key] = value))

      for (const f of PKG_FIELDS) restore(p, f, before[f])
      p.scripts ??= {}
      for (const s of PKG_SCRIPTS) restore(p.scripts, s, before.scripts?.[s])
      for (const s of Object.keys(p.scripts)) if (s.startsWith('web:') && !before.scripts?.[s]) delete p.scripts[s]

      p.dependencies ??= {}
      p.devDependencies ??= {}
      for (const d of ELECTRON_DEPS) if (!before.dependencies?.[d]) delete p.dependencies[d]
      for (const d of ELECTRON_DEV_DEPS) if (!before.devDependencies?.[d]) delete p.devDependencies[d]
      // The converter moved "dependencies" to devDependencies: move them back (current versions).
      for (const d of Object.keys(before.dependencies || {})) {
        if (p.devDependencies[d] && !before.devDependencies?.[d]) {
          p.dependencies[d] = p.devDependencies[d]
          delete p.devDependencies[d]
        }
      }
      for (const k of ['dependencies', 'devDependencies']) {
        if (!Object.keys(p[k]).length && !before[k]) delete p[k]
        else p[k] = Object.fromEntries(Object.entries(p[k]).sort(([a], [b]) => a.localeCompare(b)))
      }
      if (!before.scripts && !Object.keys(p.scripts).length) delete p.scripts
      fs.writeFileSync(R('package.json'), `${JSON.stringify(p, null, 2)}\n`)
    })
  }

  if (!m.packageJson) {
    plan('package.json: not restored (converted before 0.1.5, so the original is unknown)', () =>
      warn(
        'Restore package.json by hand: scripts dev/build/start ("next dev"…), remove "main" and the Electron packages.\n' +
          '  Also delete what the old version added and could not be recorded, if you don\'t need it:\n' +
          '  electron-builder.yml, resources/ (app icons), public/tray.png, and its lines in .gitignore.',
      ),
    )
  }
  plan(`delete ${MANIFEST}`, () => rm(MANIFEST))

  // ---------------------------------------------------------------- run
  log(`${dry ? 'Dry run: reverting' : 'Reverting'} ${ROOT}`)
  for (const a of actions) {
    console.log(`  • ${a.desc}`)
    if (!dry) a.fn()
  }
  if (dry) return log('Dry run: nothing was changed.')

  const pm = exists(R('pnpm-lock.yaml')) ? 'pnpm' : exists(R('yarn.lock')) ? 'yarn' : exists(R('bun.lock')) || exists(R('bun.lockb')) ? 'bun' : 'npm'
  if (!skipInstall) {
    log(`Updating packages with ${pm}…`)
    const r = spawnSync(pm, ['install'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' })
    if (r.status !== 0) warn(`"${pm} install" failed. Run it again in ${ROOT}.`)
  }
  log(`Done: ${ROOT} is a plain Next.js app again. Check it with "${pm === 'npm' ? 'npm run' : pm} dev".`)
}
