// npx next-to-nextron --update <path>
// Brings an already converted app up to date with this version of next-to-nextron:
// regenerates the files the converter owns (main/, splash, run script, nextron.config,
// .env.example, the download popup, the next.config wrapper…).
//   - a file you never edited is replaced
//   - a file you edited is left alone and its diff is shown (--overwrite replaces it)
//   - a file you deleted stays deleted
//   - a file that's new in this version is added
// Never touched: your app in renderer/ (except those files), electron-builder.yml, icons.
import { execSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { componentFile, hash, ownedFiles, titleCase } from './generate.mjs'

const MANIFEST = '.next-to-nextron.json'
const CONFIG_NAMES = ['next.config.original.ts', 'next.config.original.mts', 'next.config.original.mjs', 'next.config.original.js', 'next.config.original.cjs']

const log = (m) => console.log(`\x1b[36m[update]\x1b[0m ${m}`)
const warn = (m) => console.log(`\x1b[33m[update] warning:\x1b[0m ${m}`)
const fail = (m) => {
  console.error(`\x1b[31m[update]\x1b[0m ${m}`)
  process.exit(1)
}

export function update(ROOT, TEMPLATE, toolVersion, { dry, force, overwrite, skipInstall }) {
  const R = (...p) => path.join(ROOT, ...p)
  const exists = (p) => fs.existsSync(p)

  // ---------------------------------------------------------------- checks
  if (!exists(R('package.json'))) fail(`No package.json in ${ROOT}`)
  if (!exists(R('renderer')) || !exists(R('main', 'main.js'))) {
    fail('This app does not look converted (no renderer/ or main/main.js). Convert it first: npx next-to-nextron <path>')
  }
  if (exists(R('.git')) && !force && !dry) {
    const dirty = execSync('git status --porcelain', { cwd: ROOT }).toString().trim()
    if (dirty) fail('The app has uncommitted changes. Commit them first (or pass --force).')
  }
  if (!exists(R('.git')) && !force && !dry) {
    fail('The app is not a git repository, so the update could not be undone. Back it up and pass --force.')
  }

  const pkg = JSON.parse(fs.readFileSync(R('package.json'), 'utf8'))
  const hadManifest = exists(R(MANIFEST))
  const m = hadManifest
    ? JSON.parse(fs.readFileSync(R(MANIFEST), 'utf8'))
    : // Converted before 0.1.5: no record. Start one, so --update and --revert work from now on.
      { version: 1, adopted: true, moved: [], config: null, created: [], hashes: {}, layout: null, gitignore: [], packageJson: null }
  m.hashes ??= {}
  if (!hadManifest) {
    warn(`No ${MANIFEST}: converted with an older version. Files that differ from this version are treated as edited by you.`)
  }

  // Rebuild the settings the converter used.
  const renamed = m.config?.renamed || CONFIG_NAMES.find((n) => exists(R('renderer', n)))
  const config = renamed ? { original: m.config?.original || renamed.replace('next.config.original.', 'next.config.'), renamed } : null
  const ctx = {
    isModule: pkg.type === 'module',
    productName: pkg.productName || titleCase(pkg.name || path.basename(ROOT)),
    filePrefix: String(pkg.name || 'app'),
    isTs: exists(R('renderer', 'tsconfig.json')),
    compDir: exists(R('renderer', 'src')) ? 'renderer/src/components' : 'renderer/components',
    config,
  }
  if (!m.config && config) m.config = config
  const files = ownedFiles(TEMPLATE, ctx)

  // A nextron.config you wrote yourself (not ours) stays yours.
  if (['nextron.config.js', 'nextron.config.ts', 'nextron.config.mts'].some((n) => exists(R(n))) && !exists(R('nextron.config.mjs'))) {
    files.delete('nextron.config.mjs')
    warn('You have your own nextron.config: add the DEVTOOLS/SPLASH webpack setting from the template by hand.')
  }

  // ---------------------------------------------------------------- compare
  const result = { updated: [], added: [], same: [], edited: [], deleted: [] }
  for (const [rel, content] of files) {
    if (!exists(R(rel))) {
      // In the record but gone: you deleted it. Not in the record: new in this version.
      if (m.created.includes(rel)) result.deleted.push(rel)
      else result.added.push(rel)
      continue
    }
    const current = fs.readFileSync(R(rel), 'utf8')
    if (current === content) result.same.push(rel)
    else if (m.hashes[rel] === hash(current) || overwrite) result.updated.push(rel)
    else result.edited.push(rel)
  }

  // package.json: add packages the desktop app needs that are missing (never removes or downgrades).
  const tplPkg = JSON.parse(fs.readFileSync(path.join(TEMPLATE, 'package.json'), 'utf8'))
  const v = (d) => tplPkg.dependencies?.[d] || tplPkg.devDependencies?.[d]
  const has = (d) => pkg.dependencies?.[d] || pkg.devDependencies?.[d]
  const missingDeps = ['electron-serve', 'electron-store', 'electron-updater'].filter((d) => !has(d))
  const missingDevDeps = ['electron', 'electron-builder', 'nextron', 'serve'].filter((d) => !has(d))

  // ---------------------------------------------------------------- report
  log(`${dry ? 'Dry run: updating' : 'Updating'} ${ROOT} to next-to-nextron ${toolVersion}${m.tool ? ` (converted with ${m.tool})` : ''}`)
  const list = (label, arr) => arr.length && console.log(`  ${label}\n${arr.map((r) => `      ${r}`).join('\n')}`)
  list(overwrite ? '• update (including files you edited, --overwrite):' : '• update (you never edited them):', result.updated)
  list('• add (new in this version):', result.added)
  list('• skip, you deleted them:', result.deleted)
  list('• skip, you edited them (diff below; --overwrite replaces them):', result.edited)
  if (missingDeps.length || missingDevDeps.length) list('• add to package.json:', [...missingDeps, ...missingDevDeps])
  if (!result.updated.length && !result.added.length && !missingDeps.length && !missingDevDeps.length) {
    log(result.edited.length ? 'Nothing to update automatically.' : 'Already up to date.')
  }

  // Show what changed in the files you edited.
  for (const rel of result.edited) {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'next-to-nextron-')), path.basename(rel))
    fs.writeFileSync(tmp, files.get(rel))
    console.log(`\n\x1b[1m--- ${rel}: yours (-) vs. this version (+)\x1b[0m`)
    spawnSync('git', ['--no-pager', 'diff', '--no-index', '--color=always', R(rel), tmp], { stdio: 'inherit' })
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true })
  }
  if (dry) return log('Dry run: nothing was changed.')

  // ---------------------------------------------------------------- apply
  for (const rel of [...result.updated, ...result.added]) {
    fs.mkdirSync(path.dirname(R(rel)), { recursive: true })
    fs.writeFileSync(R(rel), files.get(rel))
    m.hashes[rel] = hash(files.get(rel))
    if (!m.created.includes(rel)) m.created.push(rel)
  }
  // Files already identical: record them, so later updates know they are unedited.
  for (const rel of result.same) {
    m.hashes[rel] = hash(files.get(rel))
    if (!m.created.includes(rel)) m.created.push(rel)
  }

  if (missingDeps.length || missingDevDeps.length) {
    pkg.dependencies ??= {}
    pkg.devDependencies ??= {}
    for (const d of missingDeps) pkg.dependencies[d] = v(d)
    for (const d of missingDevDeps) pkg.devDependencies[d] = v(d)
    fs.writeFileSync(R('package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
  }

  m.tool = toolVersion
  fs.writeFileSync(R(MANIFEST), `${JSON.stringify(m, null, 2)}\n`)

  // The popup component was added, but the old conversion never put it in the layout.
  const comp = componentFile(ctx)
  if (result.added.includes(comp)) {
    warn(`New: the website download popup (${comp}). To use it, add to your root layout:
      import { DesktopDownload } from '<path to>/components/desktop-download'
      …and put <DesktopDownload /> just before </body>. Settings: .env.example`)
  }
  if (result.added.includes('nextron.config.mjs') || result.updated.includes('nextron.config.mjs')) {
    log('DEVTOOLS and SPLASH from .env now apply to the installed app too (see .env.example).')
  }

  const pm = exists(R('pnpm-lock.yaml')) ? 'pnpm' : exists(R('yarn.lock')) ? 'yarn' : exists(R('bun.lock')) || exists(R('bun.lockb')) ? 'bun' : 'npm'
  if ((missingDeps.length || missingDevDeps.length) && !skipInstall) {
    log(`Installing packages with ${pm}…`)
    const r = spawnSync(pm, ['install'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' })
    if (r.status !== 0) warn(`"${pm} install" failed. Run it again in ${ROOT}.`)
  }
  log(`Done. Review the changes with "git diff", then try "${pm === 'npm' ? 'npm run' : pm} dev --desktop".`)
  if (result.edited.length) log(`${result.edited.length} edited file(s) were kept: merge the diff above by hand, or run again with --overwrite.`)
}
