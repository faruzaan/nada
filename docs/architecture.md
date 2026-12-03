# Arsitektur Nada

## Peta komponen

```mermaid
flowchart TB
    subgraph Client["Browser / PWA"]
        UI[React app]
        PLAYER[Persistent audio + Media Session]
        IDB[(Dexie: offline audio)]
        SW[Service worker: app shell]
    end

    subgraph Host["VPS Ubuntu 24.04"]
        RP[nginx :443]
        subgraph App["Docker: nada"]
            API[Node 22 + Express :8300]
            DB[(SQLite)]
            COV[(data/covers)]
        end
        LIB[(/var/lib/jellyfin/Music)]
        CF[Cloudflare]
    end

    UI --> PLAYER
    UI --> IDB
    UI --> SW
    UI -->|HTTPS + cookie| CF
    CF --> RP
    RP --> API
    API --> DB
    API --> COV
    API -->|read-only, Range| LIB
    API -.->|enrichment opsional| DZ[Deezer API]
```

## Komponen

| Komponen | Peran |
| :-- | :-- |
| React PWA | UI, player, queue, lirik, offline, Car Mode |
| Express API | Auth, library, playlist, streaming, admin |
| SQLite | Metadata, user, session, playlist, history |
| Scanner | Membaca tag/cover/lirik, upsert ke SQLite |
| Enricher | Melengkapi nomor track/tahun/genre via Deezer |
| nginx | TLS, reverse proxy, meneruskan Range |
| Cloudflare | DNS/TLS publik; cache di-bypass untuk host ini |

## Alur data

1. **Scan** — scanner berjalan saat boot dan memantau folder musik. File baru
   (dari musicdl/Syncthing) otomatis masuk tanpa scan manual Jellyfin.
2. **Metadata** — `music-metadata` membaca tag; cover embedded diekstrak menjadi
   satu WebP original per album; ukuran 160/320/640/1200 dibuat on demand.
3. **Enrichment** — album tanpa nomor track/tahun/genre dicocokkan lewat ISRC ke
   Deezer. Hanya DB yang diubah.
4. **Streaming** — `GET /api/stream/:id` mengirim file asli dengan HTTP Range.
   Tidak ada transcode pada MVP (library MP3).
5. **Playback** — satu elemen `<audio>` global; queue disimpan di localStorage;
   Media Session mengirim metadata ke head unit/lock screen.
   Play satu track memanggil `/api/tracks/:id/radio` untuk mengisi antrean
   (genre lalu acak); saat antrean konteks habis, batch radio berikutnya
   di-append otomatis.
6. **Offline** — unduhan album/playlist disimpan di IndexedDB (Dexie). Saat
   offline, player memakai blob URL; app shell dilayani service worker.
7. **Car Mode** — route `/car` memakai kontrol besar, wake lock, fullscreen, dan
   Web Speech API (fallback tombol bila tidak didukung).
8. **Radio pintar** — `GET /api/tracks/:id/radio` mengambil tetangga sonik dari
   AudioMuse, mencocokkannya ke library lewat judul/album/artist, lalu menyusun
   70% sonik + 20% genre/artist + 10% discovery dengan batas 2 lagu/album dan
   3 lagu/artist. Bila AudioMuse gagal, skoring metadata dipakai otomatis.
9. **Remote control** — setiap browser mendaftar ke `devices` dan membuka SSE
   `/api/devices/events`. Perintah transport dikirim ke device tujuan lewat
   `POST /api/devices/:id/command`; state playback dilaporkan balik lewat
   heartbeat dan disiarkan ke controller. Semua device di-scope ke user yang
   sama.

## Penyimpanan

```text
/var/lib/jellyfin/Music/       # sumber kebenaran, read-only untuk Nada
data/nada.db                   # SQLite (WAL)
data/covers/<albumId>/         # WebP original + ukuran cache
data/backups/<timestamp>/      # backup CLI
```

## Skema database (ringkas)

- `users`, `sessions`
- `artists`, `albums`, `tracks`, `track_artists`
- `playlists`, `playlist_items`
- `favorites`
- `track_stats`, `play_history`
- `scan_runs`, `settings`, `enrichment_cache`
- `tracks_fts` (FTS5)

ID track stabil berdasarkan `file_path`; ID album berdasarkan `folder_path`,
sehingga playlist dan favorit tidak putus saat scan ulang.

## Keputusan desain

- **Library langsung, bukan Jellyfin API** — mengurangi ketergantungan dan
  memungkinkan scanner/watch sendiri.
- **SQLite** — 1.000 track sangat kecil; WAL + prepared statement cukup.
- **Cover on demand** — scan 1.000 track selesai < 60 detik; resize dilakukan
  saat pertama diminta.
- **Cookie session** — audio dan cover memakai cookie yang sama; tidak ada token
  di URL.
- **Offline per user** — blob disimpan dengan namespace user; logout tidak
  menghapus unduhan, tetapi user lain tidak melihatnya.
