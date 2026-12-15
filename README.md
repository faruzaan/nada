<div align="center">

<img src="public/icons/nada-serif-512.png" width="92" alt="Nada" />

# Nada

### A self-hosted music player that feels like Spotify — for the library you actually own.

[![Live](https://img.shields.io/badge/live-media.faruzaan.web.id-8B5CF6?style=flat-square)](https://media.faruzaan.web.id)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![PWA](https://img.shields.io/badge/PWA-ready-22D3EE?style=flat-square)](https://web.dev/progressive-web-apps)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com)

[Bahasa Indonesia](README.id.md) · [Architecture](docs/architecture.md) · [Deployment](docs/deployment.md) · [API](docs/api.md) · [Desktop](docs/desktop.md) · [Mobile](docs/mobile.md) · [Subsonic](docs/subsonic.md)

</div>

> **The short version:** Nada is a full-stack, multi-user music player I built to replace Jellyfin for my own library. It scans the music folder, streams the original files with HTTP Range, builds a radio queue from **sonic similarity**, works offline as a PWA, and has a UI for a car head unit. No cloud. No uploads. No third-party catalogue.

## Why I built it

Jellyfin is a great media server, but its music experience still feels like a server, not a player. I wanted something that opens like Spotify, works from my phone and my car, and still treats my folder as the source of truth.

So I built Nada around a few rules:

- **The library stays mine.** Audio is never modified or uploaded.
- **Playback should feel instant.** One persistent `<audio>` element, Range requests, no transcoding on the MVP path.
- **The queue should make sense.** Genre + random is not radio; sonic similarity is.
- **Offline is a feature, not a fallback.** Album and playlist downloads live in IndexedDB.
- **The car is a first-class screen.** Large controls, Media Session, wake lock, voice, and lyrics.

## What it does

| Area | Capability |
| :-- | :-- |
| Library | Scans the music folder, reads tags and embedded covers, indexes search with SQLite FTS5 |
| Playback | Persistent player, queue, shuffle/repeat, seek, volume, sleep timer, Media Session, and a 5-track prefetch cache |
| Radio | Sonic similarity from AudioMuse, blended with genre/artist and discovery |
| Insights | Story-style Nada Wrapped, listening stats, Daily Mix, and smart shuffle |
| Social | Public profiles, share links, collaborative playlists, public/private Liked Songs |
| Playlists | Smart auto-add by playlist title, folders, per-playlist auto-add toggle, and Spotify CSV import |
| Jam | Group session where guests add songs and control the host playback |
| Admin tools | Upload/manage music files with automatic rename, tagging, progress bars, duplicate skipping on upload, plus duplicate detection with safe deletion |
| Interop | OpenSubsonic API with per-user API keys for third-party clients |
| Library | Ratings, advanced filters, playlist folders, and offline downloads |
| TV Mode | Large-screen playback UI with lyrics and remote-control support |
| Offline | Installable PWA with album/playlist downloads in IndexedDB |
| Car Mode | Large controls, Wake Lock, fullscreen, voice commands, synced lyrics |
| Remote control | Spotify Connect-style playback transfer and queue sync across logged-in devices via SSE |
| Desktop app | Tauri v2 client for Windows: tray, media keys, mini player, auto-update |
| Multi-user | Separate playlists, liked songs, and play history per user; playlists and Liked Songs can be public or private |
| Migration | Import Jellyfin users, playlists, play counts, and last played |
| Deployment | Docker Compose, nginx, Cloudflare |

## What makes it interesting

### 1. A library that stays yours
Nada walks the music folder, reads tags and embedded covers with `music-metadata`, caches WebP artwork with `sharp`, and indexes search with SQLite FTS5. The original files are opened read-only and never renamed or retagged.

### 2. Radio that sounds intentional
Playing one track asks AudioMuse for sonic neighbours, maps the results back to the local library by title + album + artist, then builds a queue with:

```text
70%  sonic neighbours from AudioMuse
20%  same genre / artist
10%  discovery from the rest of the library
```

The selector also caps **2 tracks per album** and **3 per artist**, and interleaves artists so the queue does not feel like one record on repeat. If AudioMuse is down, a metadata scorer takes over automatically.

### 3. Offline that actually works
Album and playlist downloads are stored as blobs in IndexedDB through Dexie. The player resolves a blob URL when offline, keeps a per-user namespace, and exposes storage usage + cleanup in the UI. The app shell is cached by Workbox.

### 4. Car Mode
A dedicated `/car` route with oversized controls, fullscreen, Wake Lock, Media Session, voice commands, and synced lyrics. The landscape layout is tuned for a phone in a head unit: compact artwork, large transport controls, no wasted vertical space.

### 5. Remote control across devices
Every browser registers as a device. Transport commands travel over Server-Sent Events, so one device can play/pause, seek, change volume, shuffle, or repeat another device on the same account.

### 6. Migration without losing history
A one-off import reads the Jellyfin SQLite database read-only, creates the same users with temporary passwords, maps tracks by relative path, imports playlists and play counts, and preserves “last played” so the new home screen is not empty.

## Screenshots

| Home | Car Mode |
| :--: | :--: |
| ![Home](docs/screenshots/home.webp) | ![Car Mode](docs/screenshots/car-mode.webp) |
| **Playlist** | **Synced lyrics** |
| ![Playlist](docs/screenshots/playlist.webp) | ![Lyrics](docs/screenshots/lyrics.webp) |

## Architecture

```mermaid
flowchart TB
    subgraph Client["Browser / PWA"]
        UI[React 19 app]
        PLAYER[Persistent audio + Media Session]
        IDB[(Dexie offline audio)]
        SW[Workbox app shell]
    end

    subgraph Host["Ubuntu VPS"]
        RP[nginx :443]
        subgraph Nada["Docker: nada"]
            API[Node 22 · Express 5]
            DB[(SQLite + FTS5)]
            COV[(WebP covers)]
        end
        LIB[(Music folder · read-only)]
        AM[AudioMuse :8005]
        CF[Cloudflare]
    end

    UI --> PLAYER
    UI --> IDB
    UI --> SW
    UI --> CF --> RP --> API
    API --> DB
    API --> COV
    API -->|Range streaming| LIB
    API -->|sonic neighbours| AM
```

## Stack

| Layer | Choice |
| :-- | :-- |
| Web | React 19, Vite, TypeScript, TanStack Query, Zustand, Dexie |
| UI | Editorial dark theme, Fraunces + Space Grotesk + Space Mono |
| API | Node 22, Express 5, better-sqlite3, music-metadata, sharp |
| Search | SQLite FTS5 |
| Radio | AudioMuse CLAP embeddings + metadata fallback |
| Auth | scrypt + HttpOnly session cookies, multi-user |
| Deploy | Docker Compose, nginx, Cloudflare |
| PWA | vite-plugin-pwa / Workbox |

## Run it

```bash
cd /home/ubuntu/projects/nada
cp .env.example .env
# edit SESSION_SECRET and MUSIC_DIR

npm ci
npm run scan
npm run cli -- create-user --username Admin --password 'change-me' --admin
npm run dev
```

Open `http://localhost:5173`. The API listens on `:8300`; Vite proxies `/api`.

For production:

```bash
docker compose build
docker compose up -d
docker compose exec nada node dist-server/cli.mjs create-user \
  --username Admin --password 'change-me' --admin
```

Nada listens on `127.0.0.1:8300`. Put nginx in front using
[`deploy/nginx-media.conf`](deploy/nginx-media.conf); see
[`docs/deployment.md`](docs/deployment.md) for cutover, Cloudflare, backup, and
rollback.

## Testing

```bash
npm run typecheck
npm test
npm run build
npm run smoke          # live deployment smoke test
```

Covered: auth, scanner, Range streaming, covers, lyrics, playlists, favourites,
play history, radio matching, diversity caps, radio fallback, remote devices.

## Roadmap

- [x] Library, playlists, liked songs, offline PWA
- [x] Car Mode + Media Session + voice commands
- [x] Jellyfin migration
- [x] Deezer enrichment
- [x] Sonic radio with AudioMuse
- [x] Remote control across devices
- [ ] Transcoding for FLAC/ALAC
- [ ] Last.fm / ListenBrainz scrobble
- [ ] Native Android Auto / CarPlay wrapper
- [ ] Mood-based radio (Party, Chill, Sad)

## License

Personal/private project. The music library and its metadata belong to their
respective owners; Nada does not distribute audio.
