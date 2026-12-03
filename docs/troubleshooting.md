# Troubleshooting

## Login gagal / selalu 401

- Pastikan `PUBLIC_URL` sama dengan origin yang dibuka.
- Di produksi cookie memakai `Secure`; harus lewat HTTPS.
- Cek `SESSION_SECRET` tidak berubah-ubah antar restart.
- Rate limit login: 12 percobaan / 15 menit per IP.

## Audio tidak berbunyi

- Cek `curl -I http://127.0.0.1:8300/api/health`.
- Cek file bisa dibaca user container: `sudo -u ubuntu test -r <file>`.
- Buka DevTools → Network → `/api/stream/...`; harus `206` saat seek.
- Pastikan browser mengizinkan autoplay setelah interaksi pertama.
- Jika file FLAC/ALAC tidak didukung browser, tunggu fitur transcode (MVP hanya
  direct MP3).

## Cover kosong

- Album tanpa embedded cover dan tanpa `cover.jpg` akan memakai placeholder.
- Cek `data/covers/<albumId>/`; kalau kosong, jalankan scan ulang.
- Cover dibuat on demand; request pertama bisa sedikit lebih lambat.

## Scan lambat / tidak menemukan file

- Cek `MUSIC_DIR` dan permission (644 file, 755 folder).
- Scan awal ~30 detik untuk 969 file. Scan berikutnya juga membaca ulang tag;
  ini normal.
- `WATCH_LIBRARY=true` memakai chokidar; pastikan inotify cukup:
  `sysctl fs.inotify.max_user_watches`.
- Kalau file baru tidak muncul, jalankan `npm run scan` atau tombol Scan library.

## Radio terasa acak / tidak memakai AudioMuse

- Cek `AUDIOMUSE_URL` dan `AUDIOMUSE_API_TOKEN` di `.env`.
- Di Docker, host gateway biasanya `http://host.docker.internal:8005`; jangan
  pakai `127.0.0.1` karena itu menunjuk ke container Nada sendiri.
- Uji token:
  ```bash
  curl -s -H "Authorization: Bearer $AUDIOMUSE_API_TOKEN" \
    "http://127.0.0.1:8005/api/similar_tracks?title=Stressed%20Out&artist=Twenty%20One%20Pilots&n=3"
  ```
- Respons radio punya `"source": "sonic"` bila AudioMuse dipakai, atau
  `"metadata"` saat fallback.
- Kalau AudioMuse mati, radio tetap berjalan dengan genre/artist/tahun; set
  `AUDIOMUSE_ENABLED=false` untuk memaksa fallback.

## Enrichment gagal

- Deezer rate limit / offline: job akan menandai error dan dicoba lagi pada scan
  berikutnya.
- Album tanpa ISRC tidak akan di-enrich.
- Matikan sementara dengan `ENRICHMENT_ENABLED=false`.

## Import Jellyfin gagal "attempt to write a readonly database"

Nada menyalin DB + sidecar WAL ke snapshot, bukan membuka DB live dengan mode
readonly. Pastikan path `--db` benar dan file bisa dibaca. Kalau Jellyfin sedang
sibuk, ulangi saat sepi atau stop Jellyfin sementara.

## Cloudflare menyajikan audio lama / 401 aneh

- Buat Cache Rule **Bypass cache** untuk host `media.faruzaan.web.id`.
- Matikan Rocket Loader.
- Pastikan response stream punya `Cache-Control: private, no-store`.
- Jangan menaruh token di URL stream; Nada memakai cookie.

## PWA tidak bisa install / offline reload gagal

- PWA butuh HTTPS (localhost juga dianggap secure).
- Service worker hanya aktif pada build produksi (`npm run build` + server
  produksi), bukan `npm run dev`.
- Cek Application → Service Workers di DevTools.
- iOS membatasi penyimpanan; unduhan bisa dibersihkan sistem. Gunakan
  "Lindungi penyimpanan" di halaman Downloads bila didukung.

## Offline download berhenti

- Kuota browser habis: cek storage manager.
- Jaringan putus di tengah unduhan: tekan Coba lagi; track yang sudah selesai
  tidak diunduh ulang.
- Menghapus satu koleksi tidak menghapus track yang masih dipakai koleksi lain.

## Voice command tidak jalan

- Web Speech API butuh Chrome/Android dan izin mikrofon.
- Di head unit, mikrofon mungkin tidak tersedia; tombol besar tetap berfungsi.
- Perintah yang didukung: putar/jeda, lanjut/kembali, acak, ulangi, volume,
  suka, dan "putar <lagu/album/playlist>".

## Car Mode terpotong di portrait

Car Mode dioptimalkan untuk landscape head unit. Di HP portrait, halaman bisa
di-scroll; kontrol utama tetap besar. Untuk hasil terbaik, putar layar ke
landscape atau pakai fullscreen.

## Docker build gagal di better-sqlite3 / sharp

- Gunakan `node:22-bookworm-slim` (sudah di Dockerfile).
- Prebuilt binary diunduh saat `npm ci`; butuh akses internet.
- Di host 2 vCPU, build pertama bisa beberapa menit.

## Database terkunci

- Nada memakai WAL + `busy_timeout=5000`.
- Jangan menjalankan dua proses yang menulis DB yang sama (container + CLI
  sekaligus) untuk waktu lama.
- Backup memakai API backup SQLite, bukan copy file mentah.
