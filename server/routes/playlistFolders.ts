import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db';
import { asyncHandler, badRequest, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { nowIso } from '../lib/time';

const folderSchema = z.object({
  name: z.string().trim().min(1, 'Nama folder wajib diisi').max(80),
});

export function createPlaylistFoldersRouter(db: Db): Router {
  const router = Router();

  function list(userId: number) {
    const rows = db
      .prepare(
        `SELECT f.id, f.name, f.created_at AS createdAt, f.updated_at AS updatedAt,
           (SELECT COUNT(*) FROM playlists p WHERE p.folder_id = f.id AND p.owner_id = ?) AS playlistCount
         FROM playlist_folders f
         WHERE f.user_id = ?
         ORDER BY f.name COLLATE NOCASE`,
      )
      .all(userId, userId) as {
      id: number;
      name: string;
      createdAt: string;
      updatedAt: string;
      playlistCount: number;
    }[];
    return rows;
  }

  router.get(
    '/playlist-folders',
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: list(req.user!.id) });
    }),
  );

  router.post(
    '/playlist-folders',
    asyncHandler(async (req, res) => {
      const body = folderSchema.parse(req.body);
      const exists = db
        .prepare(
          'SELECT id FROM playlist_folders WHERE user_id = ? AND name = ? COLLATE NOCASE',
        )
        .get(req.user!.id, body.name);
      if (exists) badRequest('Folder dengan nama itu sudah ada');
      const result = db
        .prepare(
          'INSERT INTO playlist_folders (user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        )
        .run(req.user!.id, body.name, nowIso(), nowIso());
      res.status(201).json({ id: Number(result.lastInsertRowid), items: list(req.user!.id) });
    }),
  );

  router.patch(
    '/playlist-folders/:id',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id, 'folder id');
      const body = folderSchema.parse(req.body);
      const row = db
        .prepare('SELECT id FROM playlist_folders WHERE id = ? AND user_id = ?')
        .get(id, req.user!.id);
      if (!row) notFound('Folder tidak ditemukan');
      const duplicate = db
        .prepare(
          'SELECT id FROM playlist_folders WHERE user_id = ? AND name = ? COLLATE NOCASE AND id != ?',
        )
        .get(req.user!.id, body.name, id);
      if (duplicate) badRequest('Folder dengan nama itu sudah ada');
      db.prepare('UPDATE playlist_folders SET name = ?, updated_at = ? WHERE id = ?').run(
        body.name,
        nowIso(),
        id,
      );
      res.json({ items: list(req.user!.id) });
    }),
  );

  router.delete(
    '/playlist-folders/:id',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id, 'folder id');
      const result = db
        .prepare('DELETE FROM playlist_folders WHERE id = ? AND user_id = ?')
        .run(id, req.user!.id);
      if (result.changes === 0) notFound('Folder tidak ditemukan');
      res.json({ items: list(req.user!.id) });
    }),
  );

  return router;
}
