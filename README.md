<div align="center">

<img src="public/icons/icon-192.png" width="92" alt="Nada" />

# Nada

**Your library. Your rules. Everywhere.**

A self-hosted music player for the desktop, phone, and car head-unit browser.
Nada reads your music folder directly, keeps metadata in SQLite, and gives it a
Spotify-like home without uploading anything to the cloud.

[![Live](https://img.shields.io/badge/live-media.faruzaan.web.id-8B5CF6?style=flat-square)](https://media.faruzaan.web.id)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![PWA](https://img.shields.io/badge/PWA-ready-22D3EE?style=flat-square)](https://web.dev/progressive-web-apps)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com)

[Bahasa Indonesia](README.id.md) · [Architecture](docs/architecture.md) · [Deployment](docs/deployment.md) · [API](docs/api.md)

</div>

---

## Why Nada?

Most music players either want your files in their cloud or bury your library
under someone else's catalogue. Nada does the opposite:

- **Direct library** — your folder is the source of truth; files are never
  modified.
- **No upload** — the server streams the original MP3 with HTTP Range.
- **Fast by default** — ~1,000 tracks indexed in seconds, SQLite + FTS5 search.
- **Yours on every screen** — desktop, mobile PWA, and a large-touch Car Mode.
- **Smart radio** — sonic similarity from AudioMuse, not a random shuffle.
- **Offline first** — album and playlist downloads through IndexedDB.

## Screenshots

| Home | Car Mode |
| :--: | :--: |
| ![Home](docs/screenshots/home.webp) | ![Car Mode](docs/screenshots/car-mode.webp) |
| **Playlist** | **Synced lyrics** |
| ![Playlist](docs/screenshots/playlist.webp) | ![Lyrics](docs/screenshots/lyrics.webp) |

## Features

| Area | What you get |
| :-- | :-- |
| **Library** | Albums, artists, tracks, genres, FTS5 search, infinite scroll |
| **Player** | Persistent `<audio>`, queue, seek, volume, shuffle, repeat |
| **Radio** | Sonic neighbours, genre/artist affinity, discovery, diversity caps |
| **Playlists** | Multi-user, drag reorder, add/remove, shared playlists |
| **Liked Songs** | Per-user favourites, synced across the UI |
| **Lyrics** | Synced `.lrc` sidecars with click-to-seek |
| **Offline** | Download album/playlist, blob playback, storage manager |
| **PWA** | Installable, app shell caching, auto update |
| **Car Mode** | Huge controls, Media Session, wake lock, fullscreen, voice, synced lyrics |
| **Remote control** | Control another logged-in device from the top bar |
| **Metadata** | Deezer enrichment for track numbers, year, genre |
| **Migration** | Import Jellyfin users, playlists, play counts, last played |
| **Deploy** | Docker Compose, nginx, Cloudflare-ready |

## Smart radio

When you play a single track, Nada does not fall back to a random mix. It builds
a radio queue with three layers:

| Layer | Share | Source |
| :-- | :--: | :-- |
| **Sonic neighbours** | 70% | AudioMuse CLAP embeddings |
| **Genre / artist** | 20% | Local metadata + play history |
| **Discovery** | 10% | Rest of the library |

The queue is capped at **2 tracks per album** and **3 per artist** so it keeps
moving instead of looping one record. AudioMuse is optional: if it is offline,
Nada falls back to metadata scoring automatically.

```text
AudioMuse /api/similar_tracks
        │
        ▼
match title + album + artist
        │
        ▼
70% sonic  +  20% affinity  +  10% discovery
        │
        ▼
diversity caps → 30-track radio queue
```

The same engine extends the queue when an album or playlist ends.

## Architecture

```mermaid
flowchart TB
    subgraph Client["Browser / PWA"]
        UI[React 19 app]
        PLAYER[Audio + Media Session]
        IDB[(Dexie offline audio)]
        SW[Workbox app shell]
    end

    subgraph Host["Ubuntu VPS"]
        RP[nginx :443]
        subgraph Nada["Docker: nada"]
            API[Node 22 · Express 5]
            DB[(SQLite)]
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

## Quick start

### Development

Requirements: **Node 22.12+**, **ffmpeg** (fixtures), and a music folder.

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

### Production (Docker)

```bash
cp .env.example .env
# fill SESSION_SECRET, PUBLIC_URL, AUDIOMUSE_* if used

docker compose build
docker compose up -d

docker compose exec nada node dist-server/cli.mjs create-user \
  --username Admin --password 'change-me' --admin
```

Nada listens on `127.0.0.1:8300`. Put nginx in front with
[`deploy/nginx-media.conf`](deploy/nginx-media.conf), then apply the Cloudflare
rule from [the deployment guide](docs/deployment.md).

> **Cloudflare:** bypass cache for `media.faruzaan.web.id` and disable Rocket
> Loader. Audio uses authenticated cookie requests and sends
> `Cache-Control: private, no-store`.

## Configuration

| Variable | Default | Description |
| :-- | :-- | :-- |
| `PORT` | `8300` | API port |
| `MUSIC_DIR` | `/var/lib/jellyfin/Music` | Read-only music library |
| `DATA_DIR` | `./data` | SQLite + cover cache |
| `PUBLIC_URL` | `http://localhost:5173` | Origin for session cookies / CSRF |
| `SESSION_SECRET` | dev fallback | **Change in production** |
| `SESSION_TTL_DAYS` | `30` | Session lifetime |
| `SCAN_ON_START` | `true` | Scan library on boot |
| `WATCH_LIBRARY` | `true` | Watch for new files |
| `ENRICHMENT_ENABLED` | `true` | Deezer metadata enrichment |
| `AUDIOMUSE_ENABLED` | `true` | Enable sonic radio |
| `AUDIOMUSE_URL` | empty | e.g. `http://host.docker.internal:8005` |
| `AUDIOMUSE_API_TOKEN` | empty | Bearer token for AudioMuse |

## CLI

```bash
npm run cli -- stats
npm run cli -- scan
npm run cli -- enrich
npm run cli -- backup
npm run cli -- create-user --username Admin --password 'change-me' --admin
npm run cli -- set-password --username Admin
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db --dry-run
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db
```

## Testing

```bash
npm run typecheck
npm test               # 25 Vitest tests
npm run test:e2e       # Playwright, if configured
npm run smoke          # live deployment smoke test
```

Covered: auth, scanner, Range streaming, covers, lyrics, playlists, favourites,
play history, radio matching, diversity caps, and radio fallback.

## Project layout

```text
nada/
├── src/                 # React app
│   ├── components/      # UI primitives
│   ├── pages/           # routes
│   ├── player/          # store + audio controller + radio actions
│   └── offline/         # Dexie downloads
├── server/
│   ├── routes/          # Express API
│   ├── scanner/         # library scan, covers, lyrics, enrichment
│   ├── services/        # library, AudioMuse, radio selection
│   └── migration/       # Jellyfin import
├── shared/              # types + formatting
├── tests/               # Vitest + fixtures
├── deploy/              # nginx + systemd
├── docs/                # screenshots + guides
└── docker-compose.yml
```

## Roadmap

- [x] Library, playlists, liked songs, offline PWA
- [x] Car Mode + Media Session + voice commands
- [x] Jellyfin migration
- [x] Deezer enrichment
- [x] Sonic radio with AudioMuse
- [ ] Transcoding for FLAC/ALAC
- [ ] Last.fm / ListenBrainz scrobble
- [ ] Native Android Auto / CarPlay wrapper
- [ ] Mood-based radio (Party, Chill, Sad)

## License

Personal/private project. The music library and its metadata belong to their
respective owners; Nada does not distribute audio.
