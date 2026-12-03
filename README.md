# Nada

[🇮🇩 Bahasa Indonesia](README.id.md)

Self-hosted music player for a personal library. Nada reads the music folder
directly, stores metadata in SQLite, and serves a Spotify-like UI for desktop,
mobile, and car head-unit browsers.

This app replaces Jellyfin for music at `media.faruzaan.web.id` without touching
the audio files.

## Features

- Albums, artists, tracks, genres, FTS5 search.
- Multi-user playlists, liked songs, queue, shuffle/repeat.
- Persistent player with Media Session (Bluetooth/head-unit controls).
- Autoplay/radio: playing one track fills the queue by genre + random; end of
  a context queue continues automatically.
- Synced lyrics from `.lrc` sidecars.
- Installable PWA with album/playlist offline downloads.
- Car Mode: large controls, wake lock, fullscreen, voice commands.
- Deezer enrichment for track numbers, year, and genre via ISRC.
- Migration of Jellyfin users, playlists, play counts, and last played.

## Development

```bash
cd /home/ubuntu/projects/nada
cp .env.example .env
npm ci
npm run scan
npm run cli -- create-user --username Admin --password 'change-me' --admin
npm run dev
```

Open `http://localhost:5173`. The API listens on `:8300`; Vite proxies `/api`.

## Production

```bash
docker compose build
docker compose up -d
docker compose exec nada node dist-server/cli.mjs create-user \
  --username Admin --password 'change-me' --admin
```

Nada listens on `127.0.0.1:8300`. Put nginx in front using
[`deploy/nginx-media.conf`](deploy/nginx-media.conf), and bypass Cloudflare cache
for the host (audio uses authenticated cookie requests).

## Docs

- [Architecture](docs/architecture.md)
- [Deployment & cutover](docs/deployment.md)
- [API](docs/api.md)
- [Troubleshooting](docs/troubleshooting.md)
