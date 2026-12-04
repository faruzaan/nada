# Deployment & cutover

Target: `https://media.faruzaan.web.id` menggantikan Jellyfin untuk musik.
Jellyfin tetap terpasang sebagai fallback sampai cutover dinyatakan stabil.

## 1. Persiapan

```bash
cd /home/ubuntu/projects/nada
cp .env.example .env
openssl rand -hex 32   # isi SESSION_SECRET
```

Isi `.env` minimal:

```dotenv
PUBLIC_URL=https://media.faruzaan.web.id
SESSION_SECRET=...
MUSIC_DIR=/var/lib/jellyfin/Music
DATA_DIR=./data
SCAN_ON_START=true
WATCH_LIBRARY=true
ENRICHMENT_ENABLED=true
```

`NODE_ENV=production` di-set oleh Docker Compose; dev script memakai
`NODE_ENV=development` agar cookie tidak `Secure` di `http://localhost`.

Pastikan file musik bisa dibaca user container (UID 1000):

```bash
sudo find /var/lib/jellyfin/Music -type d -exec chmod 755 {} \;
sudo find /var/lib/jellyfin/Music -type f -exec chmod 644 {} \;
```

## 2. Build & scan

```bash
npm ci
npm run scan
npm run cli -- stats
```

Target awal library: **969 track / 770 album / 846 artist** (bisa berubah kalau
library bertambah). Scan penuh sekitar 30 detik untuk library ini.

## 3. Migrasi Jellyfin

```bash
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db --dry-run
npm run cli -- import-jellyfin --db /var/lib/jellyfin/data/jellyfin.db
```

Simpan password sementara yang dicetak. User wajib mengganti saat login pertama.
Playlist diimpor sebagai playlist bersama; playlist auto diberi tanda `auto`.

## 4. Jalankan Nada

```bash
docker compose build
docker compose up -d
docker compose ps
curl -s http://127.0.0.1:8300/api/health
```

Buat admin kalau database masih kosong:

```bash
docker compose exec nada node dist-server/cli.mjs create-user \
  --username Admin --password 'password-ku' --admin
```

Smoke test via SSH tunnel:

```bash
ssh -L 8300:127.0.0.1:8300 <host>
# buka http://127.0.0.1:8300
```

## 5. Cloudflare

Di dashboard Cloudflare untuk zone `faruzaan.web.id`:

1. **Cache Rules** → buat rule:
   - Expression: `http.host eq "media.faruzaan.web.id"`
   - Action: **Bypass cache**
2. **Speed → Optimization → Rocket Loader**: matikan untuk host ini.
3. SSL/TLS tetap **Full (strict)**.

Bypass seluruh host adalah pilihan paling aman karena stream audio memakai cookie
session; aplikasi juga mengirim `Cache-Control: private, no-store` untuk audio.

## 6. Switch nginx

Backup dulu:

```bash
sudo cp /etc/nginx/sites-available/media.faruzaan.web.id \
  /etc/nginx/sites-available/media.faruzaan.web.id.bak-$(date +%F)
```

Ganti upstream:

```nginx
proxy_pass http://127.0.0.1:8300;   # sebelumnya :8096
```

Gunakan [`deploy/nginx-media.conf`](../deploy/nginx-media.conf) sebagai acuan.
Lalu:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## 7. Verifikasi

```bash
# health
curl -s https://media.faruzaan.web.id/api/health

# Range request (butuh cookie login)
curl -s -D - -o /dev/null -H 'Range: bytes=0-1023' \
  -b cookies.txt https://media.faruzaan.web.id/api/stream/1

# HTML + PWA manifest
curl -s -o /dev/null -w '%{http_code}\n' https://media.faruzaan.web.id/
curl -s -o /dev/null -w '%{http_code}\n' https://media.faruzaan.web.id/manifest.webmanifest
```

Uji manual:

- Login 3 user.
- Putar album, seek, next/prev.
- Playlist lama muncul dan bisa diputar.
- Lirik tampil.
- Unduh album → airplane mode → putar.
- Car Mode di head unit Android (landscape).
- Install PWA di HP.

## 8. Matikan Jellyfin

Setelah verifikasi dan monitoring singkat:

```bash
sudo systemctl stop jellyfin
sudo systemctl disable jellyfin
```

Data `/var/lib/jellyfin` **tidak dihapus**. AudioMuse akan kehilangan integrasi
API Jellyfin; analisis library tetap bisa berjalan. Kalau masih dibutuhkan,
Jellyfin bisa dijalankan lagi hanya di localhost tanpa diekspos ke domain.

## 9. Rollback

```bash
sudo systemctl start jellyfin
# kembalikan proxy_pass ke 127.0.0.1:8096
sudo nginx -t && sudo systemctl reload nginx
```

Database Nada tetap aman; tidak ada perubahan pada file musik.

## Backup & restore

```bash
# backup DB + covers
docker compose exec nada node dist-server/cli.mjs backup

# restore
docker compose stop nada
tar xzf data/backups/<stamp>.tar.gz -C data/restore
# salin nada.db + covers ke ./data, lalu:
docker compose start nada
```

Backup rutin yang disarankan: `data/` (DB + cover) dan folder musik terpisah.
Gunakan `sqlite3 .backup`/CLI backup, jangan copy DB saat proses menulis.

## Update

```bash
cd /home/ubuntu/projects/nada
git pull
docker compose build
docker compose up -d
```

## Monitoring

Tambah monitor HTTP di Uptime Kuma:

```text
https://media.faruzaan.web.id/api/health
```

Endpoint publik ini hanya mengembalikan jumlah library dan status scan, bukan
data user.

## Upload musik oleh admin

Admin bisa mengunggah file audio dari **Settings → Manage music**. Setiap file
dibaca tag-nya, lalu dinamai ulang menjadi `<Judul>.<ext>` dan dipindahkan ke
folder `Artist/Album` yang sudah ada. Kalau album belum ada, Nada membuat folder
kanonik `Artist/Album` baru. Metadata `title`, `artist`, `album_artist`, `album`,
dan `track` ditulis ulang memakai `ffmpeg`; kalau penulisan tag gagal, file asli
tetap dipakai. Semua file upload dicatat di tabel `uploads` supaya tetap bisa
dihapus dari halaman pengaturan walaupun sudah dipindah ke folder album.

Agar container bisa menulis ke library:

```bash
sudo chmod 775 /var/lib/jellyfin/Music
```

Docker Compose menambahkan group musik host (default `111` untuk Jellyfin):

```yaml
    group_add:
      - "111"
```

Sesuaikan angka itu dengan group pemilik folder musik:

```bash
stat -c '%g' /var/lib/jellyfin/Music
```

Batas upload: 20 file sekaligus, maksimal 512 MB per file. Setelah file diunggah,
Nada menjalankan scan dan memeriksa duplikat berdasarkan judul + artist. Kalau
file yang baru diunggah ternyata duplikat dari lagu yang sudah ada, file upload
tersebut otomatis dihapus dan file library lama dipertahankan. Duplikat lama
tetap bisa dibersihkan manual dari halaman Manage music. File hanya bisa dihapus
dari halaman Manage music jika tercatat di tabel `uploads`; Nada memvalidasi path
agar tidak ada file di luar `MUSIC_DIR` yang terhapus.
