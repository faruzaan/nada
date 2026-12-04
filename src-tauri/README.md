# Nada Desktop

Tauri v2 shell for the Nada web app. The first release targets **Windows**.

## Behaviour

- Loads `https://media.faruzaan.web.id` in the native webview.
- Closing the window hides it to the system tray.
- Tray: Show, Play/Pause, Next, Previous, Mini Player, Normal Window, Check for
  Updates, Quit.
- Global shortcuts:
  - Media Play/Pause
  - Media Next
  - Media Previous
  - `Ctrl+Shift+M` toggles Mini Player
- Mini Player resizes the window to 420×168, keeps it on top, and asks the web
  app to render the compact layout.
- Auto-update checks on launch and exposes a manual check in the tray.

## Requirements

- Node 22+
- Rust stable
- WebView2 on Windows (the installer bootstraps it if missing)

## Develop

```bash
cd /home/ubuntu/projects/nada
npm ci
npm run desktop:dev
```

## Build (Windows)

```bash
npm run desktop:build
```

The installer is produced under `src-tauri/target/release/bundle/`.

For signed updater artifacts, set:

```bash
TAURI_SIGNING_PRIVATE_KEY=...
TAURI_SIGNING_PRIVATE_KEY_PASSWORD=...
```

## Release

Push a tag:

```bash
git tag v0.2.4
git push origin v0.2.4
```

The `Desktop` GitHub Actions workflow builds the Windows NSIS/MSI bundles and
uploads them to the GitHub Release. `latest.json` is generated for the updater.
