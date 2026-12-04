import type { Stats } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile, type ICommonTagsResult, type IFormat } from 'music-metadata';
import chokidar, { type FSWatcher } from 'chokidar';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { ScanStatus } from '../../shared/types';
import type { Logger } from '../lib/logger';
import { naturalCompare, normalizeWhitespace, sortName, splitArtistNames } from '../lib/text';
import { nowIso, toIso } from '../lib/time';
import { findFolderCover, processCover, removeAlbumCovers } from './covers';
import { syncAutoPlaylists } from '../services/autoPlaylists';

const AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.flac', '.ogg', '.oga', '.opus', '.wav', '.aac']);
const LRC_EXTENSION = '.lrc';

interface FileEntry {
  absPath: string;
  relPath: string;
  dirAbs: string;
  dirRel: string;
  baseName: string;
}

interface ParsedAudio extends FileEntry {
  common: ICommonTagsResult;
  format: IFormat;
  stat: Stats;
}

interface AlbumRow {
  id: number;
  cover_hash: string | null;
  cover_version: number;
  color: string | null;
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function isAudioFile(filePath: string): boolean {
  return AUDIO_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isLrcFile(filePath: string): boolean {
  return path.extname(filePath).toLowerCase() === LRC_EXTENSION;
}

function baseKey(filePath: string): string {
  return path.basename(filePath, path.extname(filePath)).toLowerCase();
}

function parseYear(...values: (number | string | undefined)[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 1000) {
      return Math.floor(value);
    }
    if (typeof value === 'string') {
      const match = value.match(/\b(19|20)\d{2}\b/);
      if (match) return Number(match[0]);
    }
  }
  return null;
}

function pickAlbumArtist(parsed: ParsedAudio): string {
  const first = parsed.common.albumArtist ?? parsed.common.albumArtists?.[0];
  if (first && normalizeWhitespace(first)) return normalizeWhitespace(first);
  const topFolder = parsed.dirRel.split('/')[0];
  if (topFolder && topFolder !== '_root') return topFolder;
  if (parsed.common.artist && normalizeWhitespace(parsed.common.artist)) {
    return normalizeWhitespace(parsed.common.artist);
  }
  return 'Unknown Artist';
}

function pickAlbumTitle(parsed: ParsedAudio): string {
  if (parsed.common.album && normalizeWhitespace(parsed.common.album)) {
    return normalizeWhitespace(parsed.common.album);
  }
  const base = path.basename(parsed.dirAbs);
  return base && base !== '.' ? base : 'Unknown Album';
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item === undefined) continue;
      try {
        results[index] = await fn(item, index);
      } catch {
        results[index] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export class LibraryScanner {
  private readonly db: Db;
  private readonly config: AppConfig;
  private readonly logger: Logger;
  private watcher: FSWatcher | null = null;
  private watchTimer: NodeJS.Timeout | null = null;
  private current: Promise<ScanStatus> | null = null;
  private queued = false;
  private status: ScanStatus;
  onScanComplete: ((status: ScanStatus) => void) | null = null;

  constructor(db: Db, config: AppConfig, logger: Logger) {
    this.db = db;
    this.config = config;
    this.logger = logger;
    this.status = this.loadLastStatus();
  }

  private loadLastStatus(): ScanStatus {
    const row = this.db
      .prepare(
        `SELECT started_at, finished_at, status, files_seen, tracks_added, tracks_updated, tracks_removed, error
         FROM scan_runs ORDER BY id DESC LIMIT 1`,
      )
      .get() as
      | {
          started_at: string;
          finished_at: string | null;
          status: string;
          files_seen: number;
          tracks_added: number;
          tracks_updated: number;
          tracks_removed: number;
          error: string | null;
        }
      | undefined;

    if (!row) {
      return {
        running: false,
        phase: 'idle',
        filesSeen: 0,
        filesTotal: 0,
        tracksAdded: 0,
        tracksUpdated: 0,
        tracksRemoved: 0,
        startedAt: null,
        finishedAt: null,
        error: null,
      };
    }

    return {
      running: false,
      phase: row.status === 'error' ? 'error' : 'done',
      filesSeen: row.files_seen,
      filesTotal: row.files_seen,
      tracksAdded: row.tracks_added,
      tracksUpdated: row.tracks_updated,
      tracksRemoved: row.tracks_removed,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      error: row.error,
    };
  }

  statusSnapshot(): ScanStatus {
    return { ...this.status };
  }

  start(): void {
    if (this.config.scanOnStart) {
      void this.scan('startup').catch((error) => {
        this.logger.error({ err: error }, 'startup scan failed');
      });
    }
    if (this.config.watchLibrary) this.startWatcher();
  }

  stop(): void {
    if (this.watchTimer) clearTimeout(this.watchTimer);
    this.watchTimer = null;
    if (this.watcher) {
      void this.watcher.close();
      this.watcher = null;
    }
  }

  private startWatcher(): void {
    this.watcher = chokidar.watch(this.config.musicDir, {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 200 },
      ignored: /(^|[/\\])\../,
    });
    const schedule = (): void => {
      if (this.watchTimer) clearTimeout(this.watchTimer);
      this.watchTimer = setTimeout(() => {
        void this.scan('watch').catch((error) => {
          this.logger.error({ err: error }, 'watch scan failed');
        });
      }, 5000);
    };
    this.watcher.on('add', schedule);
    this.watcher.on('change', schedule);
    this.watcher.on('unlink', schedule);
    this.watcher.on('addDir', schedule);
    this.watcher.on('unlinkDir', schedule);
    this.logger.info({ dir: this.config.musicDir }, 'watching music library');
  }

  scan(reason = 'manual'): Promise<ScanStatus> {
    if (this.current) {
      this.queued = true;
      return this.current;
    }
    this.current = this.doScan(reason).finally(() => {
      this.current = null;
      if (this.queued) {
        this.queued = false;
        queueMicrotask(() => {
          void this.scan('queued').catch((error) => {
            this.logger.error({ err: error }, 'queued scan failed');
          });
        });
      }
    });
    return this.current;
  }

  private async walk(): Promise<FileEntry[]> {
    const output: FileEntry[] = [];
    async function recurse(directory: string): Promise<void> {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const absPath = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          await recurse(absPath);
        } else if (entry.isFile()) {
          output.push({
            absPath,
            relPath: toPosix(path.relative(process.cwd(), absPath)),
            dirAbs: directory,
            dirRel: '',
            baseName: entry.name,
          });
        }
      }
    }
    await recurse(this.config.musicDir);
    return output;
  }

  private async parseOne(file: FileEntry, withCovers: boolean): Promise<ParsedAudio | null> {
    try {
      const [stat, metadata] = await Promise.all([
        fs.stat(file.absPath),
        parseFile(file.absPath, { duration: true, skipCovers: !withCovers }),
      ]);
      return { ...file, stat, common: metadata.common, format: metadata.format };
    } catch (error) {
      this.logger.warn({ err: error, file: file.absPath }, 'failed to parse audio file');
      return null;
    }
  }

  private async doScan(reason: string): Promise<ScanStatus> {
    const startedAt = nowIso();
    const run = this.db
      .prepare('INSERT INTO scan_runs (started_at, status) VALUES (?, ?)')
      .run(startedAt, 'running');
    const runId = Number(run.lastInsertRowid);
    this.status = {
      running: true,
      phase: 'walking',
      filesSeen: 0,
      filesTotal: 0,
      tracksAdded: 0,
      tracksUpdated: 0,
      tracksRemoved: 0,
      startedAt,
      finishedAt: null,
      error: null,
    };
    this.logger.info({ reason }, 'library scan started');

    try {
      const allFiles = await this.walk();
      const audioFiles: FileEntry[] = [];
      const filesByDir = new Map<string, string[]>();
      const lrcByDir = new Map<string, Map<string, string>>();

      for (const file of allFiles) {
        const relDir = toPosix(path.relative(this.config.musicDir, file.dirAbs));
        file.dirRel = relDir;
        file.relPath = toPosix(path.relative(this.config.musicDir, file.absPath));

        const names = filesByDir.get(relDir) ?? [];
        names.push(file.baseName);
        filesByDir.set(relDir, names);

        if (isAudioFile(file.absPath)) {
          audioFiles.push(file);
        } else if (isLrcFile(file.absPath)) {
          const map = lrcByDir.get(relDir) ?? new Map<string, string>();
          map.set(baseKey(file.absPath), file.relPath);
          lrcByDir.set(relDir, map);
        }
      }

      this.status.filesTotal = audioFiles.length;
      this.status.phase = 'parsing';
      const audioPaths = new Set(audioFiles.map((file) => file.relPath));

      const groups = new Map<string, FileEntry[]>();
      for (const file of audioFiles) {
        const key = file.dirRel || '_root';
        const group = groups.get(key) ?? [];
        group.push(file);
        groups.set(key, group);
      }

      let filesSeen = 0;

      const upsertArtist = this.db.prepare(
        `INSERT INTO artists (name, sort_name, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET sort_name = excluded.sort_name, updated_at = excluded.updated_at
         RETURNING id`,
      );
      const upsertAlbum = this.db.prepare(
        `INSERT INTO albums (title, album_artist_id, album_artist_name, folder_path, year, genre, added_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(folder_path) DO UPDATE SET
           title = excluded.title,
           album_artist_id = COALESCE(excluded.album_artist_id, albums.album_artist_id),
           album_artist_name = excluded.album_artist_name,
           year = COALESCE(excluded.year, albums.year),
           genre = COALESCE(NULLIF(excluded.genre, ''), albums.genre),
           updated_at = excluded.updated_at
         RETURNING id, cover_hash, cover_version, color`,
      );
      const selectTrack = this.db.prepare('SELECT id, added_at FROM tracks WHERE file_path = ?');
      const upsertTrack = this.db.prepare(
        `INSERT INTO tracks (
           album_id, title, sort_title, artist_name, track_no, disc_no, duration_ms,
           bitrate, sample_rate, channels, file_path, file_size, file_mtime, isrc,
           lyrics_path, added_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(file_path) DO UPDATE SET
           album_id = excluded.album_id,
           title = excluded.title,
           sort_title = excluded.sort_title,
           artist_name = excluded.artist_name,
           track_no = excluded.track_no,
           disc_no = excluded.disc_no,
           duration_ms = excluded.duration_ms,
           bitrate = excluded.bitrate,
           sample_rate = excluded.sample_rate,
           channels = excluded.channels,
           file_size = excluded.file_size,
           file_mtime = excluded.file_mtime,
           isrc = excluded.isrc,
           lyrics_path = excluded.lyrics_path,
           updated_at = excluded.updated_at
         RETURNING id`,
      );
      const clearTrackArtists = this.db.prepare('DELETE FROM track_artists WHERE track_id = ?');
      const insertTrackArtist = this.db.prepare(
        'INSERT OR IGNORE INTO track_artists (track_id, artist_id, position) VALUES (?, ?, ?)',
      );

      for (const [dirRel, group] of groups) {
        const parsed = await mapLimit(group, 4, (file) => this.parseOne(file, false));
        const valid = parsed.filter((item): item is ParsedAudio => item !== null);
        if (valid.length === 0) {
          filesSeen += group.length;
          continue;
        }

        valid.sort((a, b) => naturalCompare(a.baseName, b.baseName));
        const first = valid[0];
        if (!first) continue;

        const albumArtistName = pickAlbumArtist(first);
        const albumTitle = pickAlbumTitle(first);
        const year = parseYear(first.common.year, first.common.originalYear, first.common.date);
        const genre = first.common.genres?.map(normalizeWhitespace).filter(Boolean).join(', ') || null;
        const albumArtist = upsertArtist.get(
          albumArtistName,
          sortName(albumArtistName),
          nowIso(),
          nowIso(),
        ) as { id: number };
        const albumArtistId = Number(albumArtist.id);
        const firstAddedAt =
          toIso(first.stat.birthtimeMs > 0 ? first.stat.birthtime : first.stat.mtime) ?? nowIso();
        const folderPath = dirRel || '_root';
        const album = upsertAlbum.get(
          albumTitle,
          albumArtistId,
          albumArtistName,
          folderPath,
          year,
          genre,
          firstAddedAt,
          nowIso(),
        ) as AlbumRow;

        const folderCover = await findFolderCover(first.dirAbs, filesByDir.get(dirRel) ?? []);
        let coverBuffer = folderCover;
        if (!coverBuffer) {
          const withCover = await this.parseOne(first, true);
          const picture = withCover?.common.picture?.[0];
          if (picture) coverBuffer = Buffer.from(picture.data);
        }

        if (coverBuffer) {
          try {
            const cover = await processCover(
              coverBuffer,
              album.id,
              this.config.coversDir,
              album.cover_hash,
            );
            if (cover.changed) {
              this.db
                .prepare(
                  `UPDATE albums SET cover_hash = ?, cover_version = cover_version + 1,
                     color = COALESCE(?, color), updated_at = ? WHERE id = ?`,
                )
                .run(cover.hash, cover.color, nowIso(), album.id);
            } else if (cover.color && !album.color) {
              this.db.prepare('UPDATE albums SET color = ? WHERE id = ?').run(cover.color, album.id);
            }
          } catch (error) {
            this.logger.warn(
              { err: error, album: albumTitle },
              'failed to process album cover',
            );
          }
        }

        for (const item of valid) {
          const title =
            normalizeWhitespace(item.common.title ?? '') ||
            path.basename(item.baseName, path.extname(item.baseName));
          const artistNames = splitArtistNames(item.common.artist, item.common.artists);
          const displayArtist =
            normalizeWhitespace(item.common.artist ?? '') ||
            (artistNames.length > 0 ? artistNames.join(', ') : albumArtistName);
          const durationMs = Math.max(0, Math.round((item.format.duration ?? 0) * 1000));
          const addedAt =
            (selectTrack.get(item.relPath) as { added_at: string } | undefined)?.added_at ??
            toIso(item.stat.birthtimeMs > 0 ? item.stat.birthtime : item.stat.mtime) ??
            nowIso();
          const lyricsPath = lrcByDir.get(dirRel)?.get(baseKey(item.absPath)) ?? null;

          const existing = selectTrack.get(item.relPath) as { id: number } | undefined;
          const track = upsertTrack.get(
            album.id,
            title,
            sortName(title),
            displayArtist,
            item.common.trackNumber ?? null,
            item.common.discNumber ?? null,
            durationMs,
            item.format.bitrate ? Math.round(item.format.bitrate) : null,
            item.format.sampleRate ?? null,
            item.format.numberOfChannels ?? null,
            item.relPath,
            item.stat.size,
            Math.round(item.stat.mtimeMs),
            item.common.isrcs?.[0] ?? null,
            lyricsPath,
            addedAt,
            nowIso(),
          ) as { id: number };

          if (existing) this.status.tracksUpdated += 1;
          else {
            this.status.tracksAdded += 1;
            // New tracks may need Deezer track numbers / release metadata.
            this.db.prepare('UPDATE albums SET enriched_at = NULL WHERE id = ?').run(album.id);
          }

          clearTrackArtists.run(track.id);
          const names = artistNames.length > 0 ? artistNames : [albumArtistName];
          names.forEach((name, index) => {
            const artist = upsertArtist.get(name, sortName(name), nowIso(), nowIso()) as {
              id: number;
            };
            insertTrackArtist.run(track.id, Number(artist.id), index);
          });

          filesSeen += 1;
        }

        this.db
          .prepare(
            `UPDATE albums SET
               track_count = (SELECT COUNT(*) FROM tracks WHERE album_id = ?),
               duration_ms = (SELECT COALESCE(SUM(duration_ms), 0) FROM tracks WHERE album_id = ?),
               disc_count = (SELECT COALESCE(MAX(disc_no), 1) FROM tracks WHERE album_id = ?),
               added_at = COALESCE((SELECT MAX(added_at) FROM tracks WHERE album_id = ?), added_at),
               updated_at = ?
             WHERE id = ?`,
          )
          .run(album.id, album.id, album.id, album.id, nowIso(), album.id);

        this.status.filesSeen = filesSeen;
        this.db
          .prepare(
            'UPDATE scan_runs SET files_seen = ?, tracks_added = ?, tracks_updated = ? WHERE id = ?',
          )
          .run(filesSeen, this.status.tracksAdded, this.status.tracksUpdated, runId);
      }

      this.status.phase = 'cleanup';
      const existingTracks = this.db
        .prepare('SELECT id, file_path FROM tracks')
        .all() as { id: number; file_path: string }[];
      const deleteTrack = this.db.prepare('DELETE FROM tracks WHERE id = ?');
      for (const row of existingTracks) {
        // Delete only when the file is actually gone. A temporary parse error
        // keeps the old metadata instead of wiping the track.
        if (!audioPaths.has(row.file_path)) {
          deleteTrack.run(row.id);
          this.status.tracksRemoved += 1;
        }
      }

      const emptyAlbums = this.db
        .prepare('SELECT id FROM albums WHERE NOT EXISTS (SELECT 1 FROM tracks WHERE album_id = albums.id)')
        .all() as { id: number }[];
      const deleteAlbum = this.db.prepare('DELETE FROM albums WHERE id = ?');
      for (const row of emptyAlbums) {
        deleteAlbum.run(row.id);
        await removeAlbumCovers(this.config.coversDir, row.id);
      }

      this.db.exec('DELETE FROM tracks_fts');
      this.db.exec(
        `INSERT INTO tracks_fts (rowid, title, artist, album, album_artist)
         SELECT t.id, t.title, t.artist_name, al.title, al.album_artist_name
         FROM tracks t JOIN albums al ON al.id = t.album_id`,
      );

      try {
        const auto = syncAutoPlaylists(this.db);
        if (auto.added > 0) {
          this.logger.info(
            { added: auto.added, playlists: auto.playlists },
            'auto playlists updated',
          );
        }
      } catch (error) {
        this.logger.warn({ err: error }, 'auto playlist sync failed');
      }

      this.status.phase = 'done';
      this.status.running = false;
      this.status.finishedAt = nowIso();
      this.db
        .prepare(
          `UPDATE scan_runs SET finished_at = ?, status = 'done', files_seen = ?,
             tracks_added = ?, tracks_updated = ?, tracks_removed = ? WHERE id = ?`,
        )
        .run(
          this.status.finishedAt,
          filesSeen,
          this.status.tracksAdded,
          this.status.tracksUpdated,
          this.status.tracksRemoved,
          runId,
        );
      this.logger.info(
        {
          files: filesSeen,
          added: this.status.tracksAdded,
          updated: this.status.tracksUpdated,
          removed: this.status.tracksRemoved,
        },
        'library scan finished',
      );
      this.onScanComplete?.(this.statusSnapshot());
      return this.statusSnapshot();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.status.running = false;
      this.status.phase = 'error';
      this.status.error = message;
      this.status.finishedAt = nowIso();
      this.db
        .prepare(
          `UPDATE scan_runs SET finished_at = ?, status = 'error', files_seen = ?,
             tracks_added = ?, tracks_updated = ?, tracks_removed = ?, error = ? WHERE id = ?`,
        )
        .run(
          this.status.finishedAt,
          this.status.filesSeen,
          this.status.tracksAdded,
          this.status.tracksUpdated,
          this.status.tracksRemoved,
          message,
          runId,
        );
      this.logger.error({ err: error }, 'library scan failed');
      throw error;
    }
  }
}
