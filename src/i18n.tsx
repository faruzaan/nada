import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Locale = 'id' | 'en';

const STORAGE_KEY = 'nada.lang';

const EN: Record<string, string> = {
  // Navigation / shell
  Beranda: 'Home',
  Cari: 'Search',
  Koleksi: 'Library',
  'Liked Songs': 'Liked Songs',
  Downloads: 'Downloads',
  'Car Mode': 'Car Mode',
  Pengaturan: 'Settings',
  'Album (singular)': 'Album',
  'Artist (singular)': 'Artist',
  'Playlist (singular)': 'Playlist',
  Nada: 'Nada',
  'Album (plural)': 'Albums',
  'Artist (plural)': 'Artists',
  'Playlist (plural)': 'Playlists',
  'Musik kamu': 'Your music',
  Playlist: 'Playlist',
  'Belum ada playlist.': 'No playlists yet.',
  'Buat playlist': 'Create playlist',
  'Playlist baru': 'New playlist',
  'Nama playlist': 'Playlist name',
  'Nama playlist baru': 'New playlist name',
  'Contoh: Perjalanan malam': 'e.g. Night drive',
  Batal: 'Cancel',
  Batalkan: 'Cancel',
  'Membuat…': 'Creating…',
  'Playlist dibuat': 'Playlist created',
  'Gagal membuat playlist': 'Failed to create playlist',
  Keluar: 'Log out',
  Masuk: 'Sign in',
  'Menu pengguna': 'User menu',
  Kembali: 'Back',
  Maju: 'Forward',
  'Tutup panel': 'Close panel',
  'Remote control': 'Remote control',
  Offline: 'Offline',
  'Opsi lainnya': 'More options',
  'Tutup notifikasi': 'Close notification',

  // Player
  'Pilih lagu untuk mulai mendengarkan.': 'Select a song to start listening.',
  'Pilih lagu untuk mulai.': 'Select a song to start.',
  'Tambah ke playlist': 'Add to playlist',
  'Buka album': 'Go to album',
  'Buka artist': 'Go to artist',
  Acak: 'Shuffle',
  Sebelumnya: 'Previous',
  Jeda: 'Pause',
  Putar: 'Play',
  Berikutnya: 'Next',
  Ulangi: 'Repeat',
  'Ulangi satu lagu': 'Repeat one',
  'Ulangi semua': 'Repeat all',
  'Posisi lagu': 'Track position',
  Lirik: 'Lyrics',
  Antrean: 'Queue',
  'Antrean kosong': 'Queue is empty',
  'Antrean ({count} lagu)': 'Queue ({count} songs)',
  'Putar album atau playlist untuk mengisi antrean.': 'Play an album or playlist to fill the queue.',
  Bersihkan: 'Clear',
  'Hapus dari antrean': 'Remove from queue',
  Bisukan: 'Mute',
  Volume: 'Volume',
  'Sedang diputar': 'Now playing',
  'Now playing': 'Now playing',
  Now: 'Now',
  'Tutup lirik': 'Close lyrics',
  'Pilih lagu untuk mulai mendengarkan': 'Select a song to start listening',

  // Track actions
  'Putar radio': 'Play radio',
  'Putar berikutnya': 'Play next',
  'Tambah ke antrean': 'Add to queue',
  'Lihat album': 'View album',
  'Lihat artist': 'View artist',
  'Hapus dari playlist': 'Remove from playlist',
  'Hapus dari favorit': 'Remove from favorites',
  'Tambah ke favorit': 'Add to favorites',
  Disukai: 'Liked',
  Suka: 'Like',

  // Lyrics
  'Belum ada lagu': 'No song yet',
  'Putar lagu untuk melihat lirik.': 'Play a song to see lyrics.',
  'Lirik tidak tersedia': 'Lyrics unavailable',
  'Offset lirik': 'Lyrics offset',
  Reset: 'Reset',
  'Shortcut keyboard': 'Keyboard shortcuts',
  'Putar / jeda': 'Play / pause',
  'Mundur / maju 5 detik': 'Seek back / forward 5 seconds',
  'Lagu sebelumnya / berikutnya': 'Previous / next track',
  'Volume naik / turun': 'Volume up / down',
  'Buka bantuan shortcut': 'Open shortcut help',
  'Tutup modal': 'Close modal',
  'Track ini belum punya file .lrc.': 'This track has no .lrc file.',
  'Lirik butuh koneksi': 'Lyrics need a connection',
  'Lirik tidak diunduh untuk mode offline.': 'Lyrics are not downloaded for offline mode.',
  'File lirik tidak bisa dibaca.': 'The lyrics file could not be read.',

  // Home
  'Mode offline': 'Offline mode',
  'Belum ada unduhan': 'No downloads yet',
  'Sambungkan internet dan unduh album atau playlist dari halaman Downloads.':
    'Connect to the internet and download albums or playlists from the Downloads page.',
  'Gagal memuat beranda': 'Failed to load home',
  'Coba muat ulang.': 'Try reloading.',
  'Siap mendengarkan?': 'Ready to listen?',
  'Putar offline': 'Play offline',
  'Kontrol besar': 'Large controls',
  Lanjutkan: 'Resume',
  'Baru ditambahkan': 'Recently added',
  'Playlist kamu': 'Your playlists',
  'Daily Mix': 'Daily Mix',
  'Sleep timer': 'Sleep timer',
  '15 menit': '15 minutes',
  '30 menit': '30 minutes',
  '60 menit': '60 minutes',
  '90 menit': '90 minutes',
  'Akhir lagu': 'End of track',
  'Matikan sleep timer': 'Turn off sleep timer',
  'Sleep timer selesai': 'Sleep timer finished',
  'Simpan antrean': 'Save queue',
  Rating: 'Rating',
  'Semua genre': 'All genres',
  'Semua playlist': 'All playlists',
  'Tanpa folder': 'No folder',
  'Folder baru': 'New folder',
  Folder: 'Folder',
  'Nama folder': 'Folder name',
  'Folder dibuat': 'Folder created',
  'Gagal membuat folder': 'Failed to create folder',
  'Folder ini kosong': 'This folder is empty',
  'Pindahkan playlist ke folder ini.': 'Move a playlist into this folder.',
  Genre: 'Genre',
  Favorit: 'Liked',
  'Ada lirik': 'Has lyrics',
  'Beri rating {count}': 'Rate {count}',
  'Gagal memberi rating': 'Failed to rate track',
  'Subsonic API': 'Subsonic API',
  'Upload musik': 'Upload music',
  'Manage music': 'Manage music',
  '{count} file upload': '{count} uploaded files',
  'Belum discan': 'Not scanned yet',
  'Duplicate tracks': 'Duplicate tracks',
  'Temukan lagu yang sama di beberapa album atau folder.':
    'Find the same song across multiple albums or folders.',
  '{groups} grup · {tracks} track · {size} bisa dihemat':
    '{groups} groups · {tracks} tracks · {size} can be saved',
  Refresh: 'Refresh',
  Keep: 'Keep',
  'Hapus duplikat {name} dari album {album}? File akan dihapus permanen.':
    'Delete duplicate {name} from album {album}? The file will be permanently deleted.',
  'Duplikat dihapus': 'Duplicate deleted',
  'Gagal menghapus duplikat': 'Failed to delete duplicate',
  'Menghapus…': 'Deleting…',
  'Tidak ada duplikat ditemukan.': 'No duplicates found.',
  'Hanya admin yang bisa mengunggah dan menghapus file.':
    'Only admins can upload and delete files.',
  'Unggah file audio': 'Upload audio files',
  'Mengunggah…': 'Uploading…',
  'Mengunggah {current}/{total} · {percent}%': 'Uploading {current}/{total} · {percent}%',
  'Memproses {current}/{total}…': 'Processing {current}/{total}…',
  '{count} file gagal diunggah: {message}': '{count} files failed to upload: {message}',
  '{count} file duplikat otomatis dihapus': '{count} duplicate files automatically deleted',
  'Progres upload': 'Upload progress',
  'Upload dibatalkan': 'Upload cancelled',
  '{count} file diunggah': '{count} files uploaded',
  'Gagal mengunggah file': 'Failed to upload files',
  'Belum ada file upload.': 'No uploaded files yet.',
  'Hapus file upload {name}?': 'Delete uploaded file {name}?',
  'File dihapus': 'File deleted',
  'Gagal menghapus file': 'Failed to delete file',
  'TV Mode': 'TV Mode',
  Tema: 'Theme',
  Sosial: 'Social',
  Jam: 'Jam',
  'Buat sesi jam dan ajak user lain menambah lagu atau mengontrol playback.':
    'Create a jam session and invite other users to add songs or control playback.',
  'Buat Jam': 'Create Jam',
  'Perangkat ini akan menjadi host dan memutar musik.':
    'This device will be the host and play the music.',
  'Nama Jam (opsional)': 'Jam name (optional)',
  'Gabung Jam': 'Join Jam',
  'Masukkan kode 6 karakter dari host.': 'Enter the 6-character code from the host.',
  'Kode Jam': 'Jam code',
  'Jam aktif': 'Active Jam',
  'Host: {name}': 'Host: {name}',
  '{count} anggota': '{count} members',
  'Salin kode': 'Copy code',
  'Akhiri Jam': 'End Jam',
  'Keluar dari Jam': 'Leave Jam',
  'Sekarang diputar': 'Now playing',
  'Menunggu host': 'Waiting for host',
  'Host belum mulai memutar lagu.': 'The host has not started playing yet.',
  Anggota: 'Members',
  Host: 'Host',
  Guest: 'Guest',
  'Cari lagu untuk Jam…': 'Search songs for the Jam…',
  'Ditambahkan ke Jam': 'Added to Jam',
  'Jam dibuat': 'Jam created',
  'Gagal membuat Jam': 'Failed to create Jam',
  'Bergabung ke Jam': 'Joined Jam',
  'Jam tidak ditemukan': 'Jam not found',
  'Kode Jam disalin': 'Jam code copied',
  'Jam berakhir': 'Jam ended',
  'Tema tampilan': 'Display theme',
  'Pilih tema tampilan Nada.': "Choose Nada's display theme.",
  Gelap: 'Dark',
  Terang: 'Light',
  'Ikuti sistem': 'Follow system',
  'Pilih lagu dari perangkat lain untuk mulai.':
    'Choose a song from another device to start.',
  'Spasi: putar/jeda': 'Space: play/pause',
  'Shift + panah: lagu berikutnya/sebelumnya': 'Shift + arrows: next/previous',
  'L: lirik': 'L: lyrics',
  'F: fullscreen': 'F: fullscreen',
  'Gunakan API key ini sebagai password di client OpenSubsonic.':
    'Use this API key as the password in OpenSubsonic clients.',
  'API key': 'API key',
  'Salin API key': 'Copy API key',
  'Ganti API key': 'Rotate API key',
  Cabut: 'Revoke',
  'Belum ada API key. Buat satu untuk menghubungkan client OpenSubsonic.':
    'No API key yet. Create one to connect OpenSubsonic clients.',
  'Buat API key': 'Create API key',
  'API key dibuat': 'API key created',
  'Gagal membuat API key': 'Failed to create API key',
  'API key dicabut': 'API key revoked',
  'Gagal mencabut API key': 'Failed to revoke API key',
  'API key disalin': 'API key copied',
  'URL server: {url}/rest': 'Server URL: {url}/rest',
  'Antrean disimpan': 'Queue saved',
  'Gagal menyimpan antrean': 'Failed to save queue',
  'Dibuat dari kebiasaan mendengarkanmu': 'Made from your listening habits',
  'Paling sering diputar': 'Most played',
  'Temukan lagi': 'Rediscover',
  'Album yang belum kamu sentuh belakangan ini': "Albums you haven't touched lately",
  'Tambahkan musik ke folder library, lalu jalankan scan dari Pengaturan.':
    'Add music to the library folder, then run a scan from Settings.',
  'Putar semua': 'Play all',
  'Lihat semua': 'See all',
  'Lihat unduhan': 'View downloads',
  'Jelajahi library': 'Explore library',
  'Baru diputar': 'Recently played',
  'Terakhir kamu dengarkan': 'Last played',
  'Jelajahi genre': 'Explore genres',
  Populer: 'Popular',

  // Search
  Semua: 'All',
  Lagu: 'Songs',
  Album: 'Albums',
  Artist: 'Artists',
  'Pencarian terakhir': 'Recent searches',
  'Coba lagi.': 'Try again.',
  'Tidak ada lagu yang cocok.': 'No matching songs.',
  'Coba kata kunci lain, atau cek ejaan.': 'Try another keyword, or check the spelling.',
  'Ketik minimal 2 karakter untuk mencari lagu.': 'Type at least 2 characters to search for songs.',
  'Mencari…': 'Searching…',
  'Genre belum tersedia. Jalankan enrichment metadata di Pengaturan.':
    'Genres are not available yet. Run metadata enrichment in Settings.',

  // Library
  'Library kamu': 'Your library',
  'Mode offline — hanya koleksi terunduh yang tampil.':
    'Offline mode — only downloaded collections are shown.',
  Terbaru: 'Newest',
  Judul: 'Title',
  Tahun: 'Year',
  Nama: 'Name',
  'Paling sering': 'Most played',
  'Kamu sedang offline': 'You are offline',
  'Buka tab Offline untuk memutar koleksi yang sudah diunduh.':
    'Open the Offline tab to play downloaded collections.',
  'Belum ada album': 'No albums yet',
  'Belum ada artist': 'No artists yet',
  'Belum ada lagu disukai': 'No liked songs yet',
  'Tekan ikon hati pada lagu mana pun untuk menyimpannya di sini.':
    'Tap the heart icon on any song to save it here.',
  'Unduh album atau playlist untuk mendengarkan tanpa internet.':
    'Download albums or playlists to listen without the internet.',
  'Semua lagu': 'All songs',
  'Belum ada playlist. Buat satu di bawah.': 'No playlists yet. Create one below.',
  'Buat playlist dari sidebar.': 'Create a playlist from the sidebar.',

  // Album / artist
  'Putar album': 'Play album',
  'Acak album': 'Shuffle album',
  'Album tidak ditemukan': 'Album not found',
  'Album ini belum diunduh untuk mode offline.': 'This album is not downloaded for offline mode.',
  'Artist tidak ditemukan': 'Artist not found',
  'Artist butuh koneksi internet.': 'Artist requires an internet connection.',
  'Muncul di': 'Appears on',
  'Belum ada musik': 'No music yet',
  'Artist ini belum punya track di library.': 'This artist has no tracks in the library.',

  // Playlist
  'Geser untuk mengubah urutan': 'Drag to reorder',
  'Cari lagu untuk ditambahkan…': 'Search for songs to add…',
  'Sudah ada': 'Already added',
  'Menambah…': 'Adding…',
  Tambah: 'Add',
  'Playlist tidak ditemukan': 'Playlist not found',
  'Playlist ini belum diunduh.': 'This playlist is not downloaded.',
  'Playlist diperbarui': 'Playlist updated',
  'Gagal menyimpan playlist': 'Failed to save playlist',
  'Gagal menghapus track': 'Failed to remove track',
  'Playlist dihapus': 'Playlist deleted',
  'Gagal menghapus playlist': 'Failed to delete playlist',
  'Gagal mengubah urutan': 'Failed to reorder',
  'Playlist otomatis': 'Smart playlist',
  'Auto add': 'Auto add',
  'Auto add lagu baru berdasarkan judul playlist': 'Auto-add new songs based on playlist title',
  'Judul playlist dicocokkan dengan nama artist, album, genre, atau judul lagu.':
    'The playlist title is matched against artist, album, genre, or song title.',
  'Playlist bersama': 'Shared playlist',
  'Hapus playlist': 'Delete playlist',
  'Playlist masih kosong': 'Playlist is still empty',
  'Tambahkan lagu untuk memulai.': 'Add songs to get started.',
  'Belum ada lagu di playlist ini.': 'No songs in this playlist yet.',
  'Edit playlist': 'Edit playlist',
  'Bagikan ke semua user': 'Share with all users',
  'Menyimpan…': 'Saving…',
  Simpan: 'Save',
  Deskripsi: 'Description',

  // Liked
  'Liked Songs butuh koneksi': 'Liked Songs needs a connection',
  'Unduh album atau playlist untuk mendengarkan offline.':
    'Download albums or playlists to listen offline.',

  // Downloads
  'Unduh album dan playlist untuk diputar tanpa internet.':
    'Download albums and playlists to play without the internet.',
  'Kamu sedang offline. Koleksi di bawah bisa diputar.':
    'You are offline. The collections below can be played.',
  'menghitung penyimpanan…': 'calculating storage…',
  'Mode offline — hanya track yang sudah diunduh yang bisa diputar.':
    'Offline mode — only downloaded tracks can be played.',
  'Unduhan aktif': 'Active downloads',
  'Menyiapkan…': 'Preparing…',
  Dibatalkan: 'Cancelled',
  'Koleksi offline': 'Offline collections',
  'Belum ada koleksi offline': 'No offline collections yet',
  'Buka album atau playlist, lalu tekan tombol Unduh.':
    'Open an album or playlist, then press the Download button.',
  'Unduhan dibatalkan': 'Download cancelled',
  'Sudah terunduh. Kelola di halaman Downloads.': 'Already downloaded. Manage it on the Downloads page.',
  'Butuh koneksi untuk mengunduh': 'Connection required to download',
  Terunduh: 'Downloaded',
  Unduh: 'Download',
  'Coba lagi': 'Try again',
  'Batalkan unduhan': 'Cancel download',
  'Tersedia offline': 'Available offline',
  'Unduh untuk diputar offline': 'Download to play offline',
  'Penyimpanan dilindungi dari pembersihan otomatis':
    'Storage protected from automatic cleanup',
  'Browser menolak permintaan': 'Browser denied the request',
  'Tidak didukung browser ini': 'Not supported by this browser',
  'Unduhan dihapus': 'Download removed',
  'Hapus semua unduhan offline? Tindakan ini tidak bisa dibatalkan.':
    'Delete all offline downloads? This action cannot be undone.',
  'Semua unduhan dihapus': 'All downloads removed',
  'Hapus semua': 'Delete all',
  Hapus: 'Delete',
  'Buka Downloads': 'Open Downloads',

  // Settings
  'Akun & server': 'Account & server',
  'Kelola profil, keamanan, dan library Nada.': 'Manage your profile, security, and Nada library.',
  Profil: 'Profile',
  'Informasi akun yang sedang aktif.': 'Information about the active account.',
  Administrator: 'Administrator',
  User: 'User',
  'Ganti password': 'Change password',
  'Minimal 8 karakter. Sesi lain akan keluar.': 'At least 8 characters. Other sessions will be signed out.',
  'Password saat ini': 'Current password',
  'Password baru': 'New password',
  'Ulangi password baru': 'Repeat new password',
  'Simpan password': 'Save password',
  'Password baru minimal 8 karakter': 'New password must be at least 8 characters',
  'Konfirmasi password tidak sama': 'Password confirmation does not match',
  'Password diperbarui': 'Password updated',
  'Gagal mengganti password': 'Failed to change password',
  'Status library': 'Library status',
  'Scan dan enrichment metadata.': 'Scan and metadata enrichment.',
  'Butuh koneksi internet.': 'Internet connection required.',
  'Memuat statistik…': 'Loading statistics…',
  Database: 'Database',
  Cover: 'Covers',
  'Scan berjalan…': 'Scan running…',
  'Scan library': 'Scan library',
  'Enrichment berjalan…': 'Enrichment running…',
  'Enrich metadata': 'Enrich metadata',
  berjalan: 'running',
  idle: 'idle',
  'Gagal memuat statistik.': 'Failed to load statistics.',
  'User (section)': 'Users',
  'Username baru': 'New username',
  'Password sementara': 'Temporary password',
  'wajib ganti password': 'must change password',
  'Tentang Nada': 'About Nada',
  'Music player self-hosted untuk library pribadi.':
    'Self-hosted music player for your personal library.',
  'Versi {version}.': 'Version {version}.',
  'Berikan password ini ke {username}. User wajib menggantinya saat login.':
    'Give this password to {username}. The user must change it when signing in.',
  'Salin password': 'Copy password',
  'Password disalin': 'Password copied',
  'Username wajib, password minimal 8 karakter':
    'Username is required, password must be at least 8 characters',
  'User dibuat': 'User created',
  'Gagal membuat user': 'Failed to create user',
  'Gagal reset password': 'Failed to reset password',
  'User dihapus': 'User deleted',
  'Gagal menghapus user': 'Failed to delete user',
  Bahasa: 'Language',
  'Bahasa tampilan': 'Display language',
  'Pilih bahasa tampilan Nada.': "Choose Nada's display language.",
  'Pilih perangkat untuk memindahkan playback. Kontrol berjalan dari perangkat ini.':
    'Choose a device to move playback to. Controls run from this device.',
  'Perangkat ini': 'This device',
  Aktif: 'Active',
  Putuskan: 'Disconnect',
  'Pindah ke sini': 'Move here',
  Online: 'Online',
  Terhubung: 'Connected',
  'Putar di sini': 'Play here',
  'Playback dipindahkan ke {name}': 'Playback moved to {name}',
  'Playback dipindahkan ke perangkat ini': 'Playback moved to this device',
  'Semua perangkat lain sedang offline. Buka Nada di perangkat itu untuk menyambungkan.':
    'All other devices are offline. Open Nada on that device to connect it.',
  'Menunggu status dari {name}…': 'Waiting for status from {name}…',
  'Mengontrol {name}': 'Controlling {name}',
  'Memutar di {name}': 'Playing on {name}',

  // Auth
  'Music player pribadi': 'Personal music player',
  'Gunakan akun Nada kamu.': 'Use your Nada account.',
  Username: 'Username',
  Password: 'Password',
  'Gagal masuk': 'Failed to sign in',
  'Akun dibuat oleh admin. Hubungi admin kalau lupa password.':
    'Accounts are created by an admin. Contact an admin if you forgot your password.',
  'Memuat…': 'Loading…',
  'Memuat': 'Loading',

  // Car mode
  'Pilih sumber musik untuk mulai. Kontrol besar, aman disentuh saat berhenti.':
    'Choose a music source to start. Large controls, safe to touch while stopped.',
  'Layar aktif': 'Screen on',
  'Wake lock': 'Wake lock',
  'Mendengarkan…': 'Listening…',
  Voice: 'Voice',
  'Perintah suara': 'Voice command',
  'Perintah tidak dikenal': 'Unknown command',
  Fullscreen: 'Fullscreen',
  'Fullscreen tidak didukung browser ini': 'Fullscreen is not supported by this browser',
  'Tidak ada hasil': 'No results',
  'Pencarian gagal': 'Search failed',
  'Acak mati': 'Shuffle off',
  'Acak aktif': 'Shuffle on',
  'Ditambahkan ke Liked Songs': 'Added to Liked Songs',
  'Gagal menyukai lagu': 'Failed to like song',
  'Gagal mengubah favorit': 'Failed to change favorite',
  'Gagal menambah ke playlist': 'Failed to add to playlist',
  'Gagal mengirim perintah': 'Failed to send command',
  'Perangkat tujuan sedang offline': 'The target device is offline',
  'Belum ada perangkat lain': 'No other devices yet',
  'Buka Nada di HP, tablet, atau browser lain dengan akun yang sama, lalu buka menu ini lagi.':
    'Open Nada on your phone, tablet, or another browser with the same account, then open this menu again.',
  'Volume perangkat tujuan': 'Target device volume',
  'Posisi lagu di perangkat tujuan': 'Track position on the target device',
  'Mobile': 'Mobile',
  Browser: 'Browser',

  // Misc
  'Halaman tidak ditemukan': 'Page not found',
  'Tautan ini mungkin sudah tidak ada.': 'This link may no longer exist.',
  'Kembali ke beranda': 'Back to home',
  'Putar playlist': 'Play playlist',
  'Acak playlist': 'Shuffle playlist',
  Public: 'Public',
  Private: 'Private',
  'Visibilitas': 'Visibility',
  'Private — hanya saya': 'Private — only me',
  'Public — semua user': 'Public — all users',
  'Public liked songs': 'Public liked songs',
  Collab: 'Collab',
  Statistik: 'Statistics',
  'Statistik butuh koneksi': 'Statistics need a connection',
  'Buka Nada online untuk melihat statistik mendengarkan.':
    'Go online to see your listening statistics.',
  'Nada Wrapped': 'Nada Wrapped',
  'Gagal memuat statistik': 'Failed to load statistics',
  'Belum ada riwayat mendengarkan untuk tahun ini.':
    'No listening history for this year yet.',
  'Belum ada statistik': 'No statistics yet',
  'Putar beberapa lagu dan kembali lagi nanti.': 'Play some songs and come back later.',
  '{minutes} menit · {plays} putaran · {tracks} lagu unik':
    '{minutes} minutes · {plays} plays · {tracks} unique songs',
  menit: 'minutes',
  putaran: 'plays',
  'lagu unik': 'unique songs',
  'genre teratas': 'top genre',
  'Aktivitas bulanan': 'Monthly activity',
  'Lagu teratas': 'Top songs',
  'Album teratas': 'Top albums',
  'Artist teratas': 'Top artists',
  '{count} putaran': '{count} plays',
  Kolaborator: 'Collaborators',
  'Kolaborator ditambahkan': 'Collaborator added',
  'Gagal menambah kolaborator': 'Failed to add collaborator',
  'Gagal mengubah role': 'Failed to change role',
  'Hapus {name} dari kolaborator?': 'Remove {name} from collaborators?',
  'Kolaborator dihapus': 'Collaborator removed',
  'Gagal menghapus kolaborator': 'Failed to remove collaborator',
  Editor: 'Editor',
  Viewer: 'Viewer',
  Owner: 'Owner',
  '{count} kolaborator': '{count} collaborators',
  'Undang user lain untuk melihat atau mengedit playlist ini.':
    'Invite other users to view or edit this playlist.',
  'Liked Songs sekarang publik': 'Liked Songs is now public',
  'Liked Songs sekarang privat': 'Liked Songs is now private',
  'Gagal mengubah visibilitas': 'Failed to change visibility',
  'Liked Songs ini privat': 'This Liked Songs is private',
  'User ini belum membuka Liked Songs-nya untuk publik.':
    'This user has not made their Liked Songs public.',
  'Oleh {name}': 'By {name}',
  'Liked Songs oleh {name}': 'Liked Songs by {name}',
  'User ini belum menyukai lagu.': 'This user has not liked any songs yet.',
  'Ubah visibilitas Liked Songs': 'Change Liked Songs visibility',
  Privasi: 'Privacy',
  'Atur siapa yang bisa melihat Liked Songs kamu.':
    'Control who can see your Liked Songs.',
  'Playlist publik': 'Public playlist',
  'Playlist privat': 'Private playlist',
  'Link disalin': 'Link copied',
  'Gagal membagikan link': 'Failed to share link',
  Bagikan: 'Share',
  'Profil publik': 'Public profile',
  'Memuat profil…': 'Loading profile…',
  'Profil tidak ditemukan': 'Profile not found',
  'User ini tidak ada atau profilnya tidak bisa diakses.':
    'This user does not exist or their profile is not accessible.',
  '{count} playlist publik': '{count} public playlists',
  '{count} lagu disukai': '{count} liked songs',
  'Liked Songs publik': 'Public Liked Songs',
  'Liked Songs privat': 'Private Liked Songs',
  'Kelola profil': 'Manage profile',
  'Lihat profil': 'View profile',
  'Belum ada playlist publik': 'No public playlists yet',
  'Ubah playlist menjadi publik untuk menampilkannya di profil.':
    'Make a playlist public to show it on your profile.',
  'User ini belum membagikan playlist publik.':
    'This user has not shared any public playlists.',
  'Tutup': 'Close',
  'Cari lagu, album, artist…': 'Search songs, albums, artists…',
  Bersama: 'Shared',
  'Buat & tambah': 'Create & add',
  '{albumCount} album · {trackCount} lagu': '{albumCount} albums · {trackCount} songs',
  'Masuk…': 'Signing in…',
  'Gagal memutar audio. Coba lagi.': 'Failed to play audio. Try again.',
  'Scan dimulai': 'Scan started',
  'Enrichment dimulai': 'Enrichment started',
  'Gagal memulai scan': 'Failed to start scan',
  'Gagal memulai enrichment': 'Failed to start enrichment',
  'Hapus {username}': 'Delete {username}',
  'Reset password untuk {username}?': 'Reset password for {username}?',
  'Hapus user {username}?': 'Delete user {username}?',
  'Tambah user': 'Add user',
  'Kelola akses ke Nada.': 'Manage access to Nada.',
  'Buat user': 'Create user',
  'Selamat pagi': 'Good morning',
  'Selamat siang': 'Good afternoon',
  'Selamat sore': 'Good evening',
  'Selamat malam': 'Good night',
  'Radio butuh koneksi; memutar lagu ini saja':
    'Radio needs a connection; playing this song only',
  'Gagal memuat radio; memutar lagu ini saja':
    'Failed to load radio; playing this song only',
  'Radio pintar': 'Smart radio',
  Radio: 'Radio',
  'Album ini belum punya track': 'This album has no tracks yet',
  'Gagal memutar album': 'Failed to play album',
  'Playlist ini masih kosong': 'This playlist is still empty',
  'Gagal memutar playlist': 'Failed to play playlist',
  'Belum ada track untuk artist ini': 'No tracks for this artist yet',
  'Gagal memutar artist': 'Failed to play artist',
  'Belum ada lagu yang disukai': 'No liked songs yet',
  'Gagal memutar liked songs': 'Failed to play liked songs',
  'Library masih kosong': 'Your library is still empty',
  'Gagal memutar library': 'Failed to play library',
  'Gagal menambah ke antrean': 'Failed to add to queue',
  'Acak Liked Songs': 'Shuffle Liked Songs',
  'Acak semua lagu': 'Shuffle all songs',
  'Lanjutkan antrean': 'Resume queue',
  Autoplay: 'Autoplay',
  'Autoplay butuh koneksi': 'Autoplay needs a connection',
  'Autoplay pintar': 'Smart autoplay',
  'Belum ada playlist': 'No playlists yet',
  'Gagal memuat autoplay; antrean berhenti': 'Failed to load autoplay; queue stopped',
  'Gagal memutar track': 'Failed to play track',
  'Gagal menambah track': 'Failed to add track',
  'Halo {username}, password sementara wajib diganti sebelum melanjutkan.':
    'Hi {username}, you must change the temporary password before continuing.',
  'Hapus playlist “{name}”?': 'Delete playlist “{name}”?',
  'Hapus unduhan {name}': 'Delete download {name}',
  'Hapus unduhan “{name}”?': 'Delete download “{name}”?',
  'Hasil: {query}': 'Results: {query}',
  'Kembali ke library': 'Back to library',
  'Layar tetap menyala': 'Keep the screen on',
  'Lebih dari {name}': 'More from {name}',
  'Lindungi penyimpanan': 'Protect storage',
  'Maju 10 detik': 'Forward 10 seconds',
  'Memutar album {name}': 'Playing album {name}',
  'Memutar playlist {name}': 'Playing playlist {name}',
  'Memutar {title}': 'Playing {title}',
  Mengontrol: 'Controlling',
  'Mini player': 'Mini player',
  'Mundur 10 detik': 'Back 10 seconds',
  'Nada membaca folder musik secara langsung, menyimpan metadata di SQLite, dan tidak mengubah file musikmu. Versi {version}.':
    'Nada reads your music folder directly, stores metadata in SQLite, and does not modify your music files. Version {version}.',
  'Nada memutar library pribadimu di desktop, HP, dan head unit mobil. Playlist, lirik, dan unduhan offline tetap dalam kendalimu.':
    'Nada plays your personal library on desktop, phone, and car head units. Playlists, lyrics, and offline downloads stay in your control.',
  'Offline & PWA': 'Offline & PWA',
  'Penyimpanan dilindungi': 'Storage protected',
  'Perintah tidak dikenal: “{raw}”': 'Unknown command: “{raw}”',
  'Playlist & antrean': 'Playlist & queue',
  'Semua musikmu,': 'All your music,',
  'Tambah lagu': 'Add songs',
  'dari {size} kuota browser': 'of {size} browser quota',
  'di satu tempat.': 'in one place.',
  '{albumCount} album · {artistCount} artist · {trackCount} lagu':
    '{albumCount} albums · {artistCount} artists · {trackCount} songs',
  '{count} koleksi · {size} dipakai': '{count} collections · {size} used',
  '{updated} diperbarui / {failed} gagal': '{updated} updated / {failed} failed',
  '{count} album · {trackCount} lagu': '{count} albums · {trackCount} songs',
  'Buka album {title}': 'Open album {title}',
  'Buka artist {name}': 'Open artist {name}',
  'Buka playlist {name}': 'Open playlist {name}',
  'Ditambahkan ke {name}': 'Added to {name}',
  'Tidak ada hasil untuk “{query}”': 'No results for “{query}”',
  '{count} album': '{count} albums',
  '{count} album terbaru, {likedCount} lagu disukai.':
    '{count} recently added albums, {likedCount} liked songs.',
  '{count} lagu': '{count} songs',
  '{prefix} siap · {count} lagu': '{prefix} ready · {count} songs',
  '{title} ditambahkan ke antrean': '{title} added to queue',
};

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (text: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

let activeLocale: Locale = 'id';

function interpolate(template: string, vars?: Record<string, string | number>) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? `{${key}}`));
}

/** Translate a string using the currently active locale. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const template = activeLocale === 'en' ? (EN[text] ?? text) : text;
  return interpolate(template, vars);
}

export function getLocale(): Locale {
  return activeLocale;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'id' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return navigator.language?.toLowerCase().startsWith('id') ? 'id' : 'en';
  });

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  activeLocale = locale;

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n harus dipakai di dalam I18nProvider');
  return context;
}
