import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFound(message = 'Tidak ditemukan'): never {
  throw new HttpError(404, message, 'not_found');
}

export function badRequest(message: string, details?: unknown): never {
  throw new HttpError(400, message, 'bad_request', details);
}

export function unauthorized(message = 'Silakan login terlebih dahulu'): never {
  throw new HttpError(401, message, 'unauthorized');
}

export function forbidden(message = 'Akses ditolak'): never {
  throw new HttpError(403, message, 'forbidden');
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'validasi gagal',
      message: 'Data yang dikirim tidak valid',
      issues: err.issues,
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  req.log?.error({ err }, 'unhandled request error');
  res.status(500).json({
    error: 'internal_error',
    message: 'Terjadi kesalahan di server',
  });
}
