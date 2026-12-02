# Desktop download popup

The **website** version of your app can offer the desktop app with a small "Get the desktop app" popup. It picks the right installer for the visitor's system and downloads it from **GitHub Releases**.

![The popup on Linux](/desktop-download.png)

- **Off by default:** it appears only when two environment variables are set.
- **Website only:** it's hidden inside the desktop app (where `window.ipc` exists), on phones and tablets, and on systems it doesn't recognize.
- **Dismissible:** closing it, or clicking a download, saves the choice in `localStorage`, so it doesn't come back.

## Turn it on

Copy `.env.example` (project root) to `.env` and uncomment these, or set them on your web host:

```bash
NEXT_PUBLIC_DESKTOP_DOWNLOAD=true
NEXT_PUBLIC_DESKTOP_RELEASES=https://github.com/<owner>/<repo>/releases
```

`NEXT_PUBLIC_*` variables are written into the page when it's **built**, so rebuild or redeploy the website after changing them.

## Where the installers come from

Installers are **not** in `public/`. Everything in `public/` goes into the static export, which Electron packs into the app, so the installers would end up inside the next installer. They are also too large for git and for most web hosts.

Instead, `electron-builder.yml` gives the installers names **without a version**:

| System | File | Popup button |
|---|---|---|
| Windows | `<name>-setup.exe` | Download for Windows |
| macOS | `<name>-mac.dmg` | Download for macOS |
| Linux | `<name>-linux.deb` | Download .deb (Ubuntu, Debian) |
| Linux | `<name>-linux.AppImage` | Download AppImage |

`<name>` is the `name` in `package.json`. GitHub always serves the newest release at a fixed address:

```text
https://github.com/<owner>/<repo>/releases/latest/download/<name>-setup.exe
```

So the website never needs changing when you release. Publish a release with:

```bash
GH_TOKEN=<token> npx nextron build --publish always   # run on each OS, or in CI
```

This is the same `publish` setting that [auto-updates](./native.md) use.

::: warning Keep the names in sync
If you change `name` in `package.json`, also change `FILE_PREFIX` in `renderer/components/desktop-download.jsx`.
:::

## What users see after downloading

- **Windows:** unsigned installers show "Windows protected your PC". Users click **More info → Run anyway**. Signing removes this.
- **macOS:** unsigned apps are blocked until allowed in **System Settings → Privacy & Security**. Signing and notarization remove this.
- **Linux:** the `.deb` opens in the software installer. An AppImage must be made executable first (`chmod +x`, or Properties → Allow executing).

See [Menus, tray, updates and signing](./native.md) for signing.

## Customize

Everything is in `renderer/components/desktop-download.jsx`: the text, the buttons per system, and the styles in the `CSS` string at the bottom. To remove it, delete `<DesktopDownload />` from the layout.
