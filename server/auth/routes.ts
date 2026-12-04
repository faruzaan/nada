import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { Role, User } from '../../shared/types';
import { asyncHandler, unauthorized } from '../lib/errors';
import { hashPassword, verifyPassword } from './passwords';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  SESSION_COOKIE,
  setSessionCookie,
} from './sessions';
import { requireAuth } from './middleware';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: Role;
  must_change_password: number;
  liked_visibility: string;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
    likedVisibility: row.liked_visibility === 'public' ? 'public' : 'private',
  };
}

const loginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(200),
});

const privacySchema = z.object({
  likedVisibility: z.enum(['private', 'public']),
});

export function createAuthRouter(db: Db, config: AppConfig): Router {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'rate_limited',
      message: 'Terlalu banyak percobaan login. Coba lagi dalam beberapa menit.',
    },
  });

  router.post(
    '/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const body = loginSchema.parse(req.body);
      const row = db
        .prepare(
          'SELECT id, username, password_hash, role, must_change_password, liked_visibility FROM users WHERE username = ?',
        )
        .get(body.username) as UserRow | undefined;

      if (!row || !(await verifyPassword(body.password, row.password_hash))) {
        throw unauthorized('Username atau password salah');
      }

      const session = createSession(db, row.id, config, {
        userAgent: req.get('user-agent'),
        ip: req.ip,
      });
      setSessionCookie(res, config, session.cookieValue);
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        row.id,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ user: toUser(row) });
    }),
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ user: req.user });
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      deleteSession(db, req.cookies?.[SESSION_COOKIE]);
      clearSessionCookie(res, config);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/change-password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = changePasswordSchema.parse(req.body);
      const row = db
        .prepare('SELECT id, password_hash FROM users WHERE id = ?')
        .get(req.user!.id) as { id: number; password_hash: string } | undefined;
      if (!row) throw unauthorized();
      if (!(await verifyPassword(body.currentPassword, row.password_hash))) {
        throw unauthorized('Password saat ini salah');
      }

      const passwordHash = await hashPassword(body.newPassword);
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(
          passwordHash,
          req.user!.id,
        );
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(
          req.user!.id,
          req.sessionId ?? '',
        );
      })();

      res.json({ ok: true });
    }),
  );

  router.patch(
    '/privacy',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = privacySchema.parse(req.body);
      db.prepare('UPDATE users SET liked_visibility = ? WHERE id = ?').run(
        body.likedVisibility,
        req.user!.id,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        user: {
          ...req.user!,
          likedVisibility: body.likedVisibility,
        },
      });
    }),
  );

  router.get(
    '/subsonic-key',
    requireAuth,
    asyncHandler(async (req, res) => {
      const row = db
        .prepare('SELECT subsonic_api_key AS apiKey FROM users WHERE id = ?')
        .get(req.user!.id) as { apiKey: string | null } | undefined;
      res.setHeader('Cache-Control', 'no-store');
      res.json({ apiKey: row?.apiKey ?? null });
    }),
  );

  router.post(
    '/subsonic-key',
    requireAuth,
    asyncHandler(async (req, res) => {
      const apiKey = randomBytes(24).toString('base64url');
      db.prepare('UPDATE users SET subsonic_api_key = ? WHERE id = ?').run(
        apiKey,
        req.user!.id,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ apiKey });
    }),
  );

  router.delete(
    '/subsonic-key',
    requireAuth,
    asyncHandler(async (req, res) => {
      db.prepare('UPDATE users SET subsonic_api_key = NULL WHERE id = ?').run(req.user!.id);
      res.json({ ok: true });
    }),
  );

  return router;
}
