---
layout: home

hero:
  name: Next.js App Router Electron
  text: Desktop apps with Next.js 16
  tagline: Electron 43 + Next.js 16 App Router + React 19.2, with a splash screen, Tailwind and dark mode built in.
  image:
    src: /logo.png
    alt: Logo
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: View on GitHub
      link: https://github.com/aamshaegar/NextronJS-app-router

features:
  - icon: 🚀
    title: Splash screen
    details: A frameless, transparent splash window with a progress bar driven by the main process.
    link: /guide/splash-screen
  - icon: 🧭
    title: App Router
    details: Folder-based routes, route groups and multiple root layouts, statically exported for Electron.
    link: /guide/pages
  - icon: 🔌
    title: Safe IPC
    details: A small contextBridge API plus a useIpc() hook for talking to the main process.
    link: /guide/ipc
  - icon: 🎨
    title: Tailwind v4 + themes
    details: Tailwind CSS v4 with a light/dark/system toggle and no flash on load.
    link: /guide/styling
  - icon: ⚛️
    title: Next.js 16 features
    details: React Compiler, Turbopack, ViewTransition, Activity and useEffectEvent.
    link: /reference/nextjs-16
  - icon: 🖥️
    title: Browser or desktop
    details: Run the same UI in the browser or as a desktop app, in dev or prod, with one command each.
    link: /reference/commands
  - icon: ⬇️
    title: Download popup
    details: The website offers the desktop installer for the visitor's OS, from GitHub Releases. Turned on with an env variable.
    link: /guide/desktop-download
  - icon: 📦
    title: Convert an existing app
    details: Already have a Next.js app? npx next-to-nextron turns it into a desktop app, keeps it up to date (--update) and can undo it (--revert).
    link: /guide/convert
---

<div style="display:flex;justify-content:center;gap:8px;margin-top:32px">

[![npm](https://img.shields.io/npm/v/next-to-nextron?label=next-to-nextron&logo=npm)](https://www.npmjs.com/package/next-to-nextron) [![npm downloads](https://img.shields.io/npm/dm/next-to-nextron)](https://www.npmjs.com/package/next-to-nextron)

</div>
