import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { parseFile } from 'music-metadata';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler, badRequest, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { normalizeWhitespace } from '../lib/text';
import { nowIso } from '../lib/time';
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

const execFileAsync = promisify(execFile);

interface UploadFile {
  id: number;
  originalName: string;
  filePath: string;
  fileSize: number;
  createdAt: string;
  trackId: number | null;
  title: string;
  artistName: string | null;
  albumTitle: string | null;
}

interface AlbumMatchRow {
  title: string;
  albumArtist: string;
  folderPath: string;
}

function safeSegment(value: string, fallback: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

function uniquePath(directory: string, title: string, ext: string): { name: string; path: string } {
  let name = `${title}${ext}`;
  let target = path.join(directory, name);
  let suffix = 1;
  while (fs.existsSync(target)) {
    name = `${title} (${suffix})${ext}`;
    target = path.join(directory, name);
    suffix += 1;
  }
  return { name, path: target };
}

function existingArtistName(db: Db, artist: string): string {
  const row = db
    .prepare('SELECT name FROM artists WHERE name = ? COLLATE NOCASE LIMIT 1')
    .get(artist) as { name: string } | undefined;
  return row?.name ?? artist;
}

function existingAlbum(db: Db, album: string, albumArtist: string): AlbumMatchRow | null {
  const row = db
    .prepare(
      `SELECT al.title, al.album_artist_name AS albumArtist, al.folder_path AS folderPath
       FROM albums al
       WHERE al.title = ? COLLATE NOCASE AND al.album_artist_name = ? COLLATE NOCASE
       ORDER BY al.id LIMIT 1`,
    )
    .get(album, albumArtist) as AlbumMatchRow | undefined;
  return row ?? null;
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

  async function listUploads(): Promise<UploadFile[]> {
    const rows = db
      .prepare(
        `SELECT up.id, up.original_name AS originalName, up.file_path AS filePath,
           up.size AS fileSize, up.created_at AS createdAt,
           t.id AS trackId, t.title, t.artist_name AS artistName, al.title AS albumTitle
         FROM uploads up
         LEFT JOIN tracks t ON t.file_path = up.file_path
         LEFT JOIN albums al ON al.id = t.album_id
         ORDER BY up.created_at DESC`,
      )
      .all() as {
      id: number;
      originalName: string;
      filePath: string;
      fileSize: number;
      createdAt: string;
      trackId: number | null;
      title: string | null;
      artistName: string | null;
      albumTitle: string | null;
    }[];
    return rows.map((row) => ({
      ...row,
      title: row.title ?? path.basename(row.originalName, path.extname(row.originalName)),
    }));
  }

  router.get(
    '/uploads',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: await listUploads() });
    }),
  );

  router.post(
    '/uploads',
    upload.array('files', 20),
    asyncHandler(async (req, res) => {
      const files = (req.files ?? []) as Express.Multer.File[];
      if (files.length === 0) badRequest('Tidak ada file yang diunggah');
      const uploaded: { id: number; name: string; filePath: string; size: number; title: string; artist: string; album: string }[] = [];

      try {
        for (const file of files) {
          const ext = path.extname(file.originalname).toLowerCase();
          const originalBase = path.basename(file.originalname, ext);
          let parsed: Awaited<ReturnType<typeof parseFile>> | null = null;
          try {
            parsed = await parseFile(file.path, { duration: false });
          } catch {
            // keep going without tags
          }

          const common = parsed?.common;
          const title =
            normalizeWhitespace(common?.title ?? '') ||
            normalizeWhitespace(originalBase) ||
            'Untitled';
          let artist =
            normalizeWhitespace(common?.artist ?? '') ||
            normalizeWhitespace(common?.albumArtist ?? '') ||
            normalizeWhitespace(common?.albumArtists?.[0] ?? '') ||
            'Unknown Artist';
          let albumArtist =
            normalizeWhitespace(common?.albumArtist ?? '') ||
            normalizeWhitespace(common?.albumArtists?.[0] ?? '') ||
            artist;
          let album = normalizeWhitespace(common?.album ?? '') || 'Singles';
          const trackNo = common?.trackNumber ?? null;

          artist = existingArtistName(db, artist);
          const matched = existingAlbum(db, album, albumArtist);
          let destinationFolder: string;
          if (matched) {
            album = matched.title;
            albumArtist = matched.albumArtist;
            destinationFolder = path.join(config.musicDir, matched.folderPath);
          } else {
            destinationFolder = path.join(
              config.musicDir,
              safeSegment(albumArtist, 'Unknown Artist'),
              safeSegment(album, 'Singles'),
            );
          }
          await fs.promises.mkdir(destinationFolder, { recursive: true });

          const safeTitle = safeSegment(title, 'Untitled');
          const target = uniquePath(destinationFolder, safeTitle, ext);

          const output = path.join(tempDir, `${randomBytes(8).toString('hex')}${ext}`);
          const args = [
            '-y',
            '-i',
            file.path,
            '-map',
            '0',
            '-c',
            'copy',
            '-map_metadata',
            '0',
            '-metadata',
            `title=${title}`,
            '-metadata',
            `artist=${artist}`,
            '-metadata',
            `album_artist=${albumArtist}`,
            '-metadata',
            `album=${album}`,
          ];
          if (trackNo) args.push('-metadata', `track=${trackNo}`);
          args.push(output);

          let source = file.path;
          try {
            await execFileAsync('ffmpeg', args, { timeout: 5 * 60 * 1000 });
            source = output;
          } catch {
            await fs.promises.unlink(output).catch(() => undefined);
            // fall back to the original file if ffmpeg cannot rewrite tags
          }

          try {
            await fs.promises.rename(source, target.path);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EXDEV') {
              await fs.promises.unlink(source).catch(() => undefined);
              throw error;
            }
            await fs.promises.copyFile(source, target.path);
          }
          await fs.promises.unlink(source).catch(() => undefined);
          if (source !== file.path) {
            await fs.promises.unlink(file.path).catch(() => undefined);
          }

          const relative = path.relative(config.musicDir, target.path).split(path.sep).join('/');
          const insert = db
            .prepare(
              `INSERT INTO uploads (user_id, file_path, original_name, size, created_at)
               VALUES (?, ?, ?, ?, ?)`,
            )
            .run(req.user!.id, relative, file.originalname, file.size, nowIso());
          uploaded.push({
            id: Number(insert.lastInsertRowid),
            name: target.name,
            filePath: relative,
            size: file.size,
            title,
            artist,
            album,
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
      const uploadId = parseId(req.params.id, 'upload id');
      const row = db
        .prepare('SELECT file_path FROM uploads WHERE id = ?')
        .get(uploadId) as { file_path: string } | undefined;
      if (!row) notFound('File upload tidak ditemukan');
      const absolute = path.resolve(config.musicDir, row.file_path);
      const root = path.resolve(config.musicDir);
      if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
        badRequest('Path file tidak valid');
      }
      await fs.promises.unlink(absolute).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      db.transaction(() => {
        db.prepare('DELETE FROM tracks WHERE file_path = ?').run(row.file_path);
        db.prepare('DELETE FROM uploads WHERE id = ?').run(uploadId);
      })();
      void scanner.scan('upload').catch(() => undefined);
      res.json({ ok: true });
    }),
  );

  return router;
}
