# next-to-nextron

Turn an existing **Next.js** app into an **Electron desktop app** with one command.

It uses [nextron](https://github.com/saltyshiomix/nextron) and the setup from [nextjs-app-router-electron](https://github.com/aamshaegar/NextronJS-app-router):

- a **splash screen** with a progress bar
- a main window that **remembers its size and position**
- an **app menu** and a **tray icon**
- **auto-updates** from GitHub Releases
- safe **IPC** between your pages and Electron (`window.ipc`)
- **installers** for Linux (AppImage + .deb), macOS and Windows (electron-builder)
- a **"Get the desktop app" popup** for your website, off until you turn it on

Your app keeps working in the browser too.

---

## Contents

1. [Requirements](#requirements)
2. [Quick start](#quick-start)
3. [Options](#options)
4. [What it changes](#what-it-changes)
5. [Commands after converting](#commands-after-converting)
6. [Talking to Electron from your pages](#talking-to-electron-from-your-pages)
7. [Fixing static export warnings](#fixing-static-export-warnings)
8. [Customizing the desktop app](#customizing-the-desktop-app)
9. [Building installers](#building-installers)
10. [Update a converted app](#update-a-converted-app)
11. [Undoing the conversion](#undoing-the-conversion)
12. [Troubleshooting](#troubleshooting)

---

## Requirements

- Node.js **20.11** or later
- A Next.js **13+** app (App Router or Pages Router)
- The app in a **git** repository with no uncommitted changes, so you can undo the conversion

---

## Quick start

```bash
cd my-next-app
git add -A && git commit -m "Before Electron"   # files are moved: commit first

npx next-to-nextron . --dry-run   # 1. see what will change (nothing is modified)
npx next-to-nextron .             # 2. convert and install packages
npm run dev --desktop             # 3. open the desktop app
```

You can also point it at another folder: `npx next-to-nextron ../path/to/my-next-app`.

### Starting from scratch

No Next.js app yet? `--new` creates one with `create-next-app` (App Router, TypeScript, Tailwind, ESLint) and converts it in one go:

```bash
npx next-to-nextron --new my-app
cd my-app
npm run dev --desktop
```

---

## Options

| Option | What it does |
|---|---|
| `--dry-run` | Prints every step and warning, changes nothing |
| `--force` | Runs even if the app has uncommitted changes or isn't in git |
| `--update` | Brings a converted app up to date with this version (see [below](#update-a-converted-app)) |
| `--overwrite` | With `--update`: also replace files you edited |
| `--revert` | Undoes a conversion: `npx next-to-nextron --revert ./my-app` (see [below](#undoing-the-conversion)) |
| `--new` | Creates the app first with `create-next-app`, then converts it: `npx next-to-nextron --new my-app` |
| `--ignore-server` | Converts even if the app uses server-only features (see [below](#fixing-static-export-warnings)) |
| `--skip-install` | Doesn't run `npm install` (or pnpm / yarn / bun) at the end |
| `--help` | Shows the usage |

The package manager is detected from your lockfile.

---

## What it changes

### Folder layout

```text
Before                         After
my-next-app/                   my-next-app/
├─ app/ or src/                ├─ main/                  ← NEW: Electron main process
├─ public/                     │  ├─ main.js             (startup, windows, IPC handlers)
├─ components/                 │  ├─ preload.js          (exposes window.ipc)
├─ next.config.ts              │  └─ helpers/            (window, splash, menu, tray, updater)
├─ tsconfig.json               ├─ renderer/              ← your Next.js app, moved here
├─ package.json                │  ├─ app/ or src/
└─ README.md                   │  ├─ public/
                               │  │  └─ splash.html      ← NEW: splash screen
                               │  ├─ components/
                               │  ├─ next.config.ts      ← NEW wrapper (Electron settings)
                               │  ├─ next.config.original.ts  ← your settings
                               │  └─ tsconfig.json
                               ├─ resources/             ← NEW: app icons
                               ├─ scripts/electron-run.mjs  ← NEW: dev/start/build runner
                               ├─ electron-builder.yml   ← NEW: installer settings
                               ├─ package.json           (updated)
                               └─ README.md
```

Your whole Next.js project moves into `renderer/`, so relative imports and `@/` path aliases keep working.

These stay at the root: `package.json`, lockfiles, `node_modules`, `.git`, `.gitignore`, `.github/`, `.vscode/`, `docs/`, `scripts/`, README/LICENSE/CHANGELOG, ESLint and Prettier configs.

### next.config

Electron loads plain files, so Next.js must do a **static export**. Your config is renamed to `next.config.original.*`, and a small wrapper adds:

```js
output: 'export',
distDir: process.env.NODE_ENV === 'production' ? '../app' : '.next',
trailingSlash: true,
images: { unoptimized: true },
```

If your config turns on `cacheComponents` or `partialPrefetching` (new `create-next-app` projects do), the wrapper turns them off: they need a Next.js server.

**Keep editing your own settings in `next.config.original.*`.** If your config exports a function, the wrapper stops with a message; merge the options above into it by hand.

### package.json

| Field | Change |
|---|---|
| `scripts.dev` / `build` / `start` | Desktop-aware versions (see below). Your old ones are kept as `web:dev`, `web:build`, `web:start` |
| `scripts.postinstall` | `electron-builder install-app-deps` (added after yours, if any) |
| `main` | `app/main.js` |
| `homepage`, `description` | Added if missing (the `.deb` installer needs them) |
| `dependencies` | Moved to `devDependencies`: they are bundled into the static export, and this stops electron-builder from packing Next and React into the app |
| new `dependencies` | `electron-serve`, `electron-store`, `electron-updater` |
| new `devDependencies` | `electron`, `electron-builder`, `nextron`, `serve` |

### Other files

- `.gitignore`: adds `/app/`, `/dist/`, `renderer/.next/`, `renderer/out/`
- TypeScript projects get `renderer/electron-ipc.d.ts` with the types for `window.ipc`

---

## Desktop download popup

Your **website** can offer the desktop app. The converter adds a `DesktopDownload` component, inserts it into your root layout, and lists its settings in `.env.example`. To turn it on, set these in `.env` (project root) or on your web host:

```bash
NEXT_PUBLIC_DESKTOP_DOWNLOAD=true
NEXT_PUBLIC_DESKTOP_RELEASES=https://github.com/<owner>/<repo>/releases
```

- It shows the right installer for Windows, macOS or Linux (`.deb` and AppImage).
- It is hidden inside the desktop app, on phones, and once dismissed.
- The installers come from **GitHub Releases**, never from `public/`. The file names have no version (`<name>-setup.exe`, `<name>-mac.dmg`, `<name>-linux.deb`, `<name>-linux.AppImage`), so `/releases/latest/download/<file>` always gets the newest.
- Publish a release with `GH_TOKEN=<token> npx nextron build --publish always`, after uncommenting `publish` in `electron-builder.yml`.

If the layout can't be edited safely, the tool prints the import and `<DesktopDownload />` line to add yourself.

Full guide: [Desktop download popup](https://aamshaegar.github.io/NextronJS-app-router/guide/desktop-download)

## Commands after converting

| Command | What it does |
|---|---|
| `npm run dev --desktop` | Desktop app in dev mode with hot reload and DevTools |
| `npm run dev` | Your web app in the browser at <http://localhost:3000> |
| `npm run start --desktop` | Production build running in Electron (no installers) |
| `npm run start` | Production static build served in the browser |
| `npm run build` | Production build plus installers in `dist/` |

### Settings (`.env`)

All settings are in one `.env` file at the project root. The converter adds `.env.example` with all of them:

| Variable | What it does |
|---|---|
| `DEVTOOLS` | Unset: DevTools open in dev, disabled in the installed app. `false`: closed in dev. `true`: also allowed in production |
| `SPLASH` | `false`: no splash screen, the main window opens as soon as it has loaded |
| `NEXT_PUBLIC_DESKTOP_DOWNLOAD` | `true`: show the download popup on the website |
| `NEXT_PUBLIC_DESKTOP_RELEASES` | Your GitHub Releases URL, for the popup |

`DEVTOOLS` and `SPLASH` are written into the app when it is built (`nextron.config.mjs`), so they also apply to the installed app. Restart `npm run dev --desktop`, or rebuild, after changing them. Your own `.env` files keep working in `renderer/`, and `renderer/next.config` also reads the root `.env`.

`PORT=4000 npm run dev` changes the port, and `BROWSER=none npm run dev` doesn't open the browser.

With pnpm, yarn or bun, use `pnpm dev --desktop` and so on.

---

## Talking to Electron from your pages

`window.ipc` exists **only inside Electron**, so always check for it. Use it in Client Components (`'use client'`).

**Send a message (fire and forget):**

```js
window.ipc?.send('message', 'Hello')
```

**Ask the main process and wait for the answer:**

```js
// page
const version = await window.ipc?.invoke('app:version')

// main/main.js (already included)
ipcMain.handle('app:version', () => app.getVersion())
```

**Listen to the main process:**

```js
'use client'
import { useEffect } from 'react'

useEffect(() => {
  if (!window.ipc) return
  return window.ipc.on('updater:status', ({ status }) => console.log(status)) // returns unsubscribe
}, [])
```

Add your own handlers in `main/main.js` with `ipcMain.handle(...)` (to answer `invoke`) or `ipcMain.on(...)` (to receive `send`).

---

## Fixing static export warnings

A static export has **no Next.js server**. Before changing anything, the converter scans your code. If it finds any of the features below, it **stops without touching your files** and lists them. Fix them and run it again, or pass `--ignore-server` to convert anyway and fix them afterwards.

Apps built around a server (for example NextAuth login, API routes and a `proxy.js` that protects pages) can't become a static app without being reworked.

| Warning | Fix |
|---|---|
| Server Actions (`'use server'`) | Move the logic to `main/main.js` and call it with `window.ipc.invoke(...)` |
| `cookies()` / `headers()` from `next/headers` | Use `localStorage`, or keep the data in the main process (e.g. `electron-store`) |
| Middleware / proxy | Do the check in the page or in a layout on the client |
| API routes (`route.ts`, `pages/api`) | Move them to IPC handlers in the main process |
| Server-side auth (`next-auth`, Clerk, Supabase SSR, iron-session, better-auth…) | Sign in on the client, or in the main process, and keep the session there |
| `server-only` imports | Move that code to the main process |
| `'use cache'` | Remove it: Cache Components are off in a static export |
| `getServerSideProps` | Use `getStaticProps` or fetch on the client |
| Dynamic routes without `generateStaticParams()` | Add `generateStaticParams()`, or use a query string (`/post?id=1`) |

Example for a dynamic route:

```tsx
// renderer/app/blog/[slug]/page.tsx
export function generateStaticParams() {
  return [{ slug: 'hello' }, { slug: 'world' }]
}
```

The main process is plain Node.js, so it can read files, use databases, call APIs with secrets, and so on.

---

## Customizing the desktop app

| What | Where |
|---|---|
| Window size, startup steps, IPC handlers | `main/main.js` |
| DevTools on/off, splash on/off | `DEVTOOLS`, `SPLASH` in `.env` (root) |
| Splash screen look and text | `renderer/public/splash.html` |
| Splash progress steps | `splash.progress(…)` calls in `main/main.js` |
| App menu | `main/helpers/menu.js` |
| Tray icon and menu | `main/helpers/tray.js`, `renderer/public/tray.png` |
| App icons | `resources/icon.png` (Linux), `icon.icns` (macOS), `icon.ico` (Windows) |
| App name, id, installer settings | `electron-builder.yml` |
| Auto-updates | uncomment `publish` in `electron-builder.yml` |

---

## Building installers

```bash
npm run build                 # installers for your current OS in dist/
npx nextron build --win       # or --mac / --linux
```

**Code signing:** set `CSC_LINK` and `CSC_KEY_PASSWORD` (plus `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` for macOS notarization) as environment variables. Without them, builds are unsigned.

**Auto-updates:** uncomment the `publish` block in `electron-builder.yml`, set your GitHub owner and repo, then publish with:

```bash
GH_TOKEN=<token> npx nextron build --publish always
```

---

## Update a converted app

New versions of `next-to-nextron` don't change apps you already converted. To get the new features:

```bash
npx next-to-nextron@latest --update ./my-app --dry-run   # see what would change
npx next-to-nextron@latest --update ./my-app
```

It refreshes the files the converter owns: `main/`, the splash, `scripts/electron-run.mjs`, `nextron.config.mjs`, `.env.example`, the download popup and the `next.config` wrapper. When converting, it saves a fingerprint of each file, so it knows which ones you changed:

| The file… | What `--update` does |
|---|---|
| is unchanged since the conversion | replaces it with the new version |
| was edited by you | keeps yours and shows the diff (`--overwrite` replaces it) |
| was deleted by you | leaves it deleted |
| is new in this version | adds it |

It also adds missing Electron packages to `package.json`. It never touches the rest of your app, `electron-builder.yml` or your icons. It needs a clean git working tree (or `--force`), so you can review everything with `git diff`.

**Apps converted before 0.1.5** have no `.next-to-nextron.json`. `--update` still works: files that differ from the new version count as edited by you, and it creates the record, so later `--update` and `--revert` runs work normally.

## Undoing the conversion

```bash
npx next-to-nextron --revert ./my-app --dry-run   # see what will happen
npx next-to-nextron --revert ./my-app
```

The converter records what it did in `.next-to-nextron.json` (commit it). `--revert` uses it to:

- move everything in `renderer/` back to the root, **including files you added after converting**
- rename `next.config.original.*` back, and remove `<DesktopDownload />` from your layout
- delete what the converter added: `main/`, the splash, the popup, `electron-builder.yml`, icons, `nextron.config.mjs`, `.env.example`, build output (`app/`, `dist/`)
- restore `package.json` (scripts, fields, dependencies back in `dependencies`) and `.gitignore`, **keeping packages you added since**
- run the install again

Like the conversion, it needs a clean git working tree (or `--force`). Apps converted before version 0.1.5 have no record: run `--update` once to create it (`package.json` then has to be restored by hand), or go back to the commit before the conversion with git.

## Troubleshooting

| Problem | Fix |
|---|---|
| `renderer/ already exists` | The app looks converted already |
| `The target has uncommitted changes` | Commit first, or pass `--force` |
| `next.config exports a function` | Make `next.config.original.*` export an object, or merge the Electron options by hand |
| Build error about `output: 'export'` | Check the warnings list above; one of those features is used |
| Blank window in dev | Wait for `next dev` to finish compiling, then reload (Ctrl+R) |
| pnpm: Electron doesn't start | Run `pnpm approve-builds` and add `node-linker=hoisted` to `.npmrc` |
| `--revert`: "exist both in renderer/ and at the root" | Move or delete one of the two copies, then run it again |
| Popup doesn't show | Check both env variables are set **at build time**, you're not in the desktop app, and clear `desktop-download-dismissed` from localStorage |
| Images don't load | Use paths from `public/` (`/logo.png`); the image optimizer is off in Electron |

---

- Full documentation: <https://aamshaegar.github.io/NextronJS-app-router/guide/convert>
- Source and issues: <https://github.com/aamshaegar/NextronJS-app-router>

License: MIT
