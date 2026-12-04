# Desktop app

Target: **Windows first**. Built with **Tauri v2** as a remote client for the
Nada server.

## Behaviour

- Loads `https://media.faruzaan.web.id` in the native WebView2.
- Closing the window hides it to the tray; quit from the tray menu.
- Tray menu: Show, Play/Pause, Next, Previous, Mini Player, Normal Window,
  Check for Updates, Quit.
- Global media keys: play/pause, next, previous.
- `Ctrl+Shift+M` toggles Mini Player.
- Mini Player: 420×168, always-on-top, compact web layout.
- Remote control like Spotify Connect:
  - Perangkat yang login dengan akun yang sama muncul di device picker.
  - Pilih perangkat untuk memindahkan playback (queue, posisi, volume, shuffle, repeat).
  - Perangkat tujuan menerima transfer lalu melanjutkan playback.
  - Queue perangkat tujuan terlihat dan bisa diubah dari controller.
  - Tombol **Putar di sini** mengembalikan playback ke perangkat ini.
  - Media keys, tray, dan keyboard shortcuts ikut mengontrol perangkat tujuan.
- Auto-update checks at launch and from the tray.
- Pada setiap versi desktop baru, cache WebView2 dan service worker dibersihkan
  sekali. Cookie dan localStorage tetap disimpan, jadi login dan preferensi
  tidak hilang. Ini memastikan fitur web terbaru (misalnya tema dan bahasa)
  langsung muncul setelah update.

## Prerequisites (Windows build)

- Node 22+
- Rust stable
- WebView2 (installer bootstraps it when missing)

## Develop

```bash
cd /home/ubuntu/projects/nada
npm ci
npm run desktop:dev
```

## Build locally

```bash
npm run desktop:build
```

Artifacts:

```text
src-tauri/target/release/bundle/nsis/Nada_0.2.6_x64-setup.exe
src-tauri/target/release/bundle/msi/Nada_0.2.6_x64_en-US.msi
```

## Release via GitHub Actions

Workflow: `.github/workflows/desktop.yml`

1. Add repository secrets:
   - `TAURI_SIGNING_PRIVATE_KEY` — isi file `/home/ubuntu/.tauri/nada.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — kosongkan jika key tanpa password
2. Bump version di `src-tauri/tauri.conf.json` dan `src-tauri/Cargo.toml`.
3. Push tag:
   ```bash
   git tag v0.2.6
   git push origin v0.2.6
   ```
4. GitHub Actions membuild NSIS + MSI, lalu publish GitHub Release.
5. Auto-update membaca `latest.json` dari release terbaru.

`createUpdaterArtifacts: true` membuat `latest.json`; updater endpoint:

```text
https://github.com/faruzaan/nada/releases/latest/download/latest.json
```

## Signing key

Private key **jangan di-commit**. Simpan di password manager dan GitHub
Secrets. Public key sudah tertanam di `src-tauri/tauri.conf.json`.

## Troubleshooting

If the app exits immediately after launch, read the desktop log:

```text
%LOCALAPPDATA%\Nada\nada.log
```

The app writes setup steps, tray/shortcut status, updater state, and panic
messages there. A panic during `setup` used to make the Windows GUI app exit
silently; logging now makes it visible.

Common causes:

- A native plugin is used in Rust without being registered in `run()`. Every
  extension such as `app.global_shortcut()` needs its plugin added first.
- The tray or global media key registration fails. Both are now non-fatal and
  only logged.
- `window-state` restores a hidden window. Nada explicitly shows and focuses
  the window during setup.

### Taskbar icon still shows the old logo

Windows caches shortcut and taskbar icons. After installing a new version:

1. Unpin Nada from the taskbar.
2. Close Nada completely (tray → Quit).
3. Refresh the Windows icon cache:

   ```powershell
   ie4uinit.exe -show
   taskkill /f /im explorer.exe
   del /a "%LocalAppData%\IconCache.db"
   del /a "%LocalAppData%\Microsoft\Windows\Explorer\iconcache*"
   start explorer.exe
   ```

4. Open Nada from the Start menu or installer shortcut, then pin it again.

If the icon is still old after that, reboot Windows once. The executable icon is
embedded at build time, so the installed version must be the one that contains
the new `src-tauri/icons/icon.ico`.

## Notes

- Desktop app tidak membawa server Node; audio tetap streaming dari VPS.
- Offline audio memakai cache/PWA yang sudah ada.
- Remote control antar device tetap berjalan karena app memakai akun yang sama.
