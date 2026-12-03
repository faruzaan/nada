import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { SESSION_COOKIE, verifySession } from './sessions';
import { forbidden, unauthorized } from '../lib/errors';

export interface AuthContext {
  db: Db;
  config: AppConfig;
}

export function attachUser(db: Db) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const session = verifySession(db, req.cookies?.[SESSION_COOKIE]);
    if (session) {
      req.user = session.user;
      req.sessionId = session.sessionId;
    }
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  if (req.user.role !== 'admin') {
    next(forbidden('Hanya admin yang bisa melakukan ini'));
    return;
  }
  next();
}
