import fs from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { generateTempPassword, hashPassword } from '../auth/passwords';
import { nowIso } from '../lib/time';

export interface JellyfinImportOptions {
  jellyfinDbPath: string;
  dryRun: boolean;
  includeAuto: boolean;
}

export interface JellyfinImportReport {
  dryRun: boolean;
  usersMatched: number;
  usersCreated: number;
  usersSkipped: number;
  tempPasswords: { username: string; password: string }[];
  tracksMatched: number;
  tracksUnmatched: number;
  unmatchedSample: string[];
  playlistsImported: number;
  playlistsSkipped: number;
  playlistTracksImported: number;
  playlistTracksMissing: number;
  playCountRows: number;
  favoritesImported: number;
  albumsMetadataUpdated: number;
  warnings: string[];
}

interface JellyfinUser {
  Id: string;
  Username: string;
  IsAdmin: number;
}

interface JellyfinItem {
  Id: string;
  Name: string;
  Path: string | null;
  ProductionYear: number | null;
  Genres: string | null;
}

interface JellyfinPlaylist {
  Id: string;
  Name: string;
}

interface JellyfinUserData {
  UserId: string;
  ItemId: string;
  IsFavorite: number;
  PlayCount: number;
  LastPlayedDate: string | null;
  PlaybackPositionTicks: number;
}

interface JellyfinChild {
  ParentId: string;
  ChildId: string;
  SortOrder: number;
}

function relativeMusicPath(musicDir: string, jellyfinPath: string | null): string | null {
  if (!jellyfinPath) return null;
  const relative = path.relative(musicDir, jellyfinPath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

function parseJellyfinDate(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime()) || date.getTime() < 0) return null;
  return date.toISOString();
}

function isAutomaticPlaylist(name: string): boolean {
  return /(_automatic|-fingerprint)$/i.test(name.trim());
}

export async function importFromJellyfin(
  db: Db,
  config: AppConfig,
  options: JellyfinImportOptions,
): Promise<JellyfinImportReport> {
  const report: JellyfinImportReport = {
    dryRun: options.dryRun,
    usersMatched: 0,
    usersCreated: 0,
    usersSkipped: 0,
    tempPasswords: [],
    tracksMatched: 0,
    tracksUnmatched: 0,
    unmatchedSample: [],
    playlistsImported: 0,
    playlistsSkipped: 0,
    playlistTracksImported: 0,
    playlistTracksMissing: 0,
    playCountRows: 0,
    favoritesImported: 0,
    albumsMetadataUpdated: 0,
    warnings: [],
  };

  const snapshotPath = path.join(config.dataDir, 'jellyfin-import-snapshot.db');
  await fs.mkdir(config.dataDir, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    await fs.rm(`${snapshotPath}${suffix}`, { force: true });
  }

  // Jellyfin keeps its database in WAL mode. A plain file copy plus its WAL
  // sidecars gives us a consistent-enough snapshot without needing write
  // access to the live database (which a read-only backup would require).
  await fs.copyFile(options.jellyfinDbPath, snapshotPath);
  for (const suffix of ['-wal', '-shm']) {
    try {
      await fs.copyFile(`${options.jellyfinDbPath}${suffix}`, `${snapshotPath}${suffix}`);
    } catch {
      // sidecar may not exist after a checkpoint
    }
  }

  const source = new Database(snapshotPath, { fileMustExist: true });
  try {
    const jellyfinUsers = source
      .prepare(
        `SELECT u.Id, u.Username,
           EXISTS (SELECT 1 FROM Permissions p WHERE p.UserId = u.Id AND p.Kind = 0 AND p.Value = 1) AS IsAdmin
         FROM Users u ORDER BY u.Id`,
      )
      .all() as JellyfinUser[];

    const audioItems = source
      .prepare(
        `SELECT Id, Name, Path FROM BaseItems
         WHERE Type LIKE '%Audio.Audio' AND Path IS NOT NULL`,
      )
      .all() as JellyfinItem[];
    const audioById = new Map(audioItems.map((item) => [item.Id, item]));
    const trackByPath = new Map<string, { id: number }>();
    for (const row of db.prepare('SELECT id, file_path FROM tracks').all() as {
      id: number;
      file_path: string;
    }[]) {
      trackByPath.set(row.file_path, { id: row.id });
    }

    const jellyfinToLocalTrack = new Map<string, number>();
    for (const item of audioItems) {
      const relative = relativeMusicPath(config.musicDir, item.Path);
      if (!relative) continue;
      const local = trackByPath.get(relative);
      if (local) {
        jellyfinToLocalTrack.set(item.Id, local.id);
        report.tracksMatched += 1;
      } else {
        report.tracksUnmatched += 1;
        if (report.unmatchedSample.length < 20) report.unmatchedSample.push(relative);
      }
    }

    const userMap = new Map<string, number>();
    for (const jellyfinUser of jellyfinUsers) {
      const existing = db
        .prepare('SELECT id FROM users WHERE username = ?')
        .get(jellyfinUser.Username) as { id: number } | undefined;
      if (existing) {
        userMap.set(jellyfinUser.Id, existing.id);
        report.usersMatched += 1;
        continue;
      }
      if (options.dryRun) {
        report.usersCreated += 1;
        continue;
      }
      const password = generateTempPassword();
      const passwordHash = await hashPassword(password);
      const result = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, must_change_password, created_at)
           VALUES (?, ?, ?, 1, ?)`,
        )
        .run(
          jellyfinUser.Username,
          passwordHash,
          jellyfinUser.IsAdmin ? 'admin' : 'user',
          nowIso(),
        );
      userMap.set(jellyfinUser.Id, Number(result.lastInsertRowid));
      report.usersCreated += 1;
      report.tempPasswords.push({ username: jellyfinUser.Username, password });
    }

    // Album year/genre fallback from Jellyfin's provider metadata.
    const jellyfinAlbums = source
      .prepare(
        `SELECT Id, Name, Path, ProductionYear, Genres FROM BaseItems
         WHERE Type LIKE '%MusicAlbum' AND Path IS NOT NULL`,
      )
      .all() as JellyfinItem[];
    const updateAlbum = db.prepare(
      `UPDATE albums SET
         year = COALESCE(year, ?),
         genre = CASE WHEN genre IS NULL OR genre = '' THEN ? ELSE genre END
       WHERE folder_path = ?`,
    );
    for (const album of jellyfinAlbums) {
      const relative = relativeMusicPath(config.musicDir, album.Path);
      if (!relative) continue;
      const genre = album.Genres
        ? album.Genres.split('|').map((value) => value.trim()).filter(Boolean).join(', ')
        : null;
      if (options.dryRun) continue;
      const result = updateAlbum.run(album.ProductionYear ?? null, genre, relative);
      if (result.changes > 0) report.albumsMetadataUpdated += 1;
    }

    const playlists = source
      .prepare(
        `SELECT Id, Name FROM BaseItems
         WHERE Type LIKE '%Playlist%' AND Name != 'Playlists' ORDER BY Name COLLATE NOCASE`,
      )
      .all() as JellyfinPlaylist[];
    const children = source
      .prepare('SELECT ParentId, ChildId, SortOrder FROM LinkedChildren ORDER BY ParentId, SortOrder')
      .all() as JellyfinChild[];
    const childrenByPlaylist = new Map<string, JellyfinChild[]>();
    for (const child of children) {
      const list = childrenByPlaylist.get(child.ParentId) ?? [];
      list.push(child);
      childrenByPlaylist.set(child.ParentId, list);
    }

    const findPlaylist = db.prepare(
      "SELECT id FROM playlists WHERE source = 'jellyfin' AND source_id = ?",
    );
    const insertPlaylist = db.prepare(
      `INSERT INTO playlists (owner_id, name, description, is_shared, is_auto, source, source_id, created_at, updated_at)
       VALUES (NULL, ?, '', 1, ?, 'jellyfin', ?, ?, ?)`,
    );
    const insertItem = db.prepare(
      'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
    );

    for (const playlist of playlists) {
      if (!options.includeAuto && isAutomaticPlaylist(playlist.Name)) {
        report.playlistsSkipped += 1;
        continue;
      }
      if (findPlaylist.get(playlist.Id)) {
        report.playlistsSkipped += 1;
        continue;
      }
      const playlistChildren = childrenByPlaylist.get(playlist.Id) ?? [];
      const trackIds: number[] = [];
      for (const child of playlistChildren) {
        const localId = jellyfinToLocalTrack.get(child.ChildId);
        if (localId) trackIds.push(localId);
        else report.playlistTracksMissing += 1;
      }
      if (trackIds.length === 0) {
        report.playlistsSkipped += 1;
        report.warnings.push(`Playlist "${playlist.Name}" tidak punya track yang cocok`);
        continue;
      }
      if (options.dryRun) {
        report.playlistsImported += 1;
        report.playlistTracksImported += trackIds.length;
        continue;
      }
      const playlistId = Number(
        insertPlaylist.run(
          playlist.Name,
          isAutomaticPlaylist(playlist.Name) ? 1 : 0,
          playlist.Id,
          nowIso(),
          nowIso(),
        ).lastInsertRowid,
      );
      trackIds.forEach((trackId, index) => insertItem.run(playlistId, trackId, index, nowIso()));
      report.playlistsImported += 1;
      report.playlistTracksImported += trackIds.length;
    }

    const userData = source
      .prepare(
        `SELECT UserId, ItemId, IsFavorite, PlayCount, LastPlayedDate, PlaybackPositionTicks
         FROM UserData WHERE IsFavorite = 1 OR PlayCount > 0`,
      )
      .all() as JellyfinUserData[];

    const upsertStats = db.prepare(
      `INSERT INTO track_stats (user_id, track_id, play_count, last_played_at, last_position_ms)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, track_id) DO UPDATE SET
         play_count = MAX(track_stats.play_count, excluded.play_count),
         last_played_at = COALESCE(excluded.last_played_at, track_stats.last_played_at),
         last_position_ms = MAX(track_stats.last_position_ms, excluded.last_position_ms)`,
    );
    const insertFavorite = db.prepare(
      `INSERT INTO favorites (user_id, item_type, item_id, created_at)
       VALUES (?, 'track', ?, ?) ON CONFLICT DO NOTHING`,
    );

    for (const row of userData) {
      const userId = userMap.get(row.UserId);
      const trackId = jellyfinToLocalTrack.get(row.ItemId);
      if (!userId || !trackId) continue;
      const lastPlayed = parseJellyfinDate(row.LastPlayedDate);
      const positionMs = Math.max(0, Math.floor((row.PlaybackPositionTicks ?? 0) / 10_000));
      if (row.PlayCount > 0 || lastPlayed) report.playCountRows += 1;
      if (row.IsFavorite) report.favoritesImported += 1;
      if (options.dryRun) continue;
      if (row.PlayCount > 0 || lastPlayed) {
        upsertStats.run(userId, trackId, row.PlayCount ?? 0, lastPlayed, positionMs);
      }
      if (row.IsFavorite) insertFavorite.run(userId, trackId, nowIso());
    }

    report.usersSkipped = jellyfinUsers.length - report.usersMatched - report.usersCreated;
    return report;
  } finally {
    source.close();
    for (const suffix of ['', '-wal', '-shm']) {
      await fs.rm(`${snapshotPath}${suffix}`, { force: true });
    }
  }
}
