import { Router } from 'express';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { ensureCoverSize, isCoverSize } from '../scanner/covers';

export function createCoversRouter(db: Db, config: AppConfig): Router {
  const router = Router();

  router.get(
    '/covers/:albumId/:file',
    asyncHandler(async (req, res) => {
      const albumId = parseId(req.params.albumId, 'album id');
      const match = String(req.params.file ?? '').match(/^(\d+)\.webp$/);
      const size = match ? Number(match[1]) : NaN;
      if (!match || !isCoverSize(size)) notFound('Ukuran cover tidak valid');

      const album = db
        .prepare('SELECT cover_hash FROM albums WHERE id = ?')
        .get(albumId) as { cover_hash: string | null } | undefined;
      if (!album?.cover_hash) notFound('Cover tidak tersedia');

      const filePath = await ensureCoverSize(config.coversDir, albumId, album.cover_hash, size);
      if (!filePath) notFound('Cover tidak tersedia');
      res.type('image/webp');
      res.sendFile(
        filePath,
        {
          headers: {
            'Cache-Control': 'private, max-age=31536000, immutable',
          },
        },
        (error) => {
          if (error && !res.headersSent) {
            res.status(404).json({ error: 'not_found', message: 'Cover tidak tersedia' });
          }
        },
      );
    }),
  );

  return router;
}
