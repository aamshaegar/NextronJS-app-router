# Converting an existing Next.js app

[![npm](https://img.shields.io/npm/v/next-to-nextron?label=next-to-nextron&logo=npm)](https://www.npmjs.com/package/next-to-nextron) [![npm downloads](https://img.shields.io/npm/dm/next-to-nextron)](https://www.npmjs.com/package/next-to-nextron)

`next-to-nextron` turns a Next.js app you already have into a desktop app with this template's setup.

```bash
cd my-next-app
git commit -am "before electron"   # files are moved, so commit first
npx next-to-nextron . --dry-run    # see the plan
npx next-to-nextron .
npm run dev --desktop
```

From a clone of this repo you can also run `npm run convert -- ../my-next-app`.

## Starting from scratch

`--new` creates the app with `create-next-app` (App Router, TypeScript, Tailwind, ESLint) and converts it:

```bash
npx next-to-nextron --new my-app
cd my-app && npm run dev --desktop
```

## Undo it

```bash
npx next-to-nextron --revert ./my-app
```

The converter records its changes in `.next-to-nextron.json` (commit it). `--revert` moves the app back out of `renderer/`, restores `next.config`, `package.json` and `.gitignore`, and deletes what the converter added. Files and packages you added after converting are kept.

## What it does

1. Moves the Next.js project (`app/`, `src/`, `public/`, `next.config.*`, `tsconfig.json`, other folders) into `renderer/`. README, lockfiles, lint configs, `.github/`, `docs/` and `scripts/` stay at the root.
2. Renames your `next.config` to `next.config.original.*` and adds a wrapper that turns on the static export into `../app`. Keep editing your settings in the original file. A config that exports a function has to be merged by hand. `cacheComponents` and `partialPrefetching` are turned off, because they need a server.
3. Copies `main/` from this template. The splash is `renderer/public/splash.html`, a plain HTML page, so it works with any root layout.
4. Adds a root `.env.example` listing every setting (`DEVTOOLS`, `SPLASH`, the popup variables; your own `.env.example` moves to `renderer/` with the app), `nextron.config.mjs` (writes `DEVTOOLS`/`SPLASH` into the app at build time), `electron-builder.yml` (the `publish` block is commented out), `resources/` icons, `scripts/electron-run.mjs` and, in TypeScript projects, `renderer/electron-ipc.d.ts` with the `window.ipc` types.
5. Adds the [desktop download popup](./desktop-download.md): a `DesktopDownload` component in `components/`, inserted before `</body>` in your root layout (or the tool tells you where to paste it), with its settings in `.env.example`. It stays off until you set the env variables.
6. Updates `package.json`: the desktop `dev`/`build`/`start` scripts, keeping the old ones as `web:*`. It moves `dependencies` to `devDependencies`, so electron-builder doesn't pack Next and React into the app, adds the Electron packages, adds a `homepage` (the `.deb` installer needs one), and runs the install with your package manager.

## Things to fix by hand

Static export has no server. **Before changing anything**, the tool checks for server-only features. If it finds any, it stops, changes nothing, and lists them. Fix them and run it again, or pass `--ignore-server` to convert anyway. It checks for Server Actions, `'use cache'`, `next/headers`, `server-only`, server-side auth libraries (NextAuth, Clerk, Supabase SSR…), middleware/proxy, API routes, `getServerSideProps` and dynamic routes without `generateStaticParams()`. Move server work to the main process ([IPC](./ipc.md)).

## Publishing the tool (maintainers)

The package lives in `cli/`. Before packing, `prepack` copies `main/`, `resources/`, the tray icon, `scripts/run.mjs` and `package.json` into `cli/template/`, so changes to the template ship with the next version.

```bash
npm login                      # once
cd cli
npm version patch              # or minor / major
npm pack --dry-run             # check the file list
npm publish
```
