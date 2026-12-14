import type { Db } from '../db';
import { normalizeForMatch } from '../lib/text';
import type {
  PlaylistImportMatch,
  PlaylistImportPreview,
  PlaylistImportRow,
} from '../../shared/types';

interface CsvTrack {
  line: number;
  title: string;
  artists: string;
  album: string;
  durationMs: number | null;
  isrc: string | null;
}

interface LocalTrack {
  id: number;
  title: string;
  artistName: string;
  albumId: number;
  albumTitle: string;
  coverVersion: number;
  color: string | null;
  durationMs: number;
  isrc: string | null;
  bitrate: number | null;
  fileSize: number;
}

interface ScoredTrack {
  track: LocalTrack;
  score: number;
  artistMatch: boolean;
  isrcMatch: boolean;
}

export class CsvImportError extends Error {}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function normalizedHeader(value: string): string {
  return value.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function findHeader(headers: string[], aliases: string[]): number {
  return headers.findIndex((header) => aliases.includes(header));
}

function parseDuration(value: string, inMilliseconds: boolean): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(trimmed);
  if (clock) {
    const first = Number(clock[1]);
    const second = Number(clock[2]);
    const third = clock[3] ? Number(clock[3]) : null;
    return third === null
      ? (first * 60 + second) * 1000
      : (first * 3600 + second * 60 + third) * 1000;
  }
  const numeric = Number(trimmed.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  if (inMilliseconds) return Math.round(numeric);
  return Math.round(numeric < 3600 ? numeric * 1000 : numeric);
}

function normalizeIsrc(value: string | null): string {
  return value ? value.replace(/[^a-z0-9]/gi, '').toUpperCase() : '';
}

export function parseSpotifyCsv(text: string): CsvTrack[] {
  const rows = parseCsv(text);
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() !== ''));
  if (headerIndex < 0) throw new CsvImportError('File CSV kosong');
  const headers = rows[headerIndex]!.map(normalizedHeader);
  const titleIndex = findHeader(headers, ['track name', 'title', 'track', 'name']);
  const artistIndex = findHeader(headers, [
    'artist name(s)',
    'artist names',
    'artists',
    'artist name',
    'artist',
  ]);
  const albumIndex = findHeader(headers, ['album name', 'album']);
  const isrcIndex = findHeader(headers, ['isrc', 'isrc code']);
  const durationIndex = headers.findIndex((header) => header.includes('duration'));
  if (titleIndex < 0 || artistIndex < 0) {
    throw new CsvImportError('CSV harus memiliki kolom Track Name dan Artist Name(s)');
  }
  const durationInMs = /(ms|millisecond)/.test(headers[durationIndex] ?? '');

  const tracks: CsvTrack[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const cells = rows[index]!;
    const title = (cells[titleIndex] ?? '').trim();
    const artists = (cells[artistIndex] ?? '').trim();
    if (!title && !artists) continue;
    if (!title) continue;
    const album = albumIndex >= 0 ? (cells[albumIndex] ?? '').trim() : '';
    const durationMs =
      durationIndex >= 0 ? parseDuration(cells[durationIndex] ?? '', durationInMs) : null;
    const isrc = isrcIndex >= 0 ? (cells[isrcIndex] ?? '').trim() : '';
    tracks.push({
      line: index + 1,
      title,
      artists,
      album,
      durationMs,
      isrc: isrc || null,
    });
    if (tracks.length >= 5000) {
      throw new CsvImportError('Maksimal 5.000 baris per import');
    }
  }

  if (tracks.length === 0) throw new CsvImportError('Tidak ada track yang bisa dibaca dari CSV');
  return tracks;
}

function titleVariants(title: string): string[] {
  const variants = new Set<string>();
  const base = normalizeForMatch(title);
  if (base) variants.add(base);
  const stripped = title
    .replace(
      /\((?:feat|ft|with|remaster|remastered|deluxe|edit|version|mix|live|acoustic|slowed|sped up)[^)]*\)/gi,
      ' ',
    )
    .replace(
      /\[(?:feat|ft|with|remaster|remastered|deluxe|edit|version|mix|live|acoustic|slowed|sped up)[^\]]*\]/gi,
      ' ',
    )
    .replace(
      /\s+-\s+(?:remaster(?:ed)?|deluxe|edit|version|mix|live|acoustic|slowed|sped up).*$/i,
      ' ',
    );
  const strippedKey = normalizeForMatch(stripped);
  if (strippedKey) variants.add(strippedKey);
  return [...variants];
}

function artistKeys(value: string): string[] {
  const keys = new Set<string>();
  const full = normalizeForMatch(value);
  if (full) keys.add(full);
  for (const part of value.split(/[;,/&]|\b(?:feat|ft|with)\b\.?/gi)) {
    const key = normalizeForMatch(part);
    if (key) keys.add(key);
  }
  return [...keys];
}

function mapMatch(track: LocalTrack, score: number): PlaylistImportMatch {
  return {
    trackId: track.id,
    title: track.title,
    artistName: track.artistName,
    albumTitle: track.albumTitle,
    albumId: track.albumId,
    coverVersion: track.coverVersion,
    color: track.color,
    durationMs: track.durationMs,
    score,
  };
}

export function matchSpotifyCsv(db: Db, text: string): PlaylistImportPreview {
  const csvTracks = parseSpotifyCsv(text);
  const localTracks = db
    .prepare(
      `SELECT t.id, t.title, t.artist_name AS artistName, al.id AS albumId,
         al.title AS albumTitle, al.cover_version AS coverVersion, al.color,
         t.duration_ms AS durationMs, t.isrc, t.bitrate, t.file_size AS fileSize
       FROM tracks t JOIN albums al ON al.id = t.album_id`,
    )
    .all() as LocalTrack[];
  const artistRows = db
    .prepare(
      `SELECT ta.track_id AS trackId, ar.name
       FROM track_artists ta JOIN artists ar ON ar.id = ta.artist_id`,
    )
    .all() as { trackId: number; name: string }[];
  const artistNames = new Map<number, string[]>();
  for (const row of artistRows) {
    const names = artistNames.get(row.trackId) ?? [];
    names.push(row.name);
    artistNames.set(row.trackId, names);
  }

  const byIsrc = new Map<string, LocalTrack[]>();
  const byTitle = new Map<string, LocalTrack[]>();
  for (const track of localTracks) {
    const isrc = normalizeIsrc(track.isrc);
    if (isrc) {
      const list = byIsrc.get(isrc) ?? [];
      list.push(track);
      byIsrc.set(isrc, list);
    }
    const seen = new Set<string>();
    for (const key of titleVariants(track.title)) {
      if (seen.has(key)) continue;
      seen.add(key);
      const list = byTitle.get(key) ?? [];
      list.push(track);
      byTitle.set(key, list);
    }
  }

  let matched = 0;
  let ambiguous = 0;
  const rows: PlaylistImportRow[] = csvTracks.map((csvTrack) => {
    const candidates = new Map<number, ScoredTrack>();
    const csvIsrc = normalizeIsrc(csvTrack.isrc);
    const add = (track: LocalTrack) => {
      if (candidates.has(track.id)) return;
      const localIsrc = normalizeIsrc(track.isrc);
      const isrcMatch = Boolean(csvIsrc && localIsrc && csvIsrc === localIsrc);
      const localTitleKeys = new Set(titleVariants(track.title));
      const csvTitleKeys = titleVariants(csvTrack.title);
      const titleExact = csvTitleKeys.some((key) => localTitleKeys.has(key));
      const csvArtists = artistKeys(csvTrack.artists);
      const localArtists = new Set([
        normalizeForMatch(track.artistName),
        ...(artistNames.get(track.id) ?? []).map(normalizeForMatch),
      ]);
      const artistMatch = csvArtists.some((key) => localArtists.has(key));
      const albumMatch =
        Boolean(csvTrack.album) &&
        normalizeForMatch(csvTrack.album) === normalizeForMatch(track.albumTitle);
      const durationClose =
        csvTrack.durationMs !== null &&
        track.durationMs > 0 &&
        Math.abs(csvTrack.durationMs - track.durationMs) <= 3000;

      let score = 0;
      if (isrcMatch) score = 100;
      else if (titleExact) {
        score = 80 + (artistMatch ? 15 : 0) + (albumMatch ? 3 : 0) + (durationClose ? 2 : 0);
      } else {
        return;
      }
      candidates.set(track.id, { track, score: Math.min(100, score), artistMatch, isrcMatch });
    };

    const isrc = normalizeIsrc(csvTrack.isrc);
    if (isrc) for (const track of byIsrc.get(isrc) ?? []) add(track);
    for (const key of titleVariants(csvTrack.title)) {
      for (const track of byTitle.get(key) ?? []) add(track);
    }

    const sorted = [...candidates.values()]
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.track.bitrate ?? 0) - (a.track.bitrate ?? 0) ||
          b.track.fileSize - a.track.fileSize,
      )
      .slice(0, 3);
    const best = sorted[0];
    const isAmbiguous = sorted.length > 1 && best!.score - sorted[1]!.score < 5;
    const confident = Boolean(
      best &&
        best.score >= 80 &&
        (best.isrcMatch || best.artistMatch || sorted.length === 1),
    );
    const match = confident ? mapMatch(best!.track, best!.score) : null;
    if (match) matched += 1;
    if (match && isAmbiguous) ambiguous += 1;

    return {
      line: csvTrack.line,
      title: csvTrack.title,
      artists: csvTrack.artists,
      album: csvTrack.album,
      durationMs: csvTrack.durationMs,
      isrc: csvTrack.isrc,
      match,
      ambiguous: match ? isAmbiguous : false,
      candidates: sorted.slice(0, 3).map((item) => mapMatch(item.track, item.score)),
    };
  });

  return {
    rows,
    total: rows.length,
    matched,
    unmatched: rows.length - matched,
    ambiguous,
  };
}
