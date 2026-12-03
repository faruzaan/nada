import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { nowIso } from '../lib/time';

const playSchema = z.object({
  trackId: z.number().int().positive(),
  playedMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).default(0),
  completed: z.boolean().default(false),
});

export function createPlaybackRouter(db: Db, config: AppConfig): Router {
  const router = Router();

  router.get(
    '/stream/:trackId',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.trackId, 'track id');
      const track = db
        .prepare('SELECT file_path, file_size FROM tracks WHERE id = ?')
        .get(trackId) as { file_path: string; file_size: number } | undefined;
      if (!track) notFound('Track tidak ditemukan');

      const absolute = path.resolve(config.musicDir, track.file_path);
      const root = path.resolve(config.musicDir);
      if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
        notFound('Track tidak ditemukan');
      }

      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(
        absolute,
        {
          acceptRanges: true,
          cacheControl: false,
          lastModified: true,
          etag: true,
          dotfiles: 'deny',
        },
        (error) => {
          if (!error) return;
          if (res.headersSent) return;
          const code = (error as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') {
            res.status(404).json({ error: 'not_found', message: 'File audio tidak ditemukan' });
          } else {
            res.status(500).json({ error: 'stream_error', message: 'Gagal membaca file audio' });
          }
        },
      );
    }),
  );

  router.post(
    '/plays',
    asyncHandler(async (req, res) => {
      const body = playSchema.parse(req.body);
      const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(body.trackId) as
        | { id: number }
        | undefined;
      if (!track) notFound('Track tidak ditemukan');

      const counted = body.completed || body.playedMs >= 30_000;
      const playedAt = nowIso();
      const transaction = db.transaction(() => {
        db.prepare(
          `INSERT INTO track_stats (user_id, track_id, play_count, last_played_at, last_position_ms)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, track_id) DO UPDATE SET
             play_count = track_stats.play_count + excluded.play_count,
             last_played_at = excluded.last_played_at,
             last_position_ms = excluded.last_position_ms`,
        ).run(req.user!.id, body.trackId, counted ? 1 : 0, playedAt, body.playedMs);
        db.prepare(
          `INSERT INTO play_history (user_id, track_id, played_at, played_ms, completed)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(req.user!.id, body.trackId, playedAt, body.playedMs, body.completed ? 1 : 0);
      });
      transaction();
      res.json({ ok: true, counted });
    }),
  );

  return router;
}
