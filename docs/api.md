# API

Semua endpoint di bawah `/api`, kecuali `health` dan `auth/login`, membutuhkan
cookie session `nada_session`.

## Auth

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| POST | `/api/auth/login` | `{username, password}` |
| GET | `/api/auth/me` | User aktif |
| POST | `/api/auth/logout` | Hapus session |
| POST | `/api/auth/change-password` | `{currentPassword, newPassword}` |

## Library

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| GET | `/api/home` | Feed beranda |
| GET | `/api/albums?sort=&genre=&q=&limit=&offset=` | Daftar album |
| GET | `/api/albums/:id` | Album + track + rekomendasi artist |
| GET | `/api/artists?sort=&q=&limit=&offset=` | Daftar artist |
| GET | `/api/artists/:id` | Artist + top track + album |
| GET | `/api/tracks?albumId=&artistId=&sort=&q=&limit=&offset=` | Daftar track |
| GET | `/api/tracks/:id/radio?limit=30` | Antrean radio: seed + genre + acak |
| GET | `/api/tracks/:id/lyrics` | Lirik dari `.lrc` |
| GET | `/api/genres` | Genre + jumlah album |
| GET | `/api/search?q=` | Track/album/artist/playlist |
| GET | `/api/stream/:id` | Audio, mendukung `Range` |
| GET | `/api/covers/:albumId/:size.webp` | Cover 160/320/640/1200 |

## Playback & favorit

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| POST | `/api/plays` | `{trackId, playedMs, completed}` |
| GET | `/api/favorites/ids` | ID favorit per tipe |
| GET | `/api/favorites/tracks` | Track yang disukai |
| GET | `/api/favorites/albums` | Album yang disukai |
| PUT | `/api/favorites/:type/:id` | Tambah favorit |
| DELETE | `/api/favorites/:type/:id` | Hapus favorit |

`:type` = `track` | `album` | `artist`.

Respons radio:

```json
{
  "seed": { "id": 1, "title": "..." },
  "genre": "Pop",
  "source": "sonic",
  "items": [{ "id": 1, "title": "..." }, { "id": 2, "title": "..." }]
}
```

`source` bernilai `sonic` bila kandidat berasal dari AudioMuse, atau `metadata`
saat memakai fallback. `items` selalu dimulai dengan seed, tanpa duplikat,
maksimal 2 lagu per album dan 3 per artist. Komposisi target: 70% sonik,
20% genre/artist, 10% discovery.

## Playlist

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| GET | `/api/playlists` | Playlist milik user + shared |
| POST | `/api/playlists` | `{name, description?, isShared?}` |
| GET | `/api/playlists/:id` | Detail + track |
| PATCH | `/api/playlists/:id` | Ubah nama/deskripsi/shared |
| DELETE | `/api/playlists/:id` | Hapus |
| POST | `/api/playlists/:id/items` | `{trackIds: number[]}` |
| DELETE | `/api/playlists/:id/items/:itemId` | Hapus item |
| PUT | `/api/playlists/:id/order` | `{itemIds: number[]}` |
| POST | `/api/playlists/import/csv/preview` | Body `text/csv`; preview matching track lokal |
| POST | `/api/playlists/import/csv` | `{name, description?, visibility?, trackIds}`; buat playlist dari CSV |

Playlist memiliki field `autoAdd` (default `true`). Jika aktif, lagu baru otomatis
ditambahkan saat judul playlist sama dengan nama artist, album, genre, atau judul
lagu. Bisa diubah lewat `PATCH /api/playlists/:id` dengan body `{autoAdd: boolean}`.

## Remote control

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| GET | `/api/devices` | Perangkat aktif milik user |
| POST | `/api/devices/register` | `{deviceId, name, kind}` |
| POST | `/api/devices/heartbeat` | `{deviceId, state?}` |
| POST | `/api/devices/progress` | `{deviceId, trackId?, currentTime, duration?, isPlaying}` |
| GET | `/api/devices/events?deviceId=` | SSE: `devices`, `state`, `progress`, `command` |
| POST | `/api/devices/:id/command` | `{type, payload?}`; `409` jika target offline |
| GET | `/api/devices/:id/state` | Snapshot state perangkat |
| DELETE | `/api/devices/:id` | Hapus perangkat |

Tipe perintah: `play`, `pause`, `toggle`, `next`, `prev`, `seek`, `volume`,
`mute`, `shuffle`, `repeat`.

## Admin

Hanya role `admin`.

| Method | Path | Keterangan |
| :-- | :-- | :-- |
| GET | `/api/admin/stats` | Jumlah data, ukuran, status scan/enrichment |
| POST | `/api/admin/scan` | Mulai scan |
| GET | `/api/admin/scan/status` | Status scan |
| POST | `/api/admin/enrich` | Mulai enrichment |
| GET | `/api/admin/enrich/status` | Status enrichment |
| GET | `/api/admin/users` | Daftar user |
| POST | `/api/admin/users` | `{username, password, role}` |
| PATCH | `/api/admin/users/:id` | `{role}` |
| POST | `/api/admin/users/:id/reset-password` | `{password?}` |
| DELETE | `/api/admin/users/:id` | Hapus user |
| GET | `/api/admin/uploads` | Daftar file upload |
| POST | `/api/admin/uploads` | Upload `multipart/form-data` field `files` |
| DELETE | `/api/admin/uploads/:id` | Hapus file upload |
| DELETE | `/api/admin/duplicates/tracks/:id` | Hapus salinan duplikat (bukan track rekomendasi) |

## Health

`GET /api/health` (publik, tanpa auth):

```json
{
  "ok": true,
  "version": "0.1.0",
  "tracks": 969,
  "albums": 770,
  "artists": 846,
  "scan": { "running": false, "phase": "done" }
}
```

## Error

```json
{ "error": "not_found", "message": "Album tidak ditemukan" }
```

Status yang umum: `400` validasi, `401` belum login, `403` bukan admin/pemilik,
`404` tidak ditemukan, `429` rate limit login, `500` error server.
