import { Router } from 'express';
import type { Db } from '../db';
import type { AlbumSummary, Track } from '../../shared/types';
import { asyncHandler, badRequest, forbidden, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { getAlbum, getTracksByIds } from '../services/library';

const TYPES = new Set(['track', 'album', 'artist']);

export function createFavoritesRouter(db: Db): Router {
  const router = Router();

  router.get(
    '/favorites/ids',
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare('SELECT item_type, item_id FROM favorites WHERE user_id = ?')
        .all(req.user!.id) as { item_type: string; item_id: number }[];
      const result = { tracks: [] as number[], albums: [] as number[], artists: [] as number[] };
      for (const row of rows) {
        if (row.item_type === 'track') result.tracks.push(row.item_id);
        if (row.item_type === 'album') result.albums.push(row.item_id);
        if (row.item_type === 'artist') result.artists.push(row.item_id);
      }
      res.json(result);
    }),
  );

  router.get(
    '/favorites/tracks',
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare(
          `SELECT item_id FROM favorites WHERE user_id = ? AND item_type = 'track'
           ORDER BY created_at DESC`,
        )
        .all(req.user!.id) as { item_id: number }[];
      res.json({ items: getTracksByIds(db, req.user!.id, rows.map((row) => row.item_id)) });
    }),
  );

  router.get(
    '/favorites/albums',
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare(
          `SELECT item_id FROM favorites WHERE user_id = ? AND item_type = 'album'
           ORDER BY created_at DESC`,
        )
        .all(req.user!.id) as { item_id: number }[];
      const items: AlbumSummary[] = [];
      for (const row of rows) {
        const album = getAlbum(db, req.user!.id, row.item_id);
        if (album) items.push(album);
      }
      res.json({ items });
    }),
  );

  router.put(
    '/favorites/:type/:id',
    asyncHandler(async (req, res) => {
      const type = String(req.params.type);
      if (!TYPES.has(type)) badRequest('Tipe favorit tidak valid');
      const id = parseId(req.params.id, 'item id');
      const table = type === 'track' ? 'tracks' : type === 'album' ? 'albums' : 'artists';
      const exists = db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id);
      if (!exists) notFound('Item tidak ditemukan');
      db.prepare(
        `INSERT INTO favorites (user_id, item_type, item_id, created_at)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      ).run(req.user!.id, type, id, new Date().toISOString());
      res.json({ isFavorite: true });
    }),
  );

  router.delete(
    '/favorites/:type/:id',
    asyncHandler(async (req, res) => {
      const type = String(req.params.type);
      if (!TYPES.has(type)) badRequest('Tipe favorit tidak valid');
      const id = parseId(req.params.id, 'item id');
      db.prepare('DELETE FROM favorites WHERE user_id = ? AND item_type = ? AND item_id = ?').run(
        req.user!.id,
        type,
        id,
      );
      res.json({ isFavorite: false });
    }),
  );

  router.get(
    '/favorites/liked-tracks',
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare(
          `SELECT item_id FROM favorites WHERE user_id = ? AND item_type = 'track'
           ORDER BY created_at DESC`,
        )
        .all(req.user!.id) as { item_id: number }[];
      res.json({ items: getTracksByIds(db, req.user!.id, rows.map((row) => row.item_id)) as Track[] });
    }),
  );

  router.get(
    '/favorites/public',
    asyncHandler(async (req, res) => {
      const rows = db
        .prepare(
          `SELECT u.id AS userId, u.username, COUNT(f.item_id) AS trackCount
           FROM users u
           JOIN favorites f ON f.user_id = u.id AND f.item_type = 'track'
           WHERE u.liked_visibility = 'public' AND u.id != ?
           GROUP BY u.id
           ORDER BY u.username COLLATE NOCASE`,
        )
        .all(req.user!.id) as { userId: number; username: string; trackCount: number }[];
      res.json({ items: rows });
    }),
  );

  router.get(
    '/favorites/users/:id/tracks',
    asyncHandler(async (req, res) => {
      const targetId = parseId(req.params.id, 'user id');
      const target = db
        .prepare('SELECT id, username, liked_visibility FROM users WHERE id = ?')
        .get(targetId) as
        | { id: number; username: string; liked_visibility: string }
        | undefined;
      if (!target) notFound('User tidak ditemukan');
      const canView =
        target.id === req.user!.id || target.liked_visibility === 'public';
      if (!canView) forbidden('Liked Songs user ini privat');
      const rows = db
        .prepare(
          `SELECT item_id FROM favorites WHERE user_id = ? AND item_type = 'track'
           ORDER BY created_at DESC`,
        )
        .all(targetId) as { item_id: number }[];
      res.json({
        user: {
          id: target.id,
          username: target.username,
          likedVisibility: target.liked_visibility === 'public' ? 'public' : 'private',
        },
        items: getTracksByIds(db, req.user!.id, rows.map((row) => row.item_id)) as Track[],
      });
    }),
  );

  return router;
}
