import path from 'node:path';
import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { verifyPassword } from '../auth/passwords';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler } from '../lib/errors';
import type { LibraryScanner } from '../scanner/scanner';
import { ensureCoverSize } from '../scanner/covers';
import { APP_VERSION } from '../../shared/version';
import type { AlbumSummary, ArtistSummary, Track } from '../../shared/types';
import {
  getAlbum,
  getAlbumTracks,
  getArtist,
  getPlaylist,
  getTrack,
  getTracksByIds,
  listAlbums,
  listArtists,
  listPlaylists,
  search,
} from '../services/library';

const API_VERSION = '1.16.1';
const IGNORED_ARTICLES = 'The El La Los Las Le Les';

interface SubsonicUserRow {
  id: number;
  username: string;
  password_hash: string;
  subsonic_api_key: string | null;
}

type Params = Record<string, unknown>;

function text(params: Params, key: string): string | undefined {
  const value = params[key];
  if (Array.isArray(value)) return value[0] === undefined ? undefined : String(value[0]);
  return value === undefined || value === null ? undefined : String(value);
}

function textList(params: Params, key: string): string[] {
  const value = params[key];
  if (Array.isArray(value)) return value.map(String);
  return value === undefined || value === null ? [] : [String(value)];
}

function numericId(value: string | undefined, prefix: string): number | null {
  if (!value) return null;
  const raw = value.startsWith(`${prefix}-`) ? value.slice(prefix.length + 1) : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function ok(res: Response, payload: Record<string, unknown> = {}): void {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    'subsonic-response': {
      status: 'ok',
      version: API_VERSION,
      type: 'nada',
      serverVersion: APP_VERSION,
      ...payload,
    },
  });
}

function fail(res: Response, code: number, message: string): void {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    'subsonic-response': {
      status: 'failed',
      version: API_VERSION,
      type: 'nada',
      serverVersion: APP_VERSION,
      error: { code, message },
    },
  });
}

function song(track: Track) {
  return {
    id: `tr-${track.id}`,
    parent: `al-${track.albumId}`,
    isDir: false,
    title: track.title,
    album: track.albumTitle,
    artist: track.artistName,
    track: track.trackNo ?? 0,
    year: 0,
    genre: '',
    coverArt: `al-${track.albumId}`,
    size: 0,
    contentType: 'audio/mpeg',
    suffix: 'mp3',
    duration: Math.round(track.durationMs / 1000),
    bitRate: 0,
    path: '',
    albumId: `al-${track.albumId}`,
    artistId: track.artistId ? `ar-${track.artistId}` : '',
    type: 'music',
    discNumber: track.discNo ?? 1,
  };
}

function album(item: AlbumSummary) {
  return {
    id: `al-${item.id}`,
    name: item.title,
    artist: item.artistName,
    artistId: item.artistId ? `ar-${item.artistId}` : '',
    coverArt: `al-${item.id}`,
    songCount: item.trackCount,
    duration: Math.round(item.durationMs / 1000),
    created: item.addedAt,
    year: item.year ?? 0,
    genre: item.genre ?? '',
    playCount: 0,
    userRating: 0,
  };
}

function artist(item: ArtistSummary) {
  return {
    id: `ar-${item.id}`,
    name: item.name,
    albumCount: item.albumCount,
    coverArt: item.coverAlbumId ? `al-${item.coverAlbumId}` : undefined,
  };
}

function playlist(item: ReturnType<typeof listPlaylists>[number]) {
  return {
    id: `pl-${item.id}`,
    name: item.name,
    comment: item.description,
    owner: item.ownerName ?? '',
    public: item.visibility === 'public',
    songCount: item.trackCount,
    duration: Math.round(item.durationMs / 1000),
    created: item.updatedAt,
    changed: item.updatedAt,
    coverArt: item.coverAlbumId ? `al-${item.coverAlbumId}` : undefined,
  };
}

function groupedArtists(items: ArtistSummary[]) {
  const groups = new Map<string, ReturnType<typeof artist>[]>();
  for (const item of items) {
    const letter = item.name.trim().charAt(0).toUpperCase() || '#';
    const key = /[A-Z]/.test(letter) ? letter : '#';
    const list = groups.get(key) ?? [];
    list.push(artist(item));
    groups.set(key, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, artists]) => ({ name, artist: artists }));
}

async function authenticate(db: Db, params: Params): Promise<SubsonicUserRow | null> {
  const username = text(params, 'u');
  if (!username) return null;
  const row = db
    .prepare(
      'SELECT id, username, password_hash, subsonic_api_key FROM users WHERE username = ?',
    )
    .get(username) as SubsonicUserRow | undefined;
  if (!row) return null;

  const apiKey = text(params, 'apiKey');
  if (apiKey && row.subsonic_api_key && apiKey === row.subsonic_api_key) return row;

  const plain = text(params, 'p');
  if (plain) {
    if (row.subsonic_api_key && plain === row.subsonic_api_key) return row;
    if (await verifyPassword(plain, row.password_hash)) return row;
  }

  const token = text(params, 't');
  const salt = text(params, 's');
  if (token && salt && row.subsonic_api_key) {
    const expected = createHash('md5')
      .update(`${row.subsonic_api_key}${salt}`)
      .digest('hex');
    if (token.toLowerCase() === expected) return row;
  }

  return null;
}

function trackIdsFromParams(params: Params): number[] {
  return [...textList(params, 'songId'), ...textList(params, 'id')]
    .map((value) => numericId(value, 'tr'))
    .filter((value): value is number => value !== null);
}

function scrobble(db: Db, userId: number, trackId: number, submission: boolean): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO play_history (user_id, track_id, played_at, played_ms, completed)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(userId, trackId, now, submission ? 30_000 : 0, submission ? 1 : 0);
  if (submission) {
    db.prepare(
      `INSERT INTO track_stats (user_id, track_id, play_count, last_played_at, last_position_ms)
       VALUES (?, ?, 1, ?, 0)
       ON CONFLICT(user_id, track_id) DO UPDATE SET
         play_count = track_stats.play_count + 1,
         last_played_at = excluded.last_played_at`,
    ).run(userId, trackId, now);
  }
}

export function createSubsonicRouter(
  db: Db,
  config: AppConfig,
  scanner: LibraryScanner,
): Router {
  const router = Router();

  router.all(
    '/rest/:method',
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as Params;
      const params: Params = { ...req.query, ...body };
      const method = String(req.params.method).replace(/\.view$/, '');
      const user = await authenticate(db, params);
      if (!user) {
        fail(res, 40, 'Wrong username or password');
        return;
      }
      const userId = user.id;

      switch (method) {
        case 'ping':
          ok(res);
          return;
        case 'getLicense':
          ok(res, {
            license: {
              valid: true,
              email: '',
              licenseExpires: '',
              trialExpires: '',
            },
          });
          return;
        case 'getMusicFolders':
          ok(res, {
            musicFolders: {
              musicFolder: [{ id: 1, name: 'Nada' }],
            },
          });
          return;
        case 'getIndexes':
        case 'getArtists': {
          const artists = listArtists(db, userId, {
            limit: 5000,
            offset: 0,
          }).items;
          const groups = groupedArtists(artists);
          const payload = {
            ignoredArticles: IGNORED_ARTICLES,
            index: groups,
          };
          if (method === 'getArtists') {
            ok(res, { artists: payload });
          } else {
            ok(res, { indexes: { ...payload, lastModified: Date.now(), shortcut: [] } });
          }
          return;
        }
        case 'getMusicDirectory': {
          const id = text(params, 'id');
          if (!id) {
            fail(res, 10, 'Missing id');
            return;
          }
          if (id.startsWith('ar-')) {
            const artistId = numericId(id, 'ar');
            const detail = artistId ? getArtist(db, userId, artistId) : null;
            if (!detail) {
              fail(res, 70, 'Artist not found');
              return;
            }
            ok(res, {
              directory: {
                id,
                name: detail.name,
                child: detail.albums.map(album),
              },
            });
            return;
          }
          if (id.startsWith('al-')) {
            const albumId = numericId(id, 'al');
            const detail = albumId ? getAlbum(db, userId, albumId) : null;
            if (!detail) {
              fail(res, 70, 'Album not found');
              return;
            }
            const tracks = getAlbumTracks(db, userId, detail.id);
            ok(res, {
              directory: {
                id,
                name: detail.title,
                parent: detail.artistId ? `ar-${detail.artistId}` : undefined,
                child: tracks.map(song),
              },
            });
            return;
          }
          fail(res, 70, 'Directory not found');
          return;
        }
        case 'getArtist': {
          const artistId = numericId(text(params, 'id'), 'ar');
          const detail = artistId ? getArtist(db, userId, artistId) : null;
          if (!detail) {
            fail(res, 70, 'Artist not found');
            return;
          }
          ok(res, {
            artist: {
              ...artist(detail),
              album: detail.albums.map(album),
            },
          });
          return;
        }
        case 'getAlbum': {
          const albumId = numericId(text(params, 'id'), 'al');
          const detail = albumId ? getAlbum(db, userId, albumId) : null;
          if (!detail) {
            fail(res, 70, 'Album not found');
            return;
          }
          const tracks = getAlbumTracks(db, userId, detail.id);
          ok(res, {
            album: {
              ...album(detail),
              song: tracks.map(song),
            },
          });
          return;
        }
        case 'getSong': {
          const trackId = numericId(text(params, 'id'), 'tr');
          const track = trackId ? getTrack(db, userId, trackId) : null;
          if (!track) {
            fail(res, 70, 'Song not found');
            return;
          }
          ok(res, { song: song(track) });
          return;
        }
        case 'getAlbumList2': {
          const type = text(params, 'type') ?? 'newest';
          const size = Math.min(500, Math.max(1, Number(text(params, 'size') ?? 10)));
          const offset = Math.max(0, Number(text(params, 'offset') ?? 0));
          const sort =
            type === 'alphabeticalByName'
              ? 'title'
              : type === 'alphabeticalByArtist'
                ? 'artist'
                : type === 'byYear'
                  ? 'year'
                  : 'recent';
          let items = listAlbums(db, userId, {
            sort,
            limit: type === 'random' ? 100 : size,
            offset: type === 'random' ? 0 : offset,
          }).items;
          if (type === 'random') items = items.sort(() => Math.random() - 0.5).slice(0, size);
          ok(res, { albumList2: { album: items.map(album) } });
          return;
        }
        case 'search3': {
          const query = text(params, 'query') ?? '';
          const results = search(db, userId, query);
          ok(res, {
            searchResult3: {
              artist: results.artists.map(artist),
              album: results.albums.map(album),
              song: results.tracks.map(song),
            },
          });
          return;
        }
        case 'getPlaylists': {
          ok(res, {
            playlists: {
              playlist: listPlaylists(db, userId).map(playlist),
            },
          });
          return;
        }
        case 'getPlaylist': {
          const playlistId = numericId(text(params, 'id'), 'pl');
          const detail = playlistId ? getPlaylist(db, userId, playlistId) : null;
          if (!detail) {
            fail(res, 70, 'Playlist not found');
            return;
          }
          ok(res, {
            playlist: {
              ...playlist(detail),
              entry: detail.tracks.map(song),
            },
          });
          return;
        }
        case 'createPlaylist': {
          const name = text(params, 'name');
          if (!name) {
            fail(res, 10, 'Missing playlist name');
            return;
          }
          const result = db
            .prepare(
              `INSERT INTO playlists (owner_id, name, description, is_shared, created_at, updated_at)
               VALUES (?, ?, '', 0, ?, ?)`,
            )
            .run(userId, name.slice(0, 120), new Date().toISOString(), new Date().toISOString());
          const playlistId = Number(result.lastInsertRowid);
          const trackIds = trackIdsFromParams(params);
          const insert = db.prepare(
            'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
          );
          trackIds.forEach((trackId, index) => {
            try {
              insert.run(playlistId, trackId, index, new Date().toISOString());
            } catch {
              // ignore unknown tracks
            }
          });
          const detail = getPlaylist(db, userId, playlistId);
          ok(res, { playlist: detail ? { ...playlist(detail), entry: detail.tracks.map(song) } : undefined });
          return;
        }
        case 'updatePlaylist': {
          const playlistId = numericId(text(params, 'playlistId'), 'pl');
          if (!playlistId) {
            fail(res, 10, 'Missing playlist id');
            return;
          }
          const access = db
            .prepare('SELECT owner_id FROM playlists WHERE id = ?')
            .get(playlistId) as { owner_id: number | null } | undefined;
          if (!access) {
            fail(res, 70, 'Playlist not found');
            return;
          }
          if (access.owner_id !== userId) {
            fail(res, 50, 'Not authorized');
            return;
          }
          const name = text(params, 'name');
          const comment = text(params, 'comment');
          const isPublic = text(params, 'public');
          const sets: string[] = [];
          const values: unknown[] = [];
          if (name !== undefined) {
            sets.push('name = ?');
            values.push(name.slice(0, 120));
          }
          if (comment !== undefined) {
            sets.push('description = ?');
            values.push(comment.slice(0, 1000));
          }
          if (isPublic !== undefined) {
            sets.push('is_shared = ?');
            values.push(isPublic === 'true' ? 1 : 0);
          }
          if (sets.length > 0) {
            sets.push('updated_at = ?');
            values.push(new Date().toISOString(), playlistId);
            db.prepare(`UPDATE playlists SET ${sets.join(', ')} WHERE id = ?`).run(...values);
          }
          const addIds = textList(params, 'songIdToAdd')
            .map((value) => numericId(value, 'tr'))
            .filter((value): value is number => value !== null);
          if (addIds.length > 0) {
            const maxRow = db
              .prepare(
                'SELECT COALESCE(MAX(position), -1) AS max FROM playlist_items WHERE playlist_id = ?',
              )
              .get(playlistId) as { max: number };
            let position = maxRow.max + 1;
            const insert = db.prepare(
              'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
            );
            for (const trackId of addIds) {
              try {
                insert.run(playlistId, trackId, position, new Date().toISOString());
                position += 1;
              } catch {
                // ignore unknown track
              }
            }
          }
          const removeIndexes = textList(params, 'songIndexToRemove')
            .map((value) => Number(value))
            .filter((value) => Number.isInteger(value) && value >= 0);
          if (removeIndexes.length > 0) {
            const rows = db
              .prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position, id')
              .all(playlistId) as { id: number }[];
            const deleteItem = db.prepare('DELETE FROM playlist_items WHERE id = ?');
            for (const index of removeIndexes) {
              const row = rows[index];
              if (row) deleteItem.run(row.id);
            }
            const remaining = db
              .prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position, id')
              .all(playlistId) as { id: number }[];
            const update = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?');
            remaining.forEach((row, index) => update.run(index, row.id));
          }
          db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(
            new Date().toISOString(),
            playlistId,
          );
          ok(res);
          return;
        }
        case 'deletePlaylist': {
          const playlistId = numericId(text(params, 'id'), 'pl');
          const row = playlistId
            ? (db
                .prepare('SELECT owner_id FROM playlists WHERE id = ?')
                .get(playlistId) as { owner_id: number | null } | undefined)
            : undefined;
          if (!row) {
            fail(res, 70, 'Playlist not found');
            return;
          }
          if (row.owner_id !== userId) {
            fail(res, 50, 'Not authorized');
            return;
          }
          db.prepare('DELETE FROM playlists WHERE id = ?').run(playlistId);
          ok(res);
          return;
        }
        case 'star':
        case 'unstar': {
          const ids = trackIdsFromParams(params);
          const star = method === 'star';
          for (const trackId of ids) {
            const exists = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackId);
            if (!exists) continue;
            if (star) {
              db.prepare(
                `INSERT INTO favorites (user_id, item_type, item_id, created_at)
                 VALUES (?, 'track', ?, ?) ON CONFLICT DO NOTHING`,
              ).run(userId, trackId, new Date().toISOString());
            } else {
              db.prepare(
                `DELETE FROM favorites WHERE user_id = ? AND item_type = 'track' AND item_id = ?`,
              ).run(userId, trackId);
            }
          }
          ok(res);
          return;
        }
        case 'getStarred2': {
          const ids = (
            db
              .prepare(
                `SELECT item_id FROM favorites WHERE user_id = ? AND item_type = 'track'`,
              )
              .all(userId) as { item_id: number }[]
          ).map((row) => row.item_id);
          ok(res, {
            starred2: {
              song: getTracksByIds(db, userId, ids).map(song),
              album: [],
              artist: [],
            },
          });
          return;
        }
        case 'scrobble': {
          const trackId = numericId(text(params, 'id'), 'tr');
          if (!trackId) {
            fail(res, 10, 'Missing song id');
            return;
          }
          const submission = text(params, 'submission') !== 'false';
          scrobble(db, userId, trackId, submission);
          ok(res);
          return;
        }
        case 'getScanStatus':
          ok(res, { scanStatus: scanner.statusSnapshot() });
          return;
        case 'startScan':
          scanner.start();
          ok(res, { scanStatus: scanner.statusSnapshot() });
          return;
        case 'getCoverArt': {
          const id = text(params, 'id') ?? '';
          let albumId: number | null = null;
          if (id.startsWith('pl-')) {
            const playlistId = numericId(id, 'pl');
            const row = playlistId
              ? (db
                  .prepare(
                    `SELECT al.id FROM playlist_items pi
                     JOIN tracks t ON t.id = pi.track_id
                     JOIN albums al ON al.id = t.album_id
                     WHERE pi.playlist_id = ? ORDER BY pi.position LIMIT 1`,
                  )
                  .get(playlistId) as { id: number } | undefined)
              : undefined;
            albumId = row?.id ?? null;
          } else if (id.startsWith('ar-')) {
            const artistId = numericId(id, 'ar');
            const row = artistId
              ? (db
                  .prepare(
                    `SELECT id FROM albums WHERE album_artist_id = ?
                     ORDER BY year DESC, added_at DESC LIMIT 1`,
                  )
                  .get(artistId) as { id: number } | undefined)
              : undefined;
            albumId = row?.id ?? null;
          } else {
            albumId = numericId(id, 'al');
          }
          if (!albumId) {
            fail(res, 70, 'Cover not found');
            return;
          }
          const row = db
            .prepare('SELECT cover_hash FROM albums WHERE id = ?')
            .get(albumId) as { cover_hash: string | null } | undefined;
          if (!row?.cover_hash) {
            fail(res, 70, 'Cover not found');
            return;
          }
          const filePath = await ensureCoverSize(config.coversDir, albumId, row.cover_hash, 640);
          if (!filePath) {
            fail(res, 70, 'Cover not found');
            return;
          }
          res.type('image/webp');
          res.sendFile(filePath);
          return;
        }
        case 'stream':
        case 'download': {
          const trackId = numericId(text(params, 'id'), 'tr');
          const row = trackId
            ? (db
                .prepare('SELECT file_path FROM tracks WHERE id = ?')
                .get(trackId) as { file_path: string } | undefined)
            : undefined;
          if (!row) {
            fail(res, 70, 'Song not found');
            return;
          }
          const absolute = path.resolve(config.musicDir, row.file_path);
          const root = path.resolve(config.musicDir);
          if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
            fail(res, 70, 'Song not found');
            return;
          }
          res.setHeader('Cache-Control', 'private, no-store');
          res.sendFile(absolute, {
            acceptRanges: true,
            cacheControl: false,
            lastModified: true,
            etag: true,
            dotfiles: 'deny',
          });
          return;
        }
        default:
          fail(res, 0, `Method not implemented: ${method}`);
      }
    }),
  );

  return router;
}
