import { Router } from 'express';
import type { Db } from '../db';
import { asyncHandler, notFound } from '../lib/errors';
import { listPlaylists } from '../services/library';

interface ProfileRow {
  id: number;
  username: string;
  liked_visibility: string;
}

export function createProfilesRouter(db: Db): Router {
  const router = Router();

  router.get(
    '/profiles/:username',
    asyncHandler(async (req, res) => {
      const username = String(req.params.username).trim();
      const row = db
        .prepare('SELECT id, username, liked_visibility FROM users WHERE username = ?')
        .get(username) as ProfileRow | undefined;
      if (!row) notFound('User tidak ditemukan');

      const likedCountRow = db
        .prepare(
          "SELECT COUNT(*) AS count FROM favorites WHERE user_id = ? AND item_type = 'track'",
        )
        .get(row.id) as { count: number };
      const isSelf = row.id === req.user!.id;
      const canViewLiked = isSelf || row.liked_visibility === 'public';

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        user: {
          id: row.id,
          username: row.username,
          likedVisibility: row.liked_visibility === 'public' ? 'public' : 'private',
        },
        playlists: listPlaylists(db, row.id, {
          limit: 100,
          publicOnly: true,
          ownerId: row.id,
        }),
        likedCount: canViewLiked ? likedCountRow.count : 0,
        canViewLiked,
        isSelf,
      });
    }),
  );

  return router;
}
