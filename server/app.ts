import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import type { AppConfig } from './config';
import type { Db } from './db';
import { attachUser, requireAdmin, requireAuth } from './auth/middleware';
import { createAuthRouter } from './auth/routes';
import { createAdminRouter } from './routes/admin';
import { createCoversRouter } from './routes/covers';
import { createDevicesRouter } from './routes/devices';
import { createDuplicatesRouter } from './routes/duplicates';
import { createJamRouter } from './routes/jam';
import { createFavoritesRouter } from './routes/favorites';
import { createLibraryRouter } from './routes/library';
import { createPlaybackRouter } from './routes/playback';
import { createPlaylistsRouter } from './routes/playlists';
import { createPlaylistImportRouter } from './routes/playlistImport';
import { createPlaylistFoldersRouter } from './routes/playlistFolders';
import { createProfilesRouter } from './routes/profiles';
import { createRatingsRouter } from './routes/ratings';
import { createStatsRouter } from './routes/stats';
import { createSubsonicRouter } from './routes/subsonic';
import { createUploadsRouter } from './routes/uploads';
import { errorHandler, HttpError } from './lib/errors';
import type { Logger } from './lib/logger';
import { tableCount } from './db';
import { APP_VERSION } from '../shared/version';
import type { LibraryScanner } from './scanner/scanner';
import type { LibraryEnricher } from './scanner/enrichment';
import { DeviceRegistry } from './services/devices';
import { JamRegistry } from './services/jam';

export interface AppDependencies {
  db: Db;
  config: AppConfig;
  logger: Logger;
  scanner: LibraryScanner;
  enricher: LibraryEnricher;
}

export function createApp(deps: AppDependencies): Express {
  const { db, config, logger, scanner, enricher } = deps;
  const devices = new DeviceRegistry(db);
  const jam = new JamRegistry();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      redact: ['req.headers.cookie', 'req.headers.authorization'],
      autoLogging: {
        ignore: (req) => req.url?.startsWith('/api/stream/') || req.url?.startsWith('/api/covers/'),
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: config.isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'blob:'],
              mediaSrc: ["'self'", 'blob:'],
              fontSrc: ["'self'"],
              connectSrc: ["'self'"],
              workerSrc: ["'self'", 'blob:'],
              manifestSrc: ["'self'"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(attachUser(db));

  app.use((req, _res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const origin = req.get('origin');
    if (!origin) {
      next();
      return;
    }
    if (config.allowedOrigins.has(origin)) {
      next();
      return;
    }
    try {
      if (new URL(origin).host === req.get('host')) {
        next();
        return;
      }
    } catch {
      // fall through
    }
    next(new HttpError(403, 'Origin tidak diizinkan', 'forbidden'));
  });

  app.get('/api/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: APP_VERSION,
      tracks: tableCount(db, 'tracks'),
      albums: tableCount(db, 'albums'),
      artists: tableCount(db, 'artists'),
      scan: scanner.statusSnapshot(),
    });
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use(createSubsonicRouter(db, config, scanner));

  const api = express.Router();
  api.use(requireAuth);
  api.use(createLibraryRouter(db, config));
  api.use(createCoversRouter(db, config));
  api.use(createPlaybackRouter(db, config));
  api.use(createFavoritesRouter(db));
  api.use(createPlaylistsRouter(db));
  api.use(createPlaylistImportRouter(db));
  api.use(createPlaylistFoldersRouter(db));
  api.use(createProfilesRouter(db));
  api.use(createRatingsRouter(db));
  api.use(createStatsRouter(db));
  api.use(createDevicesRouter(devices));
  api.use(createJamRouter(jam));
  api.use('/admin', requireAdmin, createAdminRouter(db, config, scanner, enricher));
  api.use('/admin', requireAdmin, createUploadsRouter(db, config, scanner));
  api.use('/admin', requireAdmin, createDuplicatesRouter(db, config, scanner));
  api.use((_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Endpoint tidak ditemukan' });
  });

  // One-time client reset: clears service worker registrations and cached
  // assets so a new favicon/app icon is picked up immediately after a release.
  // Served outside the SPA navigation fallback so the old service worker cannot
  // answer it from cache.
  app.get('/api/reset-client', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(`<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reset Nada</title>
<style>body{font-family:system-ui,sans-serif;background:#07070b;color:#f4f1ea;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:28rem;padding:2rem;text-align:center}small{color:#9a958c}a{color:#a78bfa}</style>
</head><body><main><h1>Menyegarkan Nada…</h1><p>Menghapus cache dan service worker lama.</p><small>Kalau tidak berpindah otomatis, buka <a href="/">beranda</a>.</small></main>
<script src="/reset-client.js"></script></body></html>`);
  });

  app.get('/reset', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, '/api/reset-client');
  });

  app.use('/api', api);
  const webDist = config.webDist;
  if (fs.existsSync(webDist)) {
    app.use(
      express.static(webDist, {
        index: false,
        setHeaders: (res, filePath) => {
          const extension = path.extname(filePath);
          const base = path.basename(filePath);
          // Never let the service worker or manifest get pinned by HTTP
          // caches: otherwise a deployed update can wait forever behind an old
          // sw.js that is still marked immutable.
          if (
            extension === '.html' ||
            extension === '.webmanifest' ||
            extension === '.ico' ||
            base.startsWith('favicon') ||
            base.startsWith('nada-icon') ||
            base.startsWith('nada-n') ||
            base.startsWith('nada-serif') ||
            base.startsWith('nada-mark') ||
            base.startsWith('apple-touch-icon') ||
            base === 'reset-client.js' ||
            base === 'sw.js' ||
            /^sw-[^/]+\.js$/.test(base) ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
            return;
          }
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
