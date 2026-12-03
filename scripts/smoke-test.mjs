#!/usr/bin/env node
/**
 * End-to-end smoke test against a running Nada instance.
 *
 *   NADA_URL=https://media.faruzaan.web.id \
 *   NADA_USERNAME=admin \
 *   NADA_PASSWORD='...' \
 *   node scripts/smoke-test.mjs
 */

const base = (process.env.NADA_URL ?? 'http://127.0.0.1:8300').replace(/\/$/, '');
const username = process.env.NADA_USERNAME ?? 'admin';
const password = process.env.NADA_PASSWORD;

if (!password) {
  console.error('NADA_PASSWORD wajib diisi');
  process.exit(1);
}

let cookie = '';
let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    return;
  }
  failures += 1;
  console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
}

async function request(path, init = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set('Cookie', cookie);
  const response = await fetch(`${base}${path}`, { ...init, headers, redirect: 'manual' });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return response;
}

async function main() {
  console.log(`Nada smoke test: ${base}`);

  const health = await request('/api/health');
  const healthBody = await health.json();
  check('health 200', health.status === 200);
  check('library tidak kosong', healthBody.tracks > 0, `${healthBody.tracks} track`);
  check('scan tidak error', healthBody.scan?.phase !== 'error', healthBody.scan?.error ?? '');

  const login = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  check('login 200', login.status === 200, String(login.status));
  if (login.status !== 200) {
    console.error(await login.text());
    process.exit(1);
  }

  const home = await request('/api/home');
  const homeBody = await home.json();
  check('home 200', home.status === 200);
  check('home punya album', (homeBody.recentlyAdded?.length ?? 0) > 0);

  const albums = await request('/api/albums?limit=1&sort=recent');
  const albumsBody = await albums.json();
  check('albums 200', albums.status === 200);
  const album = albumsBody.items?.[0];
  check('album tersedia', Boolean(album));

  if (album) {
    const detail = await request(`/api/albums/${album.id}`);
    const detailBody = await detail.json();
    check('album detail 200', detail.status === 200);
    check('album punya track', (detailBody.tracks?.length ?? 0) > 0);
    const cover = await request(`/api/covers/${album.id}/320.webp`);
    check('cover 200', cover.status === 200);
    check('cover webp', (cover.headers.get('content-type') ?? '').includes('image/webp'));

    const track = detailBody.tracks?.[0];
    if (track) {
      const stream = await request(`/api/stream/${track.id}`, {
        headers: { Range: 'bytes=0-1023' },
      });
      check('stream Range 206', stream.status === 206, String(stream.status));
      check(
        'stream Content-Range',
        (stream.headers.get('content-range') ?? '').startsWith('bytes 0-1023/'),
      );
      check('stream Accept-Ranges', stream.headers.get('accept-ranges') === 'bytes');
      if (track.hasLyrics) {
        const lyrics = await request(`/api/tracks/${track.id}/lyrics`);
        check('lyrics 200', lyrics.status === 200);
      }
    }
  }

  const search = await request(`/api/search?q=${encodeURIComponent('love')}`);
  const searchBody = await search.json();
  check('search 200', search.status === 200);
  check(
    'search menghasilkan sesuatu',
    (searchBody.tracks?.length ?? 0) + (searchBody.albums?.length ?? 0) > 0,
  );

  const playlists = await request('/api/playlists');
  const playlistsBody = await playlists.json();
  check('playlists 200', playlists.status === 200);
  check('playlist shared/owned', Array.isArray(playlistsBody.items));

  if (failures > 0) {
    console.error(`\n${failures} pemeriksaan gagal`);
    process.exit(1);
  }
  console.log('\nSemua pemeriksaan lulus');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
