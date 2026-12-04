import { createHash, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { Role } from '../../shared/types';

export const SESSION_COOKIE = 'nada_session';

export interface SessionUser {
  id: number;
  username: string;
  role: Role;
  mustChangePassword: boolean;
  likedVisibility: 'private' | 'public';
}

interface SessionRow {
  id: string;
  token_hash: string;
  expires_at: string;
  last_seen_at: string;
  user_id: number;
  username: string;
  role: Role;
  must_change_password: number;
  liked_visibility: string;
}

export interface SessionRecord {
  sessionId: string;
  user: SessionUser;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function createSession(
  db: Db,
  userId: number,
  config: AppConfig,
  meta: { userAgent?: string; ip?: string } = {},
): { cookieValue: string; expiresAt: string } {
  const id = randomBytes(16).toString('base64url');
  const secret = randomBytes(32).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    userId,
    hashSecret(secret),
    now.toISOString(),
    expires.toISOString(),
    now.toISOString(),
    meta.userAgent ?? null,
    meta.ip ?? null,
  );
  return { cookieValue: `${id}.${secret}`, expiresAt: expires.toISOString() };
}

export function verifySession(db: Db, cookieValue: string | undefined): SessionRecord | null {
  if (!cookieValue) return null;
  const separator = cookieValue.indexOf('.');
  if (separator <= 0) return null;
  const sessionId = cookieValue.slice(0, separator);
  const secret = cookieValue.slice(separator + 1);
  if (!sessionId || !secret) return null;

  const row = db
    .prepare(
      `SELECT s.id, s.token_hash, s.expires_at, s.last_seen_at,
              u.id AS user_id, u.username, u.role, u.must_change_password, u.liked_visibility
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(sessionId) as SessionRow | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
    return null;
  }
  if (hashSecret(secret) !== row.token_hash) return null;

  const lastSeen = new Date(row.last_seen_at).getTime();
  if (Date.now() - lastSeen > 5 * 60 * 1000) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      sessionId,
    );
  }

  return {
    sessionId,
    user: {
      id: row.user_id,
      username: row.username,
      role: row.role,
      mustChangePassword: Boolean(row.must_change_password),
      likedVisibility: row.liked_visibility === 'public' ? 'public' : 'private',
    },
  };
}

export function deleteSession(db: Db, cookieValue: string | undefined): void {
  if (!cookieValue) return;
  const sessionId = cookieValue.split('.')[0];
  if (sessionId) db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function setSessionCookie(
  res: Response,
  config: AppConfig,
  cookieValue: string,
): void {
  res.cookie(SESSION_COOKIE, cookieValue, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
  });
}
