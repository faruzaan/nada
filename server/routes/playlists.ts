import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db';
import { asyncHandler, badRequest, forbidden, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { nowIso } from '../lib/time';
import { getPlaylist, listPlaylists } from '../services/library';
import { syncAutoPlaylists } from '../services/autoPlaylists';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Nama playlist wajib diisi').max(120),
  description: z.string().max(1000).optional().default(''),
  isShared: z.boolean().optional().default(false),
  visibility: z.enum(['private', 'public']).optional(),
  folderId: z.number().int().positive().nullable().optional(),
  autoAdd: z.boolean().optional().default(true),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  isShared: z.boolean().optional(),
  visibility: z.enum(['private', 'public']).optional(),
  folderId: z.number().int().positive().nullable().optional(),
  autoAdd: z.boolean().optional(),
});

const addItemsSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1).max(500),
});

const orderSchema = z.object({
  itemIds: z.array(z.number().int().positive()).max(5000),
});

const memberAddSchema = z.object({
  username: z.string().trim().min(1).max(80),
  role: z.enum(['viewer', 'editor']).default('editor'),
});

const memberRoleSchema = z.object({
  role: z.enum(['viewer', 'editor']),
});

interface PlaylistAccessRow {
  owner_id: number | null;
  member_role: string | null;
}

function playlistAccess(db: Db, userId: number, playlistId: number): PlaylistAccessRow | undefined {
  return db
    .prepare(
      `SELECT p.owner_id,
         (SELECT pm.role FROM playlist_members pm WHERE pm.playlist_id = p.id AND pm.user_id = ?) AS member_role
       FROM playlists p WHERE p.id = ?`,
    )
    .get(userId, playlistId) as PlaylistAccessRow | undefined;
}

function assertCanEdit(
  db: Db,
  user: { id: number; role: string },
  playlistId: number,
): void {
  const row = playlistAccess(db, user.id, playlistId);
  if (!row) notFound('Playlist tidak ditemukan');
  const allowed =
    user.role === 'admin' || row.owner_id === user.id || row.member_role === 'editor';
  if (!allowed) forbidden('Kamu tidak bisa mengubah playlist ini');
}

function assertCanView(db: Db, user: { id: number; role: string }, playlistId: number): PlaylistAccessRow {
  const row = playlistAccess(db, user.id, playlistId);
  if (!row) notFound('Playlist tidak ditemukan');
  const allowed = user.role === 'admin' || row.owner_id === user.id || row.member_role !== null;
  if (!allowed) forbidden('Playlist ini privat');
  return row;
}

function assertOwner(db: Db, user: { id: number; role: string }, playlistId: number): PlaylistAccessRow {
  const row = playlistAccess(db, user.id, playlistId);
  if (!row) notFound('Playlist tidak ditemukan');
  if (user.role !== 'admin' && row.owner_id !== user.id) {
    forbidden('Hanya owner playlist yang bisa mengelola kolaborator');
  }
  return row;
}

function memberItems(db: Db, playlistId: number, ownerId: number | null) {
  const owner = ownerId
    ? (db.prepare('SELECT id, username FROM users WHERE id = ?').get(ownerId) as
        | { id: number; username: string }
        | undefined)
    : undefined;
  const rows = db
    .prepare(
      `SELECT pm.user_id AS userId, u.username, pm.role, pm.created_at AS createdAt
       FROM playlist_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.playlist_id = ?
       ORDER BY u.username COLLATE NOCASE`,
    )
    .all(playlistId) as { userId: number; username: string; role: string; createdAt: string }[];
  return [
    ...(owner
      ? [{ userId: owner.id, username: owner.username, role: 'owner', createdAt: null }]
      : []),
    ...rows,
  ];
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
      let folderId: number | null = null;
      if (body.folderId) {
        const folder = db
          .prepare('SELECT id FROM playlist_folders WHERE id = ? AND user_id = ?')
          .get(body.folderId, req.user!.id);
        if (!folder) badRequest('Folder tidak ditemukan');
        folderId = body.folderId;
      }
      const result = db
        .prepare(
          `INSERT INTO playlists (owner_id, name, description, is_shared, auto_add, folder_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          req.user!.id,
          body.name,
          body.description ?? '',
          isShared ? 1 : 0,
          body.autoAdd ? 1 : 0,
          folderId,
          nowIso(),
          nowIso(),
        );
      const playlistId = Number(result.lastInsertRowid);
      syncAutoPlaylists(db, playlistId);
      const playlist = getPlaylist(db, req.user!.id, playlistId);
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

  router.get(
    '/playlists/:id/members',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      const access = assertCanView(db, req.user!, playlistId);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: memberItems(db, playlistId, access.owner_id) });
    }),
  );

  router.post(
    '/playlists/:id/members',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      const access = assertOwner(db, req.user!, playlistId);
      const body = memberAddSchema.parse(req.body);
      const target = db
        .prepare('SELECT id, username FROM users WHERE username = ?')
        .get(body.username) as { id: number; username: string } | undefined;
      if (!target) notFound('User tidak ditemukan');
      if (target.id === access.owner_id) badRequest('Owner sudah punya akses penuh');
      db.prepare(
        `INSERT INTO playlist_members (playlist_id, user_id, role, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(playlist_id, user_id) DO UPDATE SET role = excluded.role`,
      ).run(playlistId, target.id, body.role, nowIso());
      bump(db, playlistId);
      res.status(201).json({ items: memberItems(db, playlistId, access.owner_id) });
    }),
  );

  router.patch(
    '/playlists/:id/members/:userId',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      const targetId = parseId(req.params.userId, 'user id');
      const access = assertOwner(db, req.user!, playlistId);
      const body = memberRoleSchema.parse(req.body);
      const result = db
        .prepare('UPDATE playlist_members SET role = ? WHERE playlist_id = ? AND user_id = ?')
        .run(body.role, playlistId, targetId);
      if (result.changes === 0) notFound('Kolaborator tidak ditemukan');
      bump(db, playlistId);
      res.json({ items: memberItems(db, playlistId, access.owner_id) });
    }),
  );

  router.delete(
    '/playlists/:id/members/:userId',
    asyncHandler(async (req, res) => {
      const playlistId = parseId(req.params.id, 'playlist id');
      const targetId = parseId(req.params.userId, 'user id');
      const access = assertOwner(db, req.user!, playlistId);
      const result = db
        .prepare('DELETE FROM playlist_members WHERE playlist_id = ? AND user_id = ?')
        .run(playlistId, targetId);
      if (result.changes === 0) notFound('Kolaborator tidak ditemukan');
      bump(db, playlistId);
      res.json({ items: memberItems(db, playlistId, access.owner_id) });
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
      if (body.folderId !== undefined) {
        if (body.folderId !== null) {
          const folder = db
            .prepare('SELECT id FROM playlist_folders WHERE id = ? AND user_id = ?')
            .get(body.folderId, req.user!.id);
          if (!folder) badRequest('Folder tidak ditemukan');
        }
        sets.push('folder_id = ?');
        values.push(body.folderId);
      }
      if (body.autoAdd !== undefined) {
        sets.push('auto_add = ?');
        values.push(body.autoAdd ? 1 : 0);
      }
      if (sets.length > 0) {
        sets.push('updated_at = ?');
        values.push(nowIso(), playlistId);
        db.prepare(`UPDATE playlists SET ${sets.join(', ')} WHERE id = ?`).run(...values);
      }
      if (body.name !== undefined || body.autoAdd === true) {
        syncAutoPlaylists(db, playlistId);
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
