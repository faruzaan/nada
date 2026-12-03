import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { AdminStats } from '../../shared/types';
import { asyncHandler, badRequest, forbidden, notFound } from '../lib/errors';
import { parseId } from '../lib/ids';
import { hashPassword, generateTempPassword } from '../auth/passwords';
import type { LibraryScanner } from '../scanner/scanner';
import type { LibraryEnricher } from '../scanner/enrichment';
import { tableCount } from '../db';

async function directorySize(directory: string): Promise<number> {
  try {
    let total = 0;
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) total += await directorySize(full);
      else if (entry.isFile()) {
        try {
          total += (await fs.stat(full)).size;
        } catch {
          // ignore races
        }
      }
    }
    return total;
  } catch {
    return 0;
  }
}

const createUserSchema = z.object({
  username: z.string().trim().min(2).max(80),
  password: z.string().min(8, 'Password minimal 8 karakter').max(200),
  role: z.enum(['admin', 'user']).default('user'),
});

const updateUserSchema = z.object({
  role: z.enum(['admin', 'user']),
});

const resetPasswordSchema = z.object({
  password: z.string().min(8).max(200).optional(),
});

export function createAdminRouter(
  db: Db,
  config: AppConfig,
  scanner: LibraryScanner,
  enricher: LibraryEnricher,
): Router {
  const router = Router();

  router.get(
    '/stats',
    asyncHandler(async (_req, res) => {
      let dbBytes = 0;
      for (const suffix of ['', '-wal', '-shm']) {
        try {
          dbBytes += (await fs.stat(`${config.dbPath}${suffix}`)).size;
        } catch {
          // ignore
        }
      }
      const stats: AdminStats = {
        tracks: tableCount(db, 'tracks'),
        albums: tableCount(db, 'albums'),
        artists: tableCount(db, 'artists'),
        playlists: tableCount(db, 'playlists'),
        users: tableCount(db, 'users'),
        coversBytes: await directorySize(config.coversDir),
        dbBytes,
        scan: scanner.statusSnapshot(),
        enrichment: enricher.statusSnapshot(),
      };
      res.json(stats);
    }),
  );

  router.post(
    '/scan',
    asyncHandler(async (_req, res) => {
      void scanner.scan('manual').catch(() => undefined);
      res.status(202).json(scanner.statusSnapshot());
    }),
  );

  router.get(
    '/scan/status',
    asyncHandler(async (_req, res) => {
      res.json(scanner.statusSnapshot());
    }),
  );

  router.post(
    '/enrich',
    asyncHandler(async (_req, res) => {
      void enricher.enrich().catch(() => undefined);
      res.status(202).json(enricher.statusSnapshot());
    }),
  );

  router.get(
    '/enrich/status',
    asyncHandler(async (_req, res) => {
      res.json(enricher.statusSnapshot());
    }),
  );

  router.get(
    '/users',
    asyncHandler(async (_req, res) => {
      const rows = db
        .prepare(
          `SELECT id, username, role, must_change_password AS mustChangePassword,
             created_at AS createdAt, last_login_at AS lastLoginAt FROM users ORDER BY id`,
        )
        .all();
      res.json({ items: rows });
    }),
  );

  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const body = createUserSchema.parse(req.body);
      const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(body.username);
      if (exists) badRequest('Username sudah dipakai');
      const passwordHash = await hashPassword(body.password);
      const result = db
        .prepare(
          `INSERT INTO users (username, password_hash, role, must_change_password, created_at)
           VALUES (?, ?, ?, 1, ?)`,
        )
        .run(body.username, passwordHash, body.role, new Date().toISOString());
      res.status(201).json({ id: Number(result.lastInsertRowid), username: body.username });
    }),
  );

  router.patch(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const userId = parseId(req.params.id, 'user id');
      const body = updateUserSchema.parse(req.body);
      const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(userId) as
        | { id: number; role: string }
        | undefined;
      if (!user) notFound('User tidak ditemukan');
      if (user.role === 'admin' && body.role !== 'admin') {
        const admins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as {
          count: number;
        };
        if (admins.count <= 1) badRequest('Tidak bisa menurunkan admin terakhir');
      }
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, userId);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/users/:id/reset-password',
    asyncHandler(async (req, res) => {
      const userId = parseId(req.params.id, 'user id');
      const body = resetPasswordSchema.parse(req.body);
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
      if (!user) notFound('User tidak ditemukan');
      const password = body.password ?? generateTempPassword();
      const passwordHash = await hashPassword(password);
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(
          passwordHash,
          userId,
        );
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      })();
      res.json({ password });
    }),
  );

  router.delete(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const userId = parseId(req.params.id, 'user id');
      if (userId === req.user!.id) forbidden('Tidak bisa menghapus akun sendiri');
      const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(userId) as
        | { id: number; role: string }
        | undefined;
      if (!user) notFound('User tidak ditemukan');
      if (user.role === 'admin') {
        const admins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as {
          count: number;
        };
        if (admins.count <= 1) badRequest('Tidak bisa menghapus admin terakhir');
      }
      db.transaction(() => {
        // Keep the user's playlists usable for everyone else instead of
        // leaving private playlists orphaned.
        db.prepare('UPDATE playlists SET owner_id = NULL, is_shared = 1 WHERE owner_id = ?').run(
          userId,
        );
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      })();
      res.json({ ok: true });
    }),
  );

  return router;
}
