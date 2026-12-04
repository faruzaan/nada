import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler, badRequest, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import type { LibraryScanner } from '../scanner/scanner';

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.flac',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
  '.wav',
  '.aiff',
  '.aif',
  '.wma',
  '.alac',
]);

interface UploadRow {
  id: number;
  title: string;
  artistName: string;
  albumTitle: string;
  filePath: string;
  fileSize: number;
  addedAt: string;
}

export function createUploadsRouter(
  db: Db,
  config: AppConfig,
  scanner: LibraryScanner,
): Router {
  const router = Router();
  const tempDir = path.join(config.dataDir, 'uploads-tmp');
  fs.mkdirSync(tempDir, { recursive: true });

  const upload = multer({
    dest: tempDir,
    limits: { fileSize: 512 * 1024 * 1024, files: 20 },
    fileFilter: (_req, file, callback) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) {
        callback(new Error(`Tipe file tidak didukung: ${file.originalname}`));
        return;
      }
      callback(null, true);
    },
  });

  router.get(
    '/uploads',
    asyncHandler(async (_req, res) => {
      const rows = db
        .prepare(
          `SELECT t.id, t.title, t.artist_name AS artistName, al.title AS albumTitle,
             t.file_path AS filePath, t.file_size AS fileSize, t.added_at AS addedAt
           FROM tracks t
           JOIN albums al ON al.id = t.album_id
           WHERE t.file_path LIKE 'Nada Uploads/%'
           ORDER BY t.added_at DESC`,
        )
        .all() as UploadRow[];
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: rows });
    }),
  );

  router.post(
    '/uploads',
    upload.array('files', 20),
    asyncHandler(async (req, res) => {
      const files = (req.files ?? []) as Express.Multer.File[];
      if (files.length === 0) badRequest('Tidak ada file yang diunggah');
      const destination = path.join(config.musicDir, 'Nada Uploads');
      await fs.promises.mkdir(destination, { recursive: true });
      const uploaded: { name: string; filePath: string; size: number }[] = [];

      try {
        for (const file of files) {
          const ext = path.extname(file.originalname).toLowerCase();
          const base =
            path
              .basename(file.originalname, ext)
              .replace(/[^\p{L}\p{N} .()_-]+/gu, '_')
              .trim()
              .slice(0, 100) || 'track';
          let targetName = `${base}${ext}`;
          let target = path.join(destination, targetName);
          let suffix = 1;
          while (fs.existsSync(target)) {
            targetName = `${base} (${suffix})${ext}`;
            target = path.join(destination, targetName);
            suffix += 1;
          }
          try {
            await fs.promises.rename(file.path, target);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
            await fs.promises.copyFile(file.path, target);
            await fs.promises.unlink(file.path).catch(() => undefined);
          }
          uploaded.push({
            name: targetName,
            filePath: `Nada Uploads/${targetName}`,
            size: file.size,
          });
        }
      } catch (error) {
        await Promise.all(files.map((file) => fs.promises.unlink(file.path).catch(() => undefined)));
        throw error;
      }

      void scanner.scan('upload').catch(() => undefined);
      res.status(201).json({ uploaded });
    }),
  );

  router.delete(
    '/uploads/:id',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.id, 'track id');
      const row = db
        .prepare('SELECT file_path FROM tracks WHERE id = ?')
        .get(trackId) as { file_path: string } | undefined;
      if (!row) notFound('Track tidak ditemukan');
      if (!row.file_path.startsWith('Nada Uploads/')) {
        badRequest('Hanya file hasil upload yang bisa dihapus dari sini');
      }
      const uploadRoot = path.resolve(config.musicDir, 'Nada Uploads');
      const absolute = path.resolve(config.musicDir, row.file_path);
      if (!absolute.startsWith(`${uploadRoot}${path.sep}`) && absolute !== uploadRoot) {
        badRequest('Path file tidak valid');
      }
      await fs.promises.unlink(absolute).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      db.prepare('DELETE FROM tracks WHERE id = ?').run(trackId);
      void scanner.scan('upload').catch(() => undefined);
      res.json({ ok: true });
    }),
  );

  return router;
}
