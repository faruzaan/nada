import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db';
import { asyncHandler, badRequest, forbidden, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { nowIso } from '../lib/time';
import { getPlaylist, listPlaylists } from '../services/library';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Nama playlist wajib diisi').max(120),
  description: z.string().max(1000).optional().default(''),
  isShared: z.boolean().optional().default(false),
  visibility: z.enum(['private', 'public']).optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  isShared: z.boolean().optional(),
  visibility: z.enum(['private', 'public']).optional(),
});

const addItemsSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1).max(500),
});

const orderSchema = z.object({
  itemIds: z.array(z.number().int().positive()).max(5000),
});

function playlistRow(db: Db, playlistId: number): { owner_id: number | null } | undefined {
  return db.prepare('SELECT owner_id FROM playlists WHERE id = ?').get(playlistId) as
    | { owner_id: number | null }
    | undefined;
}

function assertCanEdit(
  db: Db,
  user: { id: number; role: string },
  playlistId: number,
): void {
  const row = playlistRow(db, playlistId);
  if (!row) notFound('Playlist tidak ditemukan');
  if (user.role !== 'admin' && row.owner_id !== user.id) {
    forbidden('Kamu tidak bisa mengubah playlist ini');
  }
}

function bump(db: Db, playlistId: number): void {
  db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(nowIso(), playlistId);
}

export function createPlaylistsRouter(db: Db): Router {
  const router = Router();

  router.get(
    '/playlists',
    asyncHandler(async (req, res) => {
      res.json({ items: listPlaylists(db, req.user!.id) });
    }),
  );

  router.post(
    '/playlists',
    asyncHandler(async (req, res) => {
      const body = createSchema.parse(req.body);
      const isShared =
        body.visibility !== undefined ? body.visibility === 'public' : body.isShared;
      const result = db
        .prepare(
          `INSERT INTO playlists (owner_id, name, description, is_shared, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          req.user!.id,
          body.name,
          body.description ?? '',
          isShared ? 1 : 0,
          nowIso(),
          nowIso(),
        );
      const playlist = getPlaylist(db, req.user!.id, Number(result.lastInsertRowid));
      res.status(201).json(playlist);
    }),
  );

  router.get(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const playlist = getPlaylist(db, req.user!.id, parseId(req.params.id, 'playlist id'));
      if (!playlist) notFound('Playlist tidak ditemukan');
      res.json(playlist);
    }),
  );

  router.patch(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      assertCanEdit(db, req.user!, playlistId);
      const body = updateSchema.parse(req.body);
      const sets: string[] = [];
      const values: unknown[] = [];
      if (body.name !== undefined) {
        sets.push('name = ?');
        values.push(body.name);
      }
      if (body.description !== undefined) {
        sets.push('description = ?');
        values.push(body.description);
      }
      if (body.visibility !== undefined) {
        sets.push('is_shared = ?');
        values.push(body.visibility === 'public' ? 1 : 0);
      } else if (body.isShared !== undefined) {
        sets.push('is_shared = ?');
        values.push(body.isShared ? 1 : 0);
      }
      if (sets.length > 0) {
        sets.push('updated_at = ?');
        values.push(nowIso(), playlistId);
        db.prepare(`UPDATE playlists SET ${sets.join(', ')} WHERE id = ?`).run(...values);
      }
      res.json(getPlaylist(db, req.user!.id, playlistId));
    }),
  );

  router.delete(
    '/playlists/:id',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      assertCanEdit(db, req.user!, playlistId);
      db.prepare('DELETE FROM playlists WHERE id = ?').run(playlistId);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/playlists/:id/items',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      assertCanEdit(db, req.user!, playlistId);
      const body = addItemsSchema.parse(req.body);
      const uniqueIds = [...new Set(body.trackIds)];
      const placeholders = uniqueIds.map(() => '?').join(', ');
      const existing = db
        .prepare(`SELECT id FROM tracks WHERE id IN (${placeholders})`)
        .all(...uniqueIds) as { id: number }[];
      if (existing.length !== uniqueIds.length) badRequest('Ada track yang tidak ditemukan');
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(position), -1) AS max FROM playlist_items WHERE playlist_id = ?')
        .get(playlistId) as { max: number };
      let position = maxRow.max + 1;
      const insert = db.prepare(
        'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
      );
      const transaction = db.transaction(() => {
        for (const trackId of body.trackIds) {
          insert.run(playlistId, trackId, position, nowIso());
          position += 1;
        }
        bump(db, playlistId);
      });
      transaction();
      res.status(201).json(getPlaylist(db, req.user!.id, playlistId));
    }),
  );

  router.delete(
    '/playlists/:id/items/:itemId',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      const itemId = parseId(req.params.itemId, 'item id');
      assertCanEdit(db, req.user!, playlistId);
      const item = db
        .prepare('SELECT id FROM playlist_items WHERE id = ? AND playlist_id = ?')
        .get(itemId, playlistId);
      if (!item) notFound('Item playlist tidak ditemukan');
      db.transaction(() => {
        db.prepare('DELETE FROM playlist_items WHERE id = ?').run(itemId);
        const remaining = db
          .prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position, id')
          .all(playlistId) as { id: number }[];
        const update = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?');
        remaining.forEach((row, index) => update.run(index, row.id));
        bump(db, playlistId);
      })();
      res.json(getPlaylist(db, req.user!.id, playlistId));
    }),
  );

  router.put(
    '/playlists/:id/order',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      assertCanEdit(db, req.user!, playlistId);
      const body = orderSchema.parse(req.body);
      const rows = db
        .prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position, id')
        .all(playlistId) as { id: number }[];
      const current = new Set(rows.map((row) => row.id));
      if (
        body.itemIds.length !== rows.length ||
        body.itemIds.some((id) => !current.has(id)) ||
        new Set(body.itemIds).size !== body.itemIds.length
      ) {
        badRequest('Urutan item tidak valid');
      }
      const update = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ?');
      db.transaction(() => {
        body.itemIds.forEach((itemId, index) => update.run(index, itemId));
        bump(db, playlistId);
      })();
      res.json(getPlaylist(db, req.user!.id, playlistId));
    }),
  );

  return router;
}
