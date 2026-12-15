import type { Db } from '../db';
import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  HomeData,
  PlaylistDetail,
  PlaylistSummary,
  PlaylistTrack,
  RadioResponse,
  SearchResults,
  Track,
} from '../../shared/types';
import { naturalCompare, normalizeForMatch } from '../lib/text';
import type { AppConfig } from '../config';
import { fetchAudioMuseNeighbors, type AudioMuseNeighbor } from './audioMuse';
import { buildRadioQueue, splitGenres, type RadioCandidate } from './radio';

type Row = Record<string, unknown>;

function bool(value: unknown): boolean {
  return Boolean(value);
}

function num(value: unknown): number {
  return Number(value ?? 0);
}

function str(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function nullableNum(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function nullableStr(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : String(value);
}

export function mapAlbum(row: Row): AlbumSummary {
  return {
    id: num(row.id),
    title: str(row.title),
    artistId: nullableNum(row.artistId),
    artistName: str(row.artistName),
    year: nullableNum(row.year),
    genre: nullableStr(row.genre),
    color: nullableStr(row.color),
    coverVersion: num(row.coverVersion),
    trackCount: num(row.trackCount),
    durationMs: num(row.durationMs),
    addedAt: str(row.addedAt),
    isFavorite: bool(row.isFavorite),
  };
}

export function mapTrack(row: Row): Track {
  return {
    id: num(row.id),
    title: str(row.title),
    artistId: nullableNum(row.artistId),
    artistName: str(row.artistName),
    albumId: num(row.albumId),
    albumTitle: str(row.albumTitle),
    albumArtist: str(row.albumArtist),
    trackNo: nullableNum(row.trackNo),
    discNo: nullableNum(row.discNo),
    durationMs: num(row.durationMs),
    fileSize: num(row.fileSize),
    coverVersion: num(row.coverVersion),
    color: nullableStr(row.color),
    isFavorite: bool(row.isFavorite),
    hasLyrics: bool(row.hasLyrics),
    rating: num(row.rating),
    playCount: num(row.playCount),
    lastPlayedAt: nullableStr(row.lastPlayedAt),
  };
}

const ALBUM_FIELDS = `
  al.id, al.title, al.album_artist_id AS artistId, al.album_artist_name AS artistName,
  al.year, al.genre, al.color, al.cover_version AS coverVersion,
  al.track_count AS trackCount, al.duration_ms AS durationMs, al.added_at AS addedAt,
  EXISTS (
    SELECT 1 FROM favorites f
    WHERE f.user_id = ? AND f.item_type = 'album' AND f.item_id = al.id
  ) AS isFavorite
`;

const TRACK_FIELDS = `
  t.id, t.title, al.album_artist_id AS artistId, t.artist_name AS artistName,
  t.album_id AS albumId, al.title AS albumTitle, al.album_artist_name AS albumArtist,
  t.track_no AS trackNo, t.disc_no AS discNo, t.duration_ms AS durationMs,
  t.file_size AS fileSize,
  al.cover_version AS coverVersion, al.color,
  EXISTS (
    SELECT 1 FROM favorites f
    WHERE f.user_id = ? AND f.item_type = 'track' AND f.item_id = t.id
  ) AS isFavorite,
  (t.lyrics_path IS NOT NULL) AS hasLyrics,
  COALESCE(tr.rating, 0) AS rating,
  COALESCE(ts.play_count, 0) AS playCount,
  ts.last_played_at AS lastPlayedAt
`;

const TRACK_JOINS = `
  FROM tracks t
  JOIN albums al ON al.id = t.album_id
  LEFT JOIN track_stats ts ON ts.track_id = t.id AND ts.user_id = ?
  LEFT JOIN track_ratings tr ON tr.track_id = t.id AND tr.user_id = ?
`;

export interface ListOptions {
  q?: string;
  genre?: string;
  artistId?: number;
  sort?: string;
  limit: number;
  offset: number;
}

export interface TrackListOptions extends ListOptions {
  albumId?: number;
  year?: number;
  favorite?: boolean;
  hasLyrics?: boolean;
  ids?: number[];
}

export function listAlbums(db: Db, userId: number, options: ListOptions): { items: AlbumSummary[]; total: number } {
  const where: string[] = [];
  const filters: unknown[] = [];
  if (options.q) {
    where.push('(al.title LIKE ? OR al.album_artist_name LIKE ?)');
    const q = `%${options.q}%`;
    filters.push(q, q);
  }
  if (options.genre) {
    where.push('al.genre LIKE ?');
    filters.push(`%${options.genre}%`);
  }
  if (options.artistId) {
    where.push('al.album_artist_id = ?');
    filters.push(options.artistId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortSql =
    options.sort === 'title'
      ? 'al.title COLLATE NOCASE ASC'
      : options.sort === 'artist'
        ? 'al.album_artist_name COLLATE NOCASE ASC, al.year DESC'
        : options.sort === 'year'
          ? 'al.year DESC NULLS LAST, al.title COLLATE NOCASE ASC'
          : 'al.added_at DESC';

  const items = db
    .prepare(
      `SELECT ${ALBUM_FIELDS} FROM albums al ${whereSql}
       ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
    )
    .all(userId, ...filters, options.limit, options.offset) as Row[];
  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM albums al ${whereSql}`)
    .get(...filters) as { count: number };

  return { items: items.map(mapAlbum), total: total.count };
}

export function getAlbum(db: Db, userId: number, albumId: number): AlbumSummary | null {
  const row = db
    .prepare(`SELECT ${ALBUM_FIELDS} FROM albums al WHERE al.id = ?`)
    .get(userId, albumId) as Row | undefined;
  return row ? mapAlbum(row) : null;
}

export function getAlbumTracks(db: Db, userId: number, albumId: number): Track[] {
  const rows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS}
       WHERE t.album_id = ?
       ORDER BY COALESCE(t.disc_no, 1), CASE WHEN t.track_no IS NULL THEN 1 ELSE 0 END,
                t.track_no, t.sort_title COLLATE NOCASE`,
    )
    .all(userId, userId, userId, albumId) as Row[];
  return rows.map(mapTrack);
}

export function getAlbumDetail(db: Db, userId: number, albumId: number): AlbumDetail | null {
  const album = getAlbum(db, userId, albumId);
  if (!album) return null;
  const tracks = getAlbumTracks(db, userId, albumId);
  const moreByArtist = album.artistId
    ? listAlbums(db, userId, { artistId: album.artistId, limit: 8, offset: 0 }).items.filter(
        (item) => item.id !== albumId,
      )
    : [];
  return { album, tracks, moreByArtist };
}

export function listTracks(
  db: Db,
  userId: number,
  options: TrackListOptions,
): { items: Track[]; total: number } {
  const where: string[] = [];
  const filters: unknown[] = [];
  if (options.albumId) {
    where.push('t.album_id = ?');
    filters.push(options.albumId);
  }
  if (options.artistId) {
    where.push(
      `(al.album_artist_id = ? OR EXISTS (
        SELECT 1 FROM track_artists ta WHERE ta.track_id = t.id AND ta.artist_id = ?
      ))`,
    );
    filters.push(options.artistId, options.artistId);
  }
  if (options.genre) {
    where.push('al.genre LIKE ?');
    filters.push(`%${options.genre}%`);
  }
  if (options.year) {
    where.push('al.year = ?');
    filters.push(options.year);
  }
  if (options.favorite) {
    where.push(
      `EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = ? AND f.item_type = 'track' AND f.item_id = t.id)`,
    );
    filters.push(userId);
  }
  if (options.hasLyrics) {
    where.push('t.lyrics_path IS NOT NULL');
  }
  if (options.q) {
    where.push('(t.title LIKE ? OR t.artist_name LIKE ? OR al.title LIKE ?)');
    const q = `%${options.q}%`;
    filters.push(q, q, q);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortSql =
    options.sort === 'title'
      ? 't.sort_title COLLATE NOCASE ASC'
      : options.sort === 'recent'
        ? 't.added_at DESC'
        : options.sort === 'played'
          ? 'COALESCE(ts.play_count, 0) DESC, t.sort_title COLLATE NOCASE ASC'
          : options.sort === 'album'
            ? 'al.title COLLATE NOCASE ASC, COALESCE(t.disc_no, 1), t.track_no'
            : 't.sort_title COLLATE NOCASE ASC';

  const rows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS} ${whereSql}
       ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
    )
    .all(userId, userId, userId, ...filters, options.limit, options.offset) as Row[];
  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM tracks t JOIN albums al ON al.id = t.album_id ${whereSql}`)
    .get(...filters) as { count: number };
  return { items: rows.map(mapTrack), total: total.count };
}

export function getTrack(db: Db, userId: number, trackId: number): Track | null {
  const row = db
    .prepare(`SELECT ${TRACK_FIELDS} ${TRACK_JOINS} WHERE t.id = ?`)
    .get(userId, userId, userId, trackId) as Row | undefined;
  return row ? mapTrack(row) : null;
}

export function getTracksByIds(db: Db, userId: number, ids: number[]): Track[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS} WHERE t.id IN (${placeholders})`,
    )
    .all(userId, userId, userId, ...ids) as Row[];
  const byId = new Map(rows.map((row) => [num(row.id), mapTrack(row)]));
  return ids.map((id) => byId.get(id)).filter((track): track is Track => Boolean(track));
}

/**
 * Build a radio queue for a single track. AudioMuse provides sonic neighbours;
 * metadata scoring fills gaps and acts as a fallback when AudioMuse is down.
 */
export async function getRadio(
  db: Db,
  userId: number,
  trackId: number,
  limit = 30,
  config?: AppConfig,
): Promise<RadioResponse | null> {
  const seed = getTrack(db, userId, trackId);
  if (!seed) return null;

  const rows = db
    .prepare(
      `SELECT t.id, t.title, t.artist_name AS artistName, t.album_id AS albumId,
         al.title AS albumTitle, al.album_artist_name AS albumArtist,
         al.genre, al.year,
         COALESCE(ts.play_count, 0) AS playCount,
         EXISTS (
           SELECT 1 FROM favorites f
           WHERE f.user_id = ? AND f.item_type = 'track' AND f.item_id = t.id
         ) AS isFavorite
       FROM tracks t
       JOIN albums al ON al.id = t.album_id
       LEFT JOIN track_stats ts ON ts.track_id = t.id AND ts.user_id = ?`,
    )
    .all(userId, userId) as {
    id: number;
    title: string;
    artistName: string;
    albumId: number;
    albumTitle: string;
    albumArtist: string;
    genre: string | null;
    year: number | null;
    playCount: number;
    isFavorite: number;
  }[];

  const candidates: RadioCandidate[] = rows.map((row) => ({
    id: num(row.id),
    title: str(row.title),
    artistName: str(row.artistName),
    albumId: num(row.albumId),
    albumTitle: str(row.albumTitle),
    albumArtist: str(row.albumArtist),
    genre: nullableStr(row.genre),
    year: nullableNum(row.year),
    playCount: num(row.playCount),
    isFavorite: bool(row.isFavorite),
  }));
  const seedCandidate = candidates.find((candidate) => candidate.id === trackId);
  if (!seedCandidate) return null;

  let neighbors: AudioMuseNeighbor[] = [];
  if (config) {
    try {
      neighbors = await fetchAudioMuseNeighbors(config, seed);
    } catch {
      neighbors = [];
    }
  }

  const selection = buildRadioQueue({
    seed: seedCandidate,
    candidates,
    neighbors,
    currentQueueIds: [],
    limit,
  });

  return {
    seed,
    genre:
      (seedCandidate.genre ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)[0] ?? null,
    source: selection.source,
    items: getTracksByIds(
      db,
      userId,
      selection.items.map((candidate) => candidate.id),
    ),
  };
}

export function listArtists(
  db: Db,
  userId: number,
  options: { q?: string; sort?: string; limit: number; offset: number },
): { items: ArtistSummary[]; total: number } {
  const where: string[] = [];
  const filters: unknown[] = [];
  if (options.q) {
    where.push('ar.name LIKE ?');
    filters.push(`%${options.q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortSql = options.sort === 'recent' ? 'ar.updated_at DESC' : 'ar.sort_name COLLATE NOCASE ASC';
  const rows = db
    .prepare(
      `SELECT ar.id, ar.name,
         (SELECT COUNT(*) FROM albums al WHERE al.album_artist_id = ar.id) AS albumCount,
         (SELECT COUNT(*) FROM tracks t JOIN albums al ON al.id = t.album_id
            WHERE al.album_artist_id = ar.id) AS trackCount,
         (SELECT al.color FROM albums al WHERE al.album_artist_id = ar.id AND al.color IS NOT NULL
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS color,
         (SELECT al.cover_version FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS coverVersion,
         (SELECT al.id FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS coverAlbumId,
         EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = ? AND f.item_type = 'artist'
            AND f.item_id = ar.id) AS isFavorite
       FROM artists ar ${whereSql}
       ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
    )
    .all(userId, ...filters, options.limit, options.offset) as Row[];
  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM artists ar ${whereSql}`)
    .get(...filters) as { count: number };
  return {
    items: rows.map((row) => ({
      id: num(row.id),
      name: str(row.name),
      albumCount: num(row.albumCount),
      trackCount: num(row.trackCount),
      color: nullableStr(row.color),
      coverVersion: num(row.coverVersion),
      coverAlbumId: nullableNum(row.coverAlbumId),
      isFavorite: bool(row.isFavorite),
    })),
    total: total.count,
  };
}

export function getArtist(db: Db, userId: number, artistId: number): ArtistDetail | null {
  const row = db
    .prepare(
      `SELECT ar.id, ar.name,
         (SELECT COUNT(*) FROM albums al WHERE al.album_artist_id = ar.id) AS albumCount,
         (SELECT COUNT(*) FROM tracks t JOIN albums al ON al.id = t.album_id
            WHERE al.album_artist_id = ar.id) AS trackCount,
         (SELECT al.color FROM albums al WHERE al.album_artist_id = ar.id AND al.color IS NOT NULL
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS color,
         (SELECT al.cover_version FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS coverVersion,
         (SELECT al.id FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC, al.added_at DESC LIMIT 1) AS coverAlbumId,
         EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = ? AND f.item_type = 'artist'
            AND f.item_id = ar.id) AS isFavorite
       FROM artists ar WHERE ar.id = ?`,
    )
    .get(userId, artistId) as Row | undefined;
  if (!row) return null;

  const artist: ArtistSummary = {
    id: num(row.id),
    name: str(row.name),
    albumCount: num(row.albumCount),
    trackCount: num(row.trackCount),
    color: nullableStr(row.color),
    coverVersion: num(row.coverVersion),
    coverAlbumId: nullableNum(row.coverAlbumId),
    isFavorite: bool(row.isFavorite),
  };

  const topRows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS}
       WHERE al.album_artist_id = ? OR EXISTS (
         SELECT 1 FROM track_artists ta WHERE ta.track_id = t.id AND ta.artist_id = ?
       )
       ORDER BY COALESCE(ts.play_count, 0) DESC, t.sort_title COLLATE NOCASE
       LIMIT 10`,
    )
    .all(userId, userId, userId, artistId, artistId) as Row[];
  const albums = listAlbums(db, userId, { artistId, limit: 100, offset: 0 }).items;
  const appearsOnRows = db
    .prepare(
      `SELECT ${ALBUM_FIELDS} FROM albums al
       WHERE al.album_artist_id != ?
         AND EXISTS (
           SELECT 1 FROM tracks t
           JOIN track_artists ta ON ta.track_id = t.id
           WHERE t.album_id = al.id AND ta.artist_id = ?
         )
       ORDER BY al.year DESC, al.title COLLATE NOCASE LIMIT 20`,
    )
    .all(userId, artistId, artistId) as Row[];

  return {
    ...artist,
    topTracks: topRows.map(mapTrack),
    albums,
    appearsOn: appearsOnRows.map(mapAlbum),
  };
}

export function listPlaylists(
  db: Db,
  userId: number,
  options: {
    limit?: number;
    offset?: number;
    includeAll?: boolean;
    publicOnly?: boolean;
    ownerId?: number;
  } = {},
): PlaylistSummary[] {
  const limit = options.limit ?? 100;
  const offset = options.offset ?? 0;
  let where: string;
  let whereParams: unknown[];
  if (options.ownerId !== undefined) {
    where = options.publicOnly
      ? 'p.owner_id = ? AND p.is_shared = 1'
      : 'p.owner_id = ?';
    whereParams = [options.ownerId];
  } else if (options.publicOnly) {
    where = 'p.is_shared = 1';
    whereParams = [];
  } else {
    where =
      '(p.is_shared = 1 OR p.owner_id = ? OR EXISTS (SELECT 1 FROM playlist_members pm2 WHERE pm2.playlist_id = p.id AND pm2.user_id = ?))';
    whereParams = [userId, userId];
  }
  const params = [userId, ...whereParams, limit, offset];
  const rows = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.owner_id AS ownerId, u.username AS ownerName,
         p.is_shared AS isShared, p.is_auto AS isAuto, p.auto_add AS autoAdd, p.folder_id AS folderId,
         (SELECT pm.role FROM playlist_members pm WHERE pm.playlist_id = p.id AND pm.user_id = ?) AS memberRole,
         (SELECT COUNT(*) FROM playlist_members pmc WHERE pmc.playlist_id = p.id) AS memberCount,
         COUNT(pi.id) AS trackCount,
         COALESCE(SUM(t.duration_ms), 0) AS durationMs,
         p.updated_at AS updatedAt,
         (SELECT al.id FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS coverAlbumId,
         (SELECT al.cover_version FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS coverVersion,
         (SELECT al.color FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS color
       FROM playlists p
       LEFT JOIN users u ON u.id = p.owner_id
       LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
       LEFT JOIN tracks t ON t.id = pi.track_id
       WHERE ${where}
       GROUP BY p.id
       ORDER BY p.updated_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params) as Row[];
  return rows.map((row) => {
    const ownerId = nullableNum(row.ownerId);
    const memberRole = nullableStr(row.memberRole);
    return {
      id: num(row.id),
      name: str(row.name),
      description: str(row.description),
      ownerId,
      ownerName: nullableStr(row.ownerName),
      isShared: bool(row.isShared),
      visibility: bool(row.isShared) ? 'public' : 'private',
      role:
        ownerId === userId
          ? 'owner'
          : memberRole === 'editor' || memberRole === 'viewer'
            ? memberRole
            : null,
      memberCount: num(row.memberCount),
      folderId: nullableNum(row.folderId),
      isAuto: bool(row.isAuto),
      autoAdd: bool(row.autoAdd),
      trackCount: num(row.trackCount),
      durationMs: num(row.durationMs),
      updatedAt: str(row.updatedAt),
      coverAlbumId: nullableNum(row.coverAlbumId),
      coverVersion: num(row.coverVersion),
      color: nullableStr(row.color),
    };
  });
}

export function getPlaylist(db: Db, userId: number, playlistId: number): PlaylistDetail | null {
  const row = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.owner_id AS ownerId, u.username AS ownerName,
         p.is_shared AS isShared, p.is_auto AS isAuto, p.auto_add AS autoAdd, p.folder_id AS folderId,
         (SELECT pm.role FROM playlist_members pm WHERE pm.playlist_id = p.id AND pm.user_id = ?) AS memberRole,
         (SELECT COUNT(*) FROM playlist_members pmc WHERE pmc.playlist_id = p.id) AS memberCount,
         COUNT(pi.id) AS trackCount,
         COALESCE(SUM(t.duration_ms), 0) AS durationMs,
         p.updated_at AS updatedAt,
         (SELECT al.id FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS coverAlbumId,
         (SELECT al.cover_version FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS coverVersion,
         (SELECT al.color FROM playlist_items pi2
            JOIN tracks t2 ON t2.id = pi2.track_id
            JOIN albums al ON al.id = t2.album_id
            WHERE pi2.playlist_id = p.id ORDER BY pi2.position LIMIT 1) AS color
       FROM playlists p
       LEFT JOIN users u ON u.id = p.owner_id
       LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
       LEFT JOIN tracks t ON t.id = pi.track_id
       WHERE p.id = ? AND (
         p.is_shared = 1 OR p.owner_id = ? OR EXISTS (
           SELECT 1 FROM playlist_members pm2 WHERE pm2.playlist_id = p.id AND pm2.user_id = ?
         )
       )
       GROUP BY p.id`,
    )
    .get(userId, playlistId, userId, userId) as Row | undefined;
  if (!row) return null;

  const tracks = db
    .prepare(
      `SELECT ${TRACK_FIELDS}, pi.id AS itemId, pi.position AS position
       ${TRACK_JOINS}
       JOIN playlist_items pi ON pi.track_id = t.id AND pi.playlist_id = ?
       WHERE pi.playlist_id = ?
       ORDER BY pi.position ASC`,
    )
    .all(userId, userId, userId, playlistId, playlistId) as Row[];

  const summary: PlaylistSummary = {
    id: num(row.id),
    name: str(row.name),
    description: str(row.description),
    ownerId: nullableNum(row.ownerId),
    ownerName: nullableStr(row.ownerName),
    isShared: bool(row.isShared),
    visibility: bool(row.isShared) ? 'public' : 'private',
    role:
      nullableNum(row.ownerId) === userId
        ? 'owner'
        : nullableStr(row.memberRole) === 'editor' || nullableStr(row.memberRole) === 'viewer'
          ? (nullableStr(row.memberRole) as 'editor' | 'viewer')
          : null,
    memberCount: num(row.memberCount),
    folderId: nullableNum(row.folderId),
    isAuto: bool(row.isAuto),
    autoAdd: bool(row.autoAdd),
    trackCount: num(row.trackCount),
    durationMs: num(row.durationMs),
    updatedAt: str(row.updatedAt),
    coverAlbumId: nullableNum(row.coverAlbumId),
    coverVersion: num(row.coverVersion),
    color: nullableStr(row.color),
  };
  return {
    ...summary,
    tracks: tracks.map((trackRow) => ({
      ...mapTrack(trackRow),
      itemId: num(trackRow.itemId),
      position: num(trackRow.position),
    })) as PlaylistTrack[],
  };
}

export function getHome(db: Db, userId: number): HomeData {
  const recentlyPlayedRows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS}
       WHERE ts.last_played_at IS NOT NULL
       ORDER BY ts.last_played_at DESC LIMIT 12`,
    )
    .all(userId, userId, userId) as Row[];
  const mostPlayedRows = db
    .prepare(
      `SELECT ${TRACK_FIELDS} ${TRACK_JOINS}
       WHERE ts.play_count > 0
       ORDER BY ts.play_count DESC, ts.last_played_at DESC LIMIT 10`,
    )
    .all(userId, userId, userId) as Row[];
  const recentlyAdded = listAlbums(db, userId, { sort: 'recent', limit: 12, offset: 0 }).items;
  const discoverRows = db
    .prepare(
      `SELECT ${ALBUM_FIELDS} FROM albums al
       WHERE al.id NOT IN (
         SELECT t.album_id FROM track_stats ts JOIN tracks t ON t.id = ts.track_id
         WHERE ts.user_id = ? AND ts.last_played_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')
       )
       ORDER BY RANDOM() LIMIT 12`,
    )
    .all(userId, userId) as Row[];
  const liked = db
    .prepare(
      `SELECT COUNT(*) AS count FROM favorites WHERE user_id = ? AND item_type = 'track'`,
    )
    .get(userId) as { count: number };

  return {
    recentlyPlayed: recentlyPlayedRows.map(mapTrack),
    recentlyAdded,
    mostPlayed: mostPlayedRows.map(mapTrack),
    playlists: listPlaylists(db, userId, { limit: 8 }).filter(
      (playlist) => playlist.role !== null && playlist.role !== undefined,
    ),
    discover: discoverRows.map(mapAlbum),
    likedCount: liked.count,
  };
}

function ftsQuery(query: string): string {
  const terms = query
    .trim()
    .split(/\s+/)
    .map((term) => term.replace(/["*:^(){}[\]]/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 6);
  if (terms.length === 0) return '';
  return terms.map((term) => `"${term}"*`).join(' AND ');
}

export function search(db: Db, userId: number, query: string): SearchResults {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { tracks: [], albums: [], artists: [], playlists: [] };
  }
  const match = ftsQuery(trimmed);
  const tracks = match
    ? (db
        .prepare(
          `SELECT ${TRACK_FIELDS} ${TRACK_JOINS}
           JOIN tracks_fts fts ON fts.rowid = t.id
           WHERE tracks_fts MATCH ?
           ORDER BY rank LIMIT 20`,
        )
        .all(userId, userId, userId, match) as Row[]).map(mapTrack)
    : [];

  const like = `%${trimmed}%`;
  const albums = (
    db
      .prepare(
        `SELECT ${ALBUM_FIELDS} FROM albums al
         WHERE al.title LIKE ? OR al.album_artist_name LIKE ?
         ORDER BY al.title COLLATE NOCASE LIMIT 12`,
      )
      .all(userId, like, like) as Row[]
  ).map(mapAlbum);
  const artistRows = db
    .prepare(
      `SELECT ar.id, ar.name,
         (SELECT COUNT(*) FROM albums al WHERE al.album_artist_id = ar.id) AS albumCount,
         (SELECT COUNT(*) FROM tracks t JOIN albums al ON al.id = t.album_id
            WHERE al.album_artist_id = ar.id) AS trackCount,
         (SELECT al.color FROM albums al WHERE al.album_artist_id = ar.id AND al.color IS NOT NULL
            ORDER BY al.year DESC LIMIT 1) AS color,
         (SELECT al.cover_version FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC LIMIT 1) AS coverVersion,
         (SELECT al.id FROM albums al WHERE al.album_artist_id = ar.id
            ORDER BY al.year DESC LIMIT 1) AS coverAlbumId,
         EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = ? AND f.item_type = 'artist'
            AND f.item_id = ar.id) AS isFavorite
       FROM artists ar WHERE ar.name LIKE ?
       ORDER BY ar.sort_name COLLATE NOCASE LIMIT 12`,
    )
    .all(userId, like) as Row[];
  const playlists = listPlaylists(db, userId, { limit: 100 }).filter((playlist) =>
    playlist.name.toLowerCase().includes(trimmed.toLowerCase()),
  ).slice(0, 12);

  return {
    tracks,
    albums,
    artists: artistRows.map((row) => ({
      id: num(row.id),
      name: str(row.name),
      albumCount: num(row.albumCount),
      trackCount: num(row.trackCount),
      color: nullableStr(row.color),
      coverVersion: num(row.coverVersion),
      coverAlbumId: nullableNum(row.coverAlbumId),
      isFavorite: bool(row.isFavorite),
    })),
    playlists,
  };
}

export function sortTracksForDisplay(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => {
    if (a.discNo !== b.discNo) return (a.discNo ?? 1) - (b.discNo ?? 1);
    if (a.trackNo !== null && b.trackNo !== null && a.trackNo !== b.trackNo) {
      return a.trackNo - b.trackNo;
    }
    if (a.trackNo === null && b.trackNo !== null) return 1;
    if (a.trackNo !== null && b.trackNo === null) return -1;
    return naturalCompare(a.title, b.title);
  });
}

export function normalizeQuery(query: string): string {
  return normalizeForMatch(query);
}
