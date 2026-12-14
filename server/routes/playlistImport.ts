import express, { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db';
import { asyncHandler, badRequest } from '../lib/errors';
import { nowIso } from '../lib/time';
import { getPlaylist } from '../services/library';
import { CsvImportError, matchSpotifyCsv } from '../services/spotifyCsv';

const commitSchema = z.object({
  name: z.string().trim().min(1, 'Nama playlist wajib diisi').max(120),
  description: z.string().max(1000).optional().default(''),
  visibility: z.enum(['private', 'public']).optional().default('private'),
  trackIds: z.array(z.number().int().positive()).min(1).max(5000),
});

export function createPlaylistImportRouter(db: Db): Router {
  const router = Router();

  router.post(
    '/playlists/import/csv/preview',
    express.text({
      type: ['text/csv', 'text/plain', 'application/csv'],
      limit: '5mb',
    }),
    asyncHandler(async (req, res) => {
      const body = typeof req.body === 'string' ? req.body : '';
      if (!body.trim()) badRequest('File CSV kosong');
      try {
        res.json(matchSpotifyCsv(db, body));
      } catch (error) {
        if (error instanceof CsvImportError) badRequest(error.message);
        throw error;
      }
    }),
  );

  router.post(
    '/playlists/import/csv',
    asyncHandler(async (req, res) => {
      const body = commitSchema.parse(req.body);
      const uniqueTrackIds = [...new Set(body.trackIds)];
      const placeholders = uniqueTrackIds.map(() => '?').join(', ');
      const existing = db
        .prepare(`SELECT id FROM tracks WHERE id IN (${placeholders})`)
        .all(...uniqueTrackIds) as { id: number }[];
      if (existing.length !== uniqueTrackIds.length) {
        badRequest('Ada track yang tidak ditemukan');
      }

      const now = nowIso();
      const result = db
        .prepare(
          `INSERT INTO playlists
             (owner_id, name, description, is_shared, auto_add, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, ?)`,
        )
        .run(
          req.user!.id,
          body.name,
          body.description ?? '',
          body.visibility === 'public' ? 1 : 0,
          now,
          now,
        );
      const playlistId = Number(result.lastInsertRowid);
      const insert = db.prepare(
        'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
      );
      db.transaction(() => {
        uniqueTrackIds.forEach((trackId, index) => {
          insert.run(playlistId, trackId, index, nowIso());
        });
      })();

      res.status(201).json(getPlaylist(db, req.user!.id, playlistId));
    }),
  );

  return router;
}
