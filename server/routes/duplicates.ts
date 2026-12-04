import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { DuplicateGroup, DuplicateTrack } from '../../shared/types';
import { asyncHandler, badRequest, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import type { LibraryScanner } from '../scanner/scanner';

interface DuplicateKeyRow {
  titleKey: string;
  artistKey: string;
  count: number;
  totalSize: number;
}

interface DuplicateTrackRow {
  id: number;
  title: string;
  artistName: string;
  albumTitle: string;
  year: number | null;
  filePath: string;
  fileSize: number;
  bitrate: number | null;
  durationMs: number;
  addedAt: string;
}

export function createDuplicatesRouter(
  db: Db,
  config: AppConfig,
  scanner: LibraryScanner,
): Router {
  const router = Router();

  router.get(
    '/duplicates',
    asyncHandler(async (_req, res) => {
      const keys = db
        .prepare(
          `SELECT LOWER(TRIM(t.title)) AS titleKey,
             LOWER(TRIM(t.artist_name)) AS artistKey,
             COUNT(*) AS count,
             COALESCE(SUM(t.file_size), 0) AS totalSize
           FROM tracks t
           GROUP BY titleKey, artistKey
           HAVING count > 1
           ORDER BY totalSize DESC
           LIMIT 100`,
        )
        .all() as DuplicateKeyRow[];

      const groups: DuplicateGroup[] = [];
      for (const key of keys) {
        const rows = db
          .prepare(
            `SELECT t.id, t.title, t.artist_name AS artistName, al.title AS albumTitle,
               al.year, t.file_path AS filePath, t.file_size AS fileSize,
               t.bitrate, t.duration_ms AS durationMs, t.added_at AS addedAt
             FROM tracks t
             JOIN albums al ON al.id = t.album_id
             WHERE LOWER(TRIM(t.title)) = ? AND LOWER(TRIM(t.artist_name)) = ?
             ORDER BY COALESCE(t.bitrate, 0) DESC, t.file_size DESC
             LIMIT 20`,
          )
          .all(key.titleKey, key.artistKey) as DuplicateTrackRow[];
        if (rows.length < 2) continue;
        const tracks: DuplicateTrack[] = rows.map((row) => ({
          ...row,
          bitrate: row.bitrate,
        }));
        const largest = Math.max(...tracks.map((track) => track.fileSize));
        groups.push({
          title: tracks[0]!.title,
          artist: tracks[0]!.artistName,
          count: tracks.length,
          wastedBytes: Math.max(0, tracks.reduce((sum, track) => sum + track.fileSize, 0) - largest),
          recommendedId: tracks[0]!.id,
          tracks,
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        groups,
        totalGroups: groups.length,
        totalTracks: groups.reduce((sum, group) => sum + group.count, 0),
        totalWastedBytes: groups.reduce((sum, group) => sum + group.wastedBytes, 0),
      });
    }),
  );

  router.delete(
    '/duplicates/tracks/:id',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.id, 'track id');
      const track = db
        .prepare(
          `SELECT t.id, t.title, t.artist_name AS artistName, t.file_path AS filePath
           FROM tracks t
           WHERE t.id = ?`,
        )
        .get(trackId) as
        | { id: number; title: string; artistName: string; filePath: string }
        | undefined;
      if (!track) notFound('Track tidak ditemukan');

      const copies = db
        .prepare(
          `SELECT t.id
           FROM tracks t
           WHERE LOWER(TRIM(t.title)) = LOWER(TRIM(?))
             AND LOWER(TRIM(t.artist_name)) = LOWER(TRIM(?))
           ORDER BY COALESCE(t.bitrate, 0) DESC, t.file_size DESC`,
        )
        .all(track.title, track.artistName) as { id: number }[];
      if (copies.length < 2) badRequest('Track ini bukan duplikat');
      if (copies[0]!.id === trackId) {
        badRequest('Pertahankan track rekomendasi; hapus salinan duplikat lainnya');
      }

      const absolute = path.resolve(config.musicDir, track.filePath);
      const root = path.resolve(config.musicDir);
      if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
        badRequest('Path file tidak valid');
      }

      await fs.promises.unlink(absolute).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      db.transaction(() => {
        db.prepare(`DELETE FROM favorites WHERE item_type = 'track' AND item_id = ?`).run(trackId);
        db.prepare('DELETE FROM tracks WHERE id = ?').run(trackId);
        db.prepare('DELETE FROM uploads WHERE file_path = ?').run(track.filePath);
      })();
      void scanner.scan('duplicate-delete').catch(() => undefined);
      res.json({ ok: true });
    }),
  );

  return router;
}
