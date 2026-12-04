import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db';
import { asyncHandler, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { nowIso } from '../lib/time';

const ratingSchema = z.object({
  rating: z.number().int().min(0).max(5),
});

export function createRatingsRouter(db: Db): Router {
  const router = Router();

  router.put(
    '/ratings/track/:id',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.id, 'track id');
      const body = ratingSchema.parse(req.body);
      const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackId);
      if (!track) notFound('Track tidak ditemukan');
      if (body.rating === 0) {
        db.prepare('DELETE FROM track_ratings WHERE user_id = ? AND track_id = ?').run(
          req.user!.id,
          trackId,
        );
      } else {
        db.prepare(
          `INSERT INTO track_ratings (user_id, track_id, rating, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, track_id) DO UPDATE SET
             rating = excluded.rating,
             updated_at = excluded.updated_at`,
        ).run(req.user!.id, trackId, body.rating, nowIso(), nowIso());
      }
      res.json({ rating: body.rating });
    }),
  );

  return router;
}
