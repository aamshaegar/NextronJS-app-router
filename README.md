# nextjs-app-router-electron

[![npm](https://img.shields.io/npm/v/next-to-nextron?label=next-to-nextron&logo=npm)](https://www.npmjs.com/package/next-to-nextron) [![npm downloads](https://img.shields.io/npm/dm/next-to-nextron)](https://www.npmjs.com/package/next-to-nextron) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A desktop app starter built with **Electron 43 + Next.js 16 (App Router) + React 19.2**, on top of [nextron](https://github.com/saltyshiomix/nextron).

📖 **Full documentation: https://aamshaegar.github.io/NextronJS-app-router/** (source in [`docs/`](docs/), built with VitePress)

It includes:

- 🚀 **A splash screen**: a frameless, transparent window with a progress bar driven by the main process
- 🧭 **The App Router** (`renderer/app/`) with route groups and two root layouts
- ⚛️ **React Compiler**, so you rarely need `useMemo` / `useCallback`
- 🌗 **A dark/light/system theme toggle** (Tailwind `dark:` variant, saved choice, no flash on load)
- 🎨 **Tailwind CSS v4**, ready to use next to CSS Modules
- ⚡ **Turbopack** (the default in Next 16) for dev and build
- 🎞 **`<ViewTransition>`** for animated page changes
- 🗂 **`<Activity>`** for hidden UI that keeps its state
- 🎯 **`useEffectEvent`** for effects without stale closures
- ⬇️ **A "Get the desktop app" popup** for the website, turned on with an env variable ([guide](https://aamshaegar.github.io/NextronJS-app-router/guide/desktop-download))
- 🔌 **A `useIpc()` hook** for type-free, safe IPC through `contextBridge`

### Already have a Next.js app?

```bash
npx next-to-nextron ./my-next-app
npx next-to-nextron --new my-app    # or start from scratch: create-next-app + convert
npx next-to-nextron --update ./my-next-app   # later: get new features of the tool
npx next-to-nextron --revert ./my-next-app   # undo: back to a plain Next.js app
```

This moves your app into `renderer/`, adds the Electron main process, splash screen and build config, and installs the packages. See the [npm package](https://www.npmjs.com/package/next-to-nextron), [cli/README.md](cli/README.md) or the [guide](https://aamshaegar.github.io/NextronJS-app-router/guide/convert).

---

## Table of contents

1. [Quick start](#1-quick-start)
2. [How it works](#2-how-it-works)
3. [Project structure](#3-project-structure)
4. [Creating pages](#4-creating-pages)
5. [Layouts and route groups](#5-layouts-and-route-groups)
6. [Server vs Client Components](#6-server-vs-client-components)
7. [Talking to Electron (IPC)](#7-talking-to-electron-ipc)
8. [The splash screen](#8-the-splash-screen)
9. [Opening new windows](#9-opening-new-windows)
10. [Next.js 16 features used](#10-nextjs-16-features-used)
11. [Styling](#11-styling)
12. [Building and packaging](#12-building-and-packaging)
13. [Rules and limitations](#13-rules-and-limitations)
14. [Troubleshooting](#14-troubleshooting)

---

## 1. Quick start

```bash
git clone git@github.com:aamshaegar/NextronJS-app-router.git
cd NextronJS-app-router
npm install
npm run dev               # Next.js only, opens http://localhost:3000 in your browser
npm run dev --desktop     # the desktop app (Electron) in dev mode, with hot reload
npm run start             # production build served on http://localhost:3000 in the browser
npm run start --desktop   # the desktop app with the production build (no installers)
npm run build             # full build plus installers in dist/
```

Requirements: Node.js 20 or later.

### Commands

| Command | What it does | URL / window |
|---|---|---|
| `npm run dev` | Next.js dev server only, with hot reload, opened in your browser | http://localhost:3000 |
| `npm run dev --desktop` | Desktop app in dev mode (`nextron`): Electron + Next dev server, DevTools open (`DEVTOOLS=false` to keep them closed) | Electron window |
| `npm run start` | Builds the static export and serves it as production, opened in your browser | http://localhost:3000 |
| `npm run start --desktop` | Builds `app/` (no installers) and runs Electron in production mode | Electron window |
| `npm run build` | Full build plus installers (AppImage + .deb on Linux) | `dist/` |
| `npm run docs:dev` | Documentation site with live reload | http://localhost:5173/NextronJS-app-router/ |
| `npm run docs:build` | Builds the documentation site | `docs/.vitepress/dist/` |

- All commands run through [`scripts/run.mjs`](scripts/run.mjs). npm passes `--desktop` to it as `npm_config_desktop=true`.
- **Next.js telemetry is disabled.** `scripts/run.mjs` sets `NEXT_TELEMETRY_DISABLED=1` for every command, so no anonymous usage data is sent. If you run `next` directly, outside the npm scripts, also run `npx next telemetry disable` once to switch it off for your machine.
- `PORT=4000 npm run dev` changes the port. `BROWSER=none npm run dev` doesn't open the browser.
- In the browser, `window.ipc` doesn't exist, so Electron-only features (such as the IPC button) do nothing there. Check `if (window.ipc)` before using it.
- `http://localhost:3000/` is the same home page the desktop app opens, and `/splash` shows the splash screen.
- **Settings** live in one `.env` file at the project root (copy [`.env.example`](.env.example)):
  - `DEVTOOLS`: DevTools open automatically only in dev, and are disabled in the installed app. `false` keeps them closed in dev, `true` allows them in production.
  - `SPLASH=false`: no splash screen, the main window opens as soon as it has loaded.
  - `NEXT_PUBLIC_DESKTOP_DOWNLOAD` / `NEXT_PUBLIC_DESKTOP_RELEASES`: the website's [download popup](https://aamshaegar.github.io/NextronJS-app-router/guide/desktop-download).

  `DEVTOOLS` and `SPLASH` are written into the app when it is built ([`nextron.config.js`](nextron.config.js)), so they apply to the installed app too.
- The VS Code debug task (`.vscode/tasks.json`) runs `npm run dev --desktop` and attaches to the main process on port 9292 and the renderer on port 5858.

---

## 2. How it works

An Electron app has two kinds of processes:

| Process | Folder | Runs | Can access |
|---|---|---|---|
| **Main** | `main/` | Node.js | File system, OS, windows, native APIs |
| **Renderer** | `renderer/` | Chromium (your Next.js UI) | DOM only, plus whatever `preload.js` exposes |

```
┌──────────────── main process (Node) ───────────────┐
│ main/main.js                                       │
│   ├─ creates splash window → loads /splash         │
│   ├─ creates main window (hidden) → loads /        │
│   └─ when ready: shows main, closes splash         │
└──────────────┬────────────────────────────────────┘
               │ IPC (window.ipc via preload.js)
┌──────────────▼──── renderer (Next.js 16) ─────────┐
│ renderer/app/**/page.jsx                           │
└────────────────────────────────────────────────────┘
```

- **Dev:** `nextron` starts `next dev` on port **3000** and Electron loads `http://localhost:3000/<route>`. To use another port, change `--renderer-port` in the `dev` script in `package.json`.
- **Prod:** Next does a **static export** into `app/`, and `electron-serve` serves it as `app://./<route>`.

[`main/helpers/routes.js`](main/helpers/routes.js) hides this difference. Always use `routeURL('/my-page')`.

---

## 3. Project structure

```
.
├── main/                       # Electron main process
│   ├── main.js                 # entry: app lifecycle, windows, IPC handlers
│   ├── preload.js              # bridge: exposes window.ipc to the renderer
│   └── helpers/
│       ├── create-window.js    # BrowserWindow that remembers size/position
│       ├── splash.js           # splash window + progress()
│       └── routes.js           # routeURL(): dev/prod URL resolver
│
├── renderer/                   # Next.js 16 app (App Router)
│   ├── app/
│   │   ├── (main)/             # route group: normal app windows
│   │   │   ├── layout.jsx      # root layout: nav + ViewTransition
│   │   │   ├── loading.jsx     # loading fallback (Suspense)
│   │   │   ├── page.jsx        # → / (home)
│   │   │   └── next/
│   │   │       ├── page.jsx    # → /next (Server Component)
│   │   │       └── panels.jsx  # client component (Activity demo)
│   │   └── (splash)/           # route group: splash window only
│   │       ├── layout.jsx      # transparent root layout
│   │       └── splash/page.jsx # → /splash
│   ├── components/
│   │   ├── use-ipc.js          # useIpc(channel, handler) hook
│   │   ├── theme-toggle.jsx    # dark/light/system toggle button
│   │   └── theme-script.js     # applies the saved theme before paint
│   ├── styles/                 # global CSS + CSS Modules
│   ├── public/                 # static files, served at /
│   └── next.config.js
│
├── resources/                  # app icons for electron-builder
├── electron-builder.yml        # packaging config (name, id, icons, targets)
├── app/                        # ⚠ build output (generated, git-ignored)
└── dist/                       # ⚠ installers (generated, git-ignored)
```

---

## 4. Creating pages

In the App Router, **a folder is a route** and **`page.jsx` makes it reachable**.

### Step by step: add a `/settings` page

**1.** Create `renderer/app/(main)/settings/page.jsx`:

```jsx
export const metadata = { title: 'Settings' }

export default function SettingsPage() {
  return <h1>Settings</h1>
}
```

**2.** Link to it from anywhere:

```jsx
import Link from 'next/link'
<Link href="/settings">Settings</Link>
```

**3.** (Optional) Add it to the nav in `renderer/app/(main)/layout.jsx`.

That's it. It inherits the nav, styles and page transition from the `(main)` layout.

### Special files

| File | Purpose |
|---|---|
| `page.jsx` | The UI for a route (required to make it reachable) |
| `layout.jsx` | Wraps the page and its child routes, and persists across navigation |
| `loading.jsx` | Shown while the segment loads |
| `error.jsx` | Error boundary for the segment (must be `'use client'`) |
| `not-found.jsx` | UI for `notFound()` |

### Nested routes

```
app/(main)/settings/page.jsx           → /settings
app/(main)/settings/account/page.jsx   → /settings/account
```

### Dynamic routes (`[id]`)

Static export must know every value at build time, so add `generateStaticParams`:

```jsx
// app/(main)/notes/[id]/page.jsx
export function generateStaticParams() {
  return [{ id: '1' }, { id: '2' }]
}

export default async function Note({ params }) {
  const { id } = await params      // Next 16: params is a Promise
  return <h1>Note {id}</h1>
}
```

> For data known only at runtime (such as user files), use a single static page plus a query string (`/note?id=42`) and read it with `useSearchParams()` inside a client component.

---

## 5. Layouts and route groups

A folder in parentheses, like `(main)`, is a **route group**. It organizes files **without adding to the URL**.

This project has **two root layouts**:

- `(main)/layout.jsx` is the dark app shell with the nav.
- `(splash)/layout.jsx` has a transparent `<html>`/`<body>` for the frameless splash.

Each root layout renders its own `<html>` and `<body>`. To add another kind of window (for example a tray popup), create `app/(popup)/layout.jsx` plus `app/(popup)/popup/page.jsx`.

---

## 6. Server vs Client Components

App Router components are **Server Components by default**. Here, "server" means **build time**, because the app is statically exported.

| Need | Use |
|---|---|
| Static content, metadata, no interactivity | Server Component (default) |
| `useState`, `useEffect`, event handlers, `window`, `window.ipc` | Put `'use client'` at the top |

Pattern: keep `page.jsx` as a server component, and move the interactive parts into a small `'use client'` component next to it (see `next/page.jsx` and `next/panels.jsx`).

> ⚠ `export const metadata` only works in Server Components. In a client page, set `document.title` in an effect.

---

## 7. Talking to Electron (IPC)

The renderer **cannot** use Node or Electron directly (`contextIsolation: true`). It talks to the main process through `window.ipc`, defined in `main/preload.js`:

```js
window.ipc.send(channel, value)          // renderer → main
window.ipc.on(channel, cb)  // → unsubscribe()   main → renderer
```

### Step by step: add a "read a file" feature

**1. Main process** (`main/main.js`):

```js
import fs from 'fs/promises'

ipcMain.on('file:read', async (event, filePath) => {
  const text = await fs.readFile(filePath, 'utf8')
  event.reply('file:content', text)
})
```

**2. Renderer** (any client component):

```jsx
'use client'
import { useState } from 'react'
import { useIpc } from '../../../components/use-ipc'

export default function Reader() {
  const [text, setText] = useState('')
  useIpc('file:content', setText)

  return (
    <>
      <button onClick={() => window.ipc.send('file:read', '/etc/hostname')}>Read</button>
      <pre>{text}</pre>
    </>
  )
}
```

`useIpc` subscribes on mount and unsubscribes on unmount. If your handler reads changing state, wrap it in `useEffectEvent` (see `(main)/page.jsx`).

### Request/response style (optional)

To use `await`, add an `invoke` to `preload.js`:

```js
invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
```

```js
// main
ipcMain.handle('app:version', () => app.getVersion())
// renderer
const v = await window.ipc.invoke('app:version')
```

> 🔒 Never expose `ipcRenderer` itself or Node modules through the preload. Expose small, specific functions.

---

## 8. The splash screen

Files:

- `main/helpers/splash.js` creates the window and provides `progress(value, label)`
- `main/main.js` holds the startup sequence
- `renderer/app/(splash)/splash/page.jsx` is the UI
- `renderer/styles/splash.module.css` is the look

### Startup sequence

```
app ready
  → splash window shown (420×300, frameless, transparent, always on top)
  → main window created with show:false
  → progress(…) updates sent to the splash over 'splash:progress'
  → main window finishes loading /
  → wait until at least SPLASH_MIN_MS have passed
  → mainWindow.show(); splash.close()
```

### Customize it

| Want to… | Change |
|---|---|
| Change the minimum display time | `SPLASH_MIN_MS` in `main/main.js` |
| Run real startup tasks | Replace the `await wait(400)` placeholder in `main/main.js` with your work, calling `splash.progress(n, 'label')` between steps |
| Change the size | `width` / `height` in `main/helpers/splash.js` |
| Change the look | `splash.module.css` and `splash/page.jsx` |
| Turn it off | Remove `createSplash()` and its calls, and drop `show: false` from the main window |

Example with real work:

```js
splash.progress(20, 'Loading settings…')
await loadSettings()
splash.progress(50, 'Opening database…')
await openDb()
splash.progress(80, 'Loading interface…')
await mainWindow.loadURL(routeURL('/'))
```

> On some Linux window managers, transparency needs a compositor. Without one, the rounded corners show a solid background, and everything else still works.

---

## 9. Opening new windows

```js
import { createWindow } from './helpers/create-window.js'
import { routeURL } from './helpers/routes.js'

const settings = createWindow('settings', {
  width: 600,
  height: 400,
  webPreferences: { preload: path.join(import.meta.dirname, 'preload.js') },
})
settings.loadURL(routeURL('/settings'))
```

The first argument (`'settings'`) is the key under which the window's size and position are saved by `electron-store`.

---

## 10. Next.js 16 features used

| Feature | Where | What it gives you |
|---|---|---|
| **Turbopack (default)** | automatic | Fast dev server and builds, with a filesystem cache that speeds up restarts |
| **React Compiler** | `reactCompiler: true` in `next.config.js` | Automatic memoization. Requires `babel-plugin-react-compiler`, which is installed |
| **`<ViewTransition>`** | `(main)/layout.jsx` + `globals.css` | Animated page changes using the browser's View Transitions API |
| **`<Activity>`** | `next/panels.jsx` | Hides UI while keeping its state and DOM |
| **`useEffectEvent`** | `(main)/page.jsx` | Effect callbacks that see the latest state without re-subscribing |
| **Async `params` / `searchParams`** | dynamic routes | `const { id } = await params` |
| **`metadata` title templates** | `(main)/layout.jsx` | `'%s · Next.js App Router Electron'` |
| **Multiple root layouts** | `(main)` and `(splash)` | Different HTML shells per window |

### Not available here (because of static export)

Server Actions, Route Handlers (`app/api/...`), `cookies()` / `headers()`, ISR or revalidation, middleware/proxy, the image optimizer and Cache Components. **Do that work in the main process and use IPC instead.**

---

## 11. Styling

### Tailwind CSS v4 (preinstalled)

Tailwind is set up through `renderer/postcss.config.mjs`, with `@import "tailwindcss";` at the top of `styles/globals.css`. Use utility classes anywhere:

```jsx
<h1 className="text-3xl font-bold text-violet-400">Hello</h1>
<button className="rounded-lg bg-violet-600 px-4 py-2 hover:bg-violet-500">Save</button>
```

There's no `tailwind.config.js` in v4. Customize the theme in CSS:

```css
/* styles/globals.css */
@theme {
  --color-brand: #7c5cff;
  --font-display: "Inter", sans-serif;
}
/* now usable: bg-brand, text-brand, font-display */
```

> Tailwind's reset (Preflight) removes default margins and heading sizes, so style elements with classes.

### Dark / light theme

The toggle in the nav ([`components/theme-toggle.jsx`](renderer/components/theme-toggle.jsx)) cycles through **light → dark → system** and saves the choice in `localStorage`.

How it works:
1. The toggle adds or removes the `dark` class on `<html>`.
2. `globals.css` redefines the CSS variables (`--bg`, `--text`, …) under `.dark`, so CSS Modules switch automatically.
3. `@custom-variant dark (&:where(.dark, .dark *));` makes Tailwind's `dark:` utilities follow that class:
   ```jsx
   <div className="bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white">…</div>
   ```
4. [`components/theme-script.js`](renderer/components/theme-script.js) is inlined in each root layout's `<head>`. It applies the saved theme **before the first paint**, so there's no flash. The splash screen uses it too.

To change the colors, edit the `:root` (light) and `.dark` blocks in `globals.css`.

### Other options

- **Global CSS** (`styles/globals.css`) holds CSS variables (`--bg`, `--accent`, …). Import it only in root layouts.
- **CSS Modules** (`*.module.css`) are scoped per component: `import s from './x.module.css'`, then `className={s.card}`. They can be mixed freely with Tailwind.
- Static images go in `renderer/public/` and are referenced as `/images/x.png`.

---

## 12. Building and packaging

```bash
npm run build                 # current OS
npx nextron build --linux     # or --win / --mac
```

The build runs three steps:
1. `next build renderer` → static export in `app/`
2. webpack bundles `main/` → `app/main.js`, `app/preload.js`
3. `electron-builder` → installers in `dist/` (Linux: AppImage + .deb)

Configure the name, app ID, icons and targets in `electron-builder.yml`.

**Icons:** `resources/icon.png` (256×256 or larger, used on Linux), `resources/icon.ico` (Windows), `resources/icon.icns` (macOS). The `.icns` must contain PNG frames, or the Linux build fails, which is why `linux.icon` points to the PNG.

---

## 13. Rules and limitations

1. `output: 'export'` and `distDir: '../app'` are **required** by nextron. Don't remove them.
2. Every route must be static at build time. Dynamic routes need `generateStaticParams`.
3. Anything that uses `window`, `window.ipc` or hooks needs `'use client'`.
4. Keep Node and OS work in `main/`. The renderer is just a web page.
5. The same URL can't be defined in two route groups.
6. Images use `unoptimized: true`, because there's no image server.

---

## 14. Troubleshooting

| Problem | Fix |
|---|---|
| `Could not extract a PNG frame from ICNS file` | Provide `resources/icon.png` and set `linux.icon` in `electron-builder.yml` |
| `window is not defined` | The component is missing `'use client'`, or `window` is used outside an effect or handler |
| `window.ipc is undefined` | The window was created without `preload` in `webPreferences` |
| A page is blank in prod but works in dev | Use `routeURL()`. Keep `trailingSlash: true`. Check that the route was exported (build log "Route (app)") |
| `You cannot have two parallel pages that resolve to the same path` | The same route exists in two route groups |
| The splash never closes | Check that the main window's `loadURL` resolves, and look at the terminal for errors |

---

## Credits

Based on [nextron](https://github.com/saltyshiomix/nextron) by Yoshihide Shiono (MIT). This is an independent project, not affiliated with nextron, Electron (OpenJS Foundation) or Next.js (Vercel). See [NOTICE](NOTICE).

This project isn't published on npm (`"private": true` in `package.json`). Use it by cloning the repository.

## License

MIT
