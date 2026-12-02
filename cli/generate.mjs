// The files next-to-nextron owns in a converted app, generated from the template.
// Used by the converter (first time) and by --update (to refresh them later), so both
// always produce exactly the same content.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const hash = (content) => crypto.createHash('sha256').update(content).digest('hex')

export const titleCase = (s) =>
  String(s).replace(/^@[^/]+\//, '').split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')

/**
 * @param {string} TEMPLATE  folder with the template files (repo root or bundled copy)
 * @param {object} ctx
 *   isModule     package.json "type" is "module"
 *   productName  shown on the splash
 *   filePrefix   package.json "name" (installer file names)
 *   isTs         TypeScript project
 *   compDir      'renderer/components' or 'renderer/src/components'
 *   config       { original, renamed } when the user had a next.config, else null
 * @returns {Map<string, string>} path relative to the app root → file content
 */
export function ownedFiles(TEMPLATE, ctx) {
  const files = new Map()
  const tpl = (rel) => fs.readFileSync(path.join(TEMPLATE, rel), 'utf8')

  // next.config: a wrapper around the user's config, or a fresh one.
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
  const wrapperName = configFileName(ctx.config)
  if (ctx.config) {
    const { renamed } = ctx.config
    const isTsConfig = /\.m?ts$/.test(renamed)
    const importPath = isTsConfig ? `./${renamed.replace(/\.m?ts$/, '')}` : `./${renamed}`
    files.set(
      `renderer/${wrapperName}`,
      `${loadRootEnv}
// Added by the nextron converter. Your own settings are in ${renamed}:
// edit them there. This file adds the options Electron needs on top.
import userConfig from '${importPath}'

if (typeof userConfig === 'function') {
  throw new Error(
    'next.config exports a function. Make ${renamed} export a plain object, ' +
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
    files.set(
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

  // Main process.
  const helpers = fs.readdirSync(path.join(TEMPLATE, 'main', 'helpers')).map((f) => `helpers/${f}`)
  for (const f of ['main.js', 'preload.js', ...helpers]) {
    let src = tpl(`main/${f}`)
    // The splash is a plain HTML file in public/, so it works with any root layout.
    src = src.replace("routeURL('/splash')", "routeURL('/splash.html')")
    // In a CommonJS package nextron bundles main as UMD, where import.meta is not available.
    if (!ctx.isModule) src = src.replaceAll('import.meta.dirname', '__dirname')
    if (f === 'helpers/menu.js') {
      src = src.replace(/\s*\{\s*label: 'Learn more',[\s\S]*?\},\n/, '\n')
      src = src.replace("import { app, Menu, shell } from 'electron'", "import { app, Menu } from 'electron'")
    }
    files.set(`main/${f}`, src)
  }

  files.set(
    'renderer/public/splash.html',
    fs.readFileSync(path.join(import.meta.dirname, 'splash.html'), 'utf8').replace('__APP_NAME__', JSON.stringify(ctx.productName)),
  )
  files.set('scripts/electron-run.mjs', tpl('scripts/run.mjs'))
  // Bakes DEVTOOLS / SPLASH from .env into the main process (.mjs works in CommonJS and ESM packages).
  files.set('nextron.config.mjs', tpl('nextron.config.js'))
  files.set(
    '.env.example',
    tpl('.env.example')
      .replace('renderer/next.config.js', `renderer/${wrapperName}`)
      .replace('renderer/components/desktop-download.jsx', 'the DesktopDownload component')
      .replace('nextron.config.js', 'nextron.config.mjs')
      .replace(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/releases/, 'https://github.com/<owner>/<repo>/releases'),
  )

  if (ctx.isTs) {
    files.set(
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

  files.set(
    componentFile(ctx),
    tpl('renderer/components/desktop-download.jsx').replace(
      "const FILE_PREFIX = 'nextjs-app-router-electron'",
      `const FILE_PREFIX = ${JSON.stringify(ctx.filePrefix)}`,
    ),
  )
  return files
}

export const configFileName = (config) => (config && /\.m?ts$/.test(config.renamed) ? 'next.config.ts' : 'next.config.mjs')
export const componentFile = (ctx) => `${ctx.compDir}/desktop-download.${ctx.isTs ? 'tsx' : 'jsx'}`
