# next-to-nextron

Turn an existing **Next.js** app into an **Electron desktop app** (with [nextron](https://github.com/saltyshiomix/nextron)), using the setup from [nextjs-app-router-electron](https://github.com/aamshaegar/NextronJS-app-router): a splash screen, a window that remembers its size, an app menu, a tray icon, auto-updates and safe IPC.

```bash
cd my-next-app
git commit -am "before electron"     # files are moved: commit first
npx next-to-nextron .                # or: npx next-to-nextron ./path/to/app
npm run dev --desktop
```

Options: `--dry-run` (show the plan, change nothing), `--force` (allow uncommitted changes or no git), `--skip-install`.

## What it changes

| Before | After |
|---|---|
| `app/`, `src/`, `public/`, `next.config.*`, `tsconfig.json`, … | moved into `renderer/` (relative imports and `@/` aliases keep working) |
| `next.config.ts` | renamed `next.config.original.ts`; a new `next.config.ts` adds `output: 'export'`, `distDir: '../app'`, `images.unoptimized` |
| — | `main/` (Electron main process + preload), `renderer/public/splash.html`, `electron-builder.yml`, `resources/` icons, `scripts/electron-run.mjs` |
| `dev` / `build` / `start` scripts | desktop versions; the old ones are kept as `web:dev`, `web:build`, `web:start` |
| `dependencies` | moved to `devDependencies` (they are bundled into the static export), plus `electron-serve`, `electron-store`, `electron-updater`; `electron`, `electron-builder`, `nextron` added |

README, lockfiles, ESLint/Prettier configs, `.github/`, `docs/` and `scripts/` stay at the root.

## Commands after converting

| Command | What it does |
|---|---|
| `npm run dev --desktop` | Electron + Next dev server, hot reload |
| `npm run dev` | the web app in your browser |
| `npm run start --desktop` | production build in Electron, no installers |
| `npm run build` | installers in `dist/` |

## Static export limits

Electron loads static files, so code that needs a Next.js server will not work. The tool lists what it finds:
Server Actions, `cookies()`/`headers()`, middleware/proxy, API routes, `getServerSideProps`, and dynamic routes without `generateStaticParams()`.
Move that logic to the main process and call it with `window.ipc.invoke(...)`.

Full guide: https://aamshaegar.github.io/NextronJS-app-router/guide/convert
