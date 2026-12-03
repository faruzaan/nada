import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createFixture, type Fixture } from './helpers/fixtures';

let fixture: Fixture;

beforeAll(async () => {
  fixture = await createFixture();
});

afterAll(async () => {
  await fixture.cleanup();
});

describe('library API', () => {
  it('reports health and library counts', async () => {
    const response = await request(fixture.app).get('/api/health').expect(200);
    expect(response.body).toMatchObject({ ok: true, tracks: 3, albums: 2, artists: 2 });
  });

  it('requires authentication for library endpoints', async () => {
    await request(fixture.app).get('/api/albums').expect(401);
  });

  it('lists albums and returns ordered tracks', async () => {
    const albums = await fixture.agent.get('/api/albums').expect(200);
    expect(albums.body.total).toBe(2);
    const album = albums.body.items.find((item: { title: string }) => item.title === 'Album One');
    expect(album).toBeTruthy();

    const detail = await fixture.agent.get(`/api/albums/${album.id}`).expect(200);
    expect(detail.body.tracks.map((track: { title: string }) => track.title)).toEqual([
      'First Song',
      'Second Song',
    ]);
    expect(detail.body.album.trackCount).toBe(2);
  });

  it('searches tracks with FTS', async () => {
    const response = await fixture.agent.get('/api/search?q=First').expect(200);
    expect(response.body.tracks).toHaveLength(1);
    expect(response.body.tracks[0].title).toBe('First Song');
  });

  it('serves generated covers', async () => {
    const albums = await fixture.agent.get('/api/albums').expect(200);
    const album = albums.body.items[0];
    const cover = await fixture.agent
      .get(`/api/covers/${album.id}/320.webp`)
      .expect(200)
      .expect('Content-Type', /image\/webp/);
    expect(cover.body.length).toBeGreaterThan(100);
  });

  it('streams audio with Range support', async () => {
    const tracks = await fixture.agent.get('/api/tracks?limit=1').expect(200);
    const track = tracks.body.items[0];
    const partial = await fixture.agent
      .get(`/api/stream/${track.id}`)
      .set('Range', 'bytes=0-99')
      .expect(206);
    expect(partial.headers['content-range']).toMatch(/^bytes 0-99\//);
    expect(partial.body.length).toBe(100);

    await fixture.agent
      .get(`/api/stream/${track.id}`)
      .expect(200)
      .expect('Accept-Ranges', 'bytes');
  });

  it('builds a genre-first radio queue without duplicates', async () => {
    const tracks = await fixture.agent.get('/api/tracks?limit=10').expect(200);
    const seed = tracks.body.items.find((track: { title: string }) => track.title === 'First Song');
    const radio = await fixture.agent
      .get(`/api/tracks/${seed.id}/radio?limit=10`)
      .expect(200);
    expect(radio.body.seed.id).toBe(seed.id);
    expect(radio.body.genre).toBe('Pop');
    expect(radio.body.source).toBe('metadata');
    expect(radio.body.items[0].id).toBe(seed.id);
    expect(radio.body.items.length).toBeGreaterThan(1);
    const ids = radio.body.items.map((track: { id: number }) => track.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('returns synced lyrics', async () => {
    const tracks = await fixture.agent.get('/api/tracks?limit=10').expect(200);
    const first = tracks.body.items.find((track: { title: string }) => track.title === 'First Song');
    const lyrics = await fixture.agent.get(`/api/tracks/${first.id}/lyrics`).expect(200);
    expect(lyrics.body.synced).toBe(true);
    expect(lyrics.body.lines[0]).toEqual({ timeMs: 0, text: 'First line' });
  });
});

describe('remote devices', () => {
  it('registers devices, lists active devices, and rejects offline targets', async () => {
    await fixture.agent
      .post('/api/devices/register')
      .send({ deviceId: 'qa-device-a', name: 'QA Browser', kind: 'browser' })
      .expect(201);
    await fixture.agent
      .post('/api/devices/register')
      .send({ deviceId: 'qa-device-b', name: 'QA Phone', kind: 'mobile' })
      .expect(201);

    const list = await fixture.agent.get('/api/devices').expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.every((device: { isActive: boolean }) => device.isActive)).toBe(true);

    const heartbeat = await fixture.agent
      .post('/api/devices/heartbeat')
      .send({ deviceId: 'qa-device-a', state: { isPlaying: false, volume: 0.7 } })
      .expect(200);
    expect(heartbeat.body.ok).toBe(true);

    await fixture.agent
      .post('/api/devices/qa-device-b/command')
      .send({ type: 'play' })
      .expect(409);

    await fixture.agent.delete('/api/devices/qa-device-b').expect(200);
    const after = await fixture.agent.get('/api/devices').expect(200);
    expect(after.body.items).toHaveLength(1);
  });

  it('requires authentication for device listing', async () => {
    await request(fixture.app).get('/api/devices').expect(401);
  });
});

describe('playlists, favorites, plays', () => {
  it('creates a playlist, adds, reorders, and removes items', async () => {
    const created = await fixture.agent
      .post('/api/playlists')
      .send({ name: 'Test Playlist' })
      .expect(201);
    const playlistId = created.body.id;

    const tracks = await fixture.agent.get('/api/tracks?limit=10').expect(200);
    const ids = tracks.body.items.map((track: { id: number }) => track.id);
    const added = await fixture.agent
      .post(`/api/playlists/${playlistId}/items`)
      .send({ trackIds: ids })
      .expect(201);
    expect(added.body.tracks).toHaveLength(3);

    const itemIds = added.body.tracks.map((track: { itemId: number }) => track.itemId);
    const reordered = await fixture.agent
      .put(`/api/playlists/${playlistId}/order`)
      .send({ itemIds: [...itemIds].reverse() })
      .expect(200);
    expect(reordered.body.tracks.map((track: { itemId: number }) => track.itemId)).toEqual(
      [...itemIds].reverse(),
    );

    await fixture.agent
      .delete(`/api/playlists/${playlistId}/items/${itemIds[0]}`)
      .expect(200);
    const detail = await fixture.agent.get(`/api/playlists/${playlistId}`).expect(200);
    expect(detail.body.tracks).toHaveLength(2);
  });

  it('toggles track favorites', async () => {
    const tracks = await fixture.agent.get('/api/tracks?limit=1').expect(200);
    const trackId = tracks.body.items[0].id;
    await fixture.agent.put(`/api/favorites/track/${trackId}`).expect(200);
    const ids = await fixture.agent.get('/api/favorites/ids').expect(200);
    expect(ids.body.tracks).toContain(trackId);
    const liked = await fixture.agent.get('/api/favorites/tracks').expect(200);
    expect(liked.body.items).toHaveLength(1);
    await fixture.agent.delete(`/api/favorites/track/${trackId}`).expect(200);
    const after = await fixture.agent.get('/api/favorites/ids').expect(200);
    expect(after.body.tracks).not.toContain(trackId);
  });

  it('records plays and exposes them on the home feed', async () => {
    const tracks = await fixture.agent.get('/api/tracks?limit=1').expect(200);
    const trackId = tracks.body.items[0].id;
    await fixture.agent
      .post('/api/plays')
      .send({ trackId, playedMs: 40_000, completed: true })
      .expect(200);
    const home = await fixture.agent.get('/api/home').expect(200);
    expect(home.body.recentlyPlayed[0].id).toBe(trackId);
    expect(home.body.mostPlayed[0].id).toBe(trackId);
  });

  it('protects admin endpoints', async () => {
    const created = await fixture.agent
      .post('/api/admin/users')
      .send({ username: 'regular', password: 'regular-password', role: 'user' })
      .expect(201);
    expect(created.body.username).toBe('regular');
    const stats = await fixture.agent.get('/api/admin/stats').expect(200);
    expect(stats.body.tracks).toBe(3);

    const reset = await fixture.agent
      .post(`/api/admin/users/${created.body.id}/reset-password`)
      .send({})
      .expect(200);
    expect(reset.body.password.length).toBeGreaterThan(8);

    await fixture.agent.delete(`/api/admin/users/${created.body.id}`).expect(200);
  });
});
