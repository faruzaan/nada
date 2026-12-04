import type { DailyMix, Track } from '../../shared/types';
import type { Db } from '../db';
import { getTracksByIds } from './library';

interface ArtistRow {
  artistId: number;
  plays: number;
}

interface GenreRow {
  genre: string;
  plays: number;
}

function trackIdsByArtist(db: Db, artistId: number, limit: number): number[] {
  return (
    db
      .prepare(
        `SELECT t.id FROM tracks t
         JOIN albums al ON al.id = t.album_id
         WHERE al.album_artist_id = ?
         ORDER BY RANDOM() LIMIT ?`,
      )
      .all(artistId, limit) as { id: number }[]
  ).map((row) => row.id);
}

function trackIdsByGenre(db: Db, genre: string, limit: number): number[] {
  return (
    db
      .prepare(
        `SELECT t.id FROM tracks t
         JOIN albums al ON al.id = t.album_id
         WHERE al.genre LIKE ?
         ORDER BY RANDOM() LIMIT ?`,
      )
      .all(`%${genre}%`, limit) as { id: number }[]
  ).map((row) => row.id);
}

function favoriteTrackIds(db: Db, userId: number, limit: number): number[] {
  return (
    db
      .prepare(
        `SELECT item_id AS id FROM favorites
         WHERE user_id = ? AND item_type = 'track'
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(userId, limit) as { id: number }[]
  ).map((row) => row.id);
}

function discoveryTrackIds(db: Db, userId: number, limit: number): number[] {
  return (
    db
      .prepare(
        `SELECT t.id FROM tracks t
         WHERE t.id NOT IN (SELECT track_id FROM play_history WHERE user_id = ?)
         ORDER BY RANDOM() LIMIT ?`,
      )
      .all(userId, limit) as { id: number }[]
  ).map((row) => row.id);
}

function makeMix(
  db: Db,
  userId: number,
  id: string,
  title: string,
  subtitle: string,
  ids: number[],
  used: Set<number>,
): DailyMix | null {
  const unique: number[] = [];
  for (const trackId of ids) {
    if (used.has(trackId) || unique.includes(trackId)) continue;
    unique.push(trackId);
  }
  if (unique.length === 0) return null;
  const tracks = getTracksByIds(db, userId, unique.slice(0, 24));
  if (tracks.length === 0) return null;
  tracks.forEach((track) => used.add(track.id));
  const first = tracks[0]!;
  return {
    id,
    title,
    subtitle,
    color: first.color,
    coverAlbumId: first.albumId,
    coverVersion: first.coverVersion,
    tracks,
  };
}

export function getDailyMixes(db: Db, userId: number): DailyMix[] {
  const mixes: DailyMix[] = [];
  const used = new Set<number>();

  const artistRows = db
    .prepare(
      `SELECT al.album_artist_id AS artistId, COUNT(*) AS plays
       FROM play_history ph
       JOIN tracks t ON t.id = ph.track_id
       JOIN albums al ON al.id = t.album_id
       WHERE ph.user_id = ? AND al.album_artist_id IS NOT NULL
       GROUP BY al.album_artist_id
       ORDER BY plays DESC LIMIT 3`,
    )
    .all(userId) as ArtistRow[];

  const favoriteArtistRows = db
    .prepare(
      `SELECT al.album_artist_id AS artistId, COUNT(*) AS plays
       FROM favorites f
       JOIN tracks t ON t.id = f.item_id
       JOIN albums al ON al.id = t.album_id
       WHERE f.user_id = ? AND f.item_type = 'track' AND al.album_artist_id IS NOT NULL
       GROUP BY al.album_artist_id
       ORDER BY plays DESC LIMIT 3`,
    )
    .all(userId) as ArtistRow[];

  const seenArtists = new Set<number>();
  for (const row of [...artistRows, ...favoriteArtistRows]) {
    if (mixes.length >= 3) break;
    if (seenArtists.has(row.artistId)) continue;
    seenArtists.add(row.artistId);
    const artist = db
      .prepare('SELECT name FROM artists WHERE id = ?')
      .get(row.artistId) as { name: string } | undefined;
    if (!artist) continue;
    const mix = makeMix(
      db,
      userId,
      `artist-${row.artistId}`,
      `Daily Mix ${mixes.length + 1}`,
      artist.name,
      trackIdsByArtist(db, row.artistId, 32),
      used,
    );
    if (mix) mixes.push(mix);
  }

  const genreRows = db
    .prepare(
      `SELECT al.genre, COUNT(*) AS plays
       FROM play_history ph
       JOIN tracks t ON t.id = ph.track_id
       JOIN albums al ON al.id = t.album_id
       WHERE ph.user_id = ? AND al.genre IS NOT NULL AND al.genre != ''
       GROUP BY al.genre ORDER BY plays DESC LIMIT 2`,
    )
    .all(userId) as GenreRow[];

  const favoriteGenres = db
    .prepare(
      `SELECT al.genre, COUNT(*) AS plays
       FROM favorites f
       JOIN tracks t ON t.id = f.item_id
       JOIN albums al ON al.id = t.album_id
       WHERE f.user_id = ? AND f.item_type = 'track' AND al.genre IS NOT NULL AND al.genre != ''
       GROUP BY al.genre ORDER BY plays DESC LIMIT 2`,
    )
    .all(userId) as GenreRow[];

  const seenGenres = new Set<string>();
  for (const row of [...genreRows, ...favoriteGenres]) {
    if (mixes.length >= 4) break;
    const key = row.genre.toLowerCase();
    if (seenGenres.has(key)) continue;
    seenGenres.add(key);
    const mix = makeMix(
      db,
      userId,
      `genre-${key.replace(/[^a-z0-9]+/g, '-')}`,
      `Daily Mix ${mixes.length + 1}`,
      row.genre.split(',')[0]?.trim() || row.genre,
      trackIdsByGenre(db, row.genre, 32),
      used,
    );
    if (mix) mixes.push(mix);
  }

  if (mixes.length < 4) {
    const liked = makeMix(
      db,
      userId,
      'liked',
      `Daily Mix ${mixes.length + 1}`,
      'Liked Songs',
      favoriteTrackIds(db, userId, 32),
      used,
    );
    if (liked) mixes.push(liked);
  }

  while (mixes.length < 4) {
    const mix = makeMix(
      db,
      userId,
      `discover-${mixes.length + 1}`,
      `Daily Mix ${mixes.length + 1}`,
      'Discover',
      discoveryTrackIds(db, userId, 32),
      used,
    );
    if (!mix) break;
    mixes.push(mix);
  }

  return mixes.slice(0, 4);
}
