# Nada

[🇬🇧 English](README.md)

Music player self-hosted untuk library pribadi. Nada membaca folder musik
langsung, menyimpan metadata di SQLite, dan menyajikan UI mirip Spotify untuk
desktop, HP, dan browser head unit mobil.

Aplikasi ini menggantikan Jellyfin untuk musik di
`media.faruzaan.web.id`, tetapi tidak menghapus atau mengubah file musik.

## Fitur

- Library: album, artist, lagu, genre, pencarian FTS5.
- Playlist multi-user, liked songs, antrean, shuffle/repeat.
- Player persisten dengan Media Session (kontrol Bluetooth/head unit).
- Radio pintar: play satu lagu mengisi antrean dari **kemiripan sonik
  AudioMuse (70%), genre/artist (20%), discovery (10%)**; antrean konteks yang
  habis juga lanjut otomatis. Fallback ke metadata bila AudioMuse mati.
- Lirik sinkron dari sidecar `.lrc`.
- PWA installable + unduh album/playlist untuk offline.
- Car Mode: kontrol besar, wake lock, fullscreen, voice command, dan lirik
  sinkron dengan kontrol besar.
- Remote control: kontrol pemutaran perangkat lain yang login dengan akun sama.
- Enrichment Deezer: nomor track, tahun, genre (via ISRC).
- Migrasi user, playlist, play count, dan last played dari Jellyfin.
- Cover WebP + dominant color, di-cache otomatis.

## Stack

| Bagian | Teknologi |
| :-- | :-- |
| Web | React 19, Vite, TypeScript, TanStack Query, Zustand, Dexie |
| API | Node 22, Express 5, better-sqlite3, music-metadata, sharp |
| Deploy | Docker Compose, nginx, Cloudflare |
| PWA | vite-plugin-pwa / Workbox |

## Struktur

```text
nada/
├── src/                 # React app
├── server/              # API, scanner, auth, migrasi
├── shared/              # tipe & util bersama
├── scripts/             # ikon, fixture, cek UI
├── tests/               # vitest
├── deploy/              # nginx & systemd
├── data/                # SQLite + cover (gitignored)
├── Dockerfile
└── docker-compose.yml
```

## Development

Kebutuhan: Node 22.12+, ffmpeg (untuk fixture), folder musik.

```bash
cd /home/ubuntu/projects/nada
cp .env.example .env
# edit SESSION_SECRET dan MUSIC_DIR
npm ci
npm run scan          # scan library pertama kali
npm run dev           # API :8300 + Vite :5173
```

Buat admin pertama:

```bash
npm run cli -- create-user --username Admin --password 'password-ku' --admin
```

Buka `http://localhost:5173`. Di dev, Vite mem-proxy `/api` ke `:8300`.

Perintah CLI lain:

```bash
npm run cli -- stats
npm run cli -- scan
npm run cli -- enrich
npm run cli -- set-password --username Admin
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db --dry-run
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db
npm run cli -- backup
```

## Produksi (Docker)

```bash
cd /home/ubuntu/projects/nada
cp .env.example .env
# isi SESSION_SECRET (openssl rand -hex 32), PUBLIC_URL, dll.
docker compose build
docker compose up -d
docker compose exec nada node dist-server/cli.mjs create-user \
  --username Admin --password 'password-ku' --admin
```

Nada listen di `127.0.0.1:8300`; nginx yang mengekspos ke publik. Gunakan
[`deploy/nginx-media.conf`](deploy/nginx-media.conf) sebagai contoh server block.

### Cloudflare

Karena audio dan API memakai cookie session:

1. Buat **Cache Rule** untuk host `media.faruzaan.web.id` → **Bypass cache**
   (seluruh host paling aman).
2. Matikan **Rocket Loader** untuk host tersebut.
3. SSL/TLS mode tetap **Full (strict)**.

Aplikasi juga mengirim `Cache-Control: private, no-store` untuk stream audio.

## Migrasi dari Jellyfin

Jalankan scan library dulu, lalu:

```bash
# lihat laporan tanpa menulis apa pun
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db --dry-run

# impor user, playlist, play count, last played
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db
```

User baru mendapat password sementara dan wajib mengganti saat login pertama.
Playlist Jellyfin diimpor sebagai playlist bersama; playlist `_automatic` dan
`-fingerprint` diberi tanda auto. Password Jellyfin tidak bisa dimigrasi.

## Cutover & rollback

Ringkas (detail di [`docs/deployment.md`](docs/deployment.md)):

1. Backup nginx dan database.
2. Jalankan Nada di `:8300`, smoke test via SSH tunnel.
3. Ubah `proxy_pass` nginx dari `:8096` ke `:8300`, `nginx -t`, reload.
4. Uji login, streaming Range, mobile, offline, Car Mode.
5. `systemctl stop jellyfin && systemctl disable jellyfin`.
6. Rollback: start Jellyfin, kembalikan `proxy_pass` ke `:8096`, reload nginx.

> AudioMuse memakai API Jellyfin. Setelah Jellyfin dimatikan, integrasi API
> AudioMuse berhenti; analisis library tetap bisa berjalan. Kalau masih perlu,
> jalankan Jellyfin lagi hanya di localhost tanpa diekspos ke domain.

## Backup

```bash
npm run cli -- backup
# atau di Docker:
docker compose exec nada node dist-server/cli.mjs backup
```

Backup berisi `nada.db` dan `covers/`. File musik tidak disertakan karena
library adalah sumber kebenaran tersendiri.

## Lisensi

Proyek pribadi; tidak dipublikasikan sebagai paket.
