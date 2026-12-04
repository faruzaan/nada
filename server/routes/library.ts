import path from 'node:path';
import { Router } from 'express';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import { asyncHandler, notFound } from '../lib/errors';
import { parseId, parseLimit, parseOffset } from '../lib/ids';
import { readLrcFile } from '../scanner/lyrics';
import {
  getAlbumDetail,
  getArtist,
  getHome,
  getRadio,
  getTrack,
  listAlbums,
  listArtists,
  listTracks,
  search,
} from '../services/library';

export function createLibraryRouter(db: Db, config: AppConfig): Router {
  const router = Router();

  router.get(
    '/home',
    asyncHandler(async (req, res) => {
      res.json(getHome(db, req.user!.id));
    }),
  );

  router.get(
    '/albums',
    asyncHandler(async (req, res) => {
      const result = listAlbums(db, req.user!.id, {
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        artistId: req.query.artistId ? parseId(String(req.query.artistId), 'artistId') : undefined,
        sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
        limit: parseLimit(req.query.limit),
        offset: parseOffset(req.query.offset),
      });
      res.json(result);
    }),
  );

  router.get(
    '/albums/:id',
    asyncHandler(async (req, res) => {
      const detail = getAlbumDetail(db, req.user!.id, parseId(req.params.id, 'album id'));
      if (!detail) notFound('Album tidak ditemukan');
      res.json(detail);
    }),
  );

  router.get(
    '/artists',
    asyncHandler(async (req, res) => {
      const result = listArtists(db, req.user!.id, {
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
        limit: parseLimit(req.query.limit),
        offset: parseOffset(req.query.offset),
      });
      res.json(result);
    }),
  );

  router.get(
    '/artists/:id',
    asyncHandler(async (req, res) => {
      const detail = getArtist(db, req.user!.id, parseId(req.params.id, 'artist id'));
      if (!detail) notFound('Artist tidak ditemukan');
      res.json(detail);
    }),
  );

  router.get(
    '/tracks',
    asyncHandler(async (req, res) => {
      const result = listTracks(db, req.user!.id, {
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        albumId: req.query.albumId ? parseId(String(req.query.albumId), 'albumId') : undefined,
        artistId: req.query.artistId ? parseId(String(req.query.artistId), 'artistId') : undefined,
        year:
          typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year)
            ? Number(req.query.year)
            : undefined,
        favorite: req.query.favorite === '1' ? true : undefined,
        hasLyrics: req.query.hasLyrics === '1' ? true : undefined,
        sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
        limit: parseLimit(req.query.limit, 100, 500),
        offset: parseOffset(req.query.offset),
      });
      res.json(result);
    }),
  );

  router.get(
    '/tracks/:id/radio',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.id, 'track id');
      const radio = await getRadio(
        db,
        req.user!.id,
        trackId,
        parseLimit(req.query.limit, 30, 50),
        config,
      );
      if (!radio) notFound('Track tidak ditemukan');
      res.json(radio);
    }),
  );

  router.get(
    '/tracks/:id/lyrics',
    asyncHandler(async (req, res) => {
      const trackId = parseId(req.params.id, 'track id');
      const track = getTrack(db, req.user!.id, trackId);
      if (!track) notFound('Track tidak ditemukan');
      const row = db.prepare('SELECT lyrics_path FROM tracks WHERE id = ?').get(trackId) as
        | { lyrics_path: string | null }
        | undefined;
      if (!row?.lyrics_path) notFound('Lirik tidak tersedia');
      const lyrics = await readLrcFile(path.resolve(config.musicDir, row.lyrics_path));
      if (!lyrics) notFound('Lirik tidak tersedia');
      res.json(lyrics);
    }),
  );

  router.get(
    '/genres',
    asyncHandler(async (_req, res) => {
      const rows = db
        .prepare(
          `SELECT genre, COUNT(*) AS albumCount, MIN(color) AS color
           FROM albums WHERE genre IS NOT NULL AND genre != ''
           GROUP BY genre ORDER BY albumCount DESC, genre COLLATE NOCASE`,
        )
        .all() as { genre: string; albumCount: number; color: string | null }[];
      res.json({ items: rows });
    }),
  );

  router.get(
    '/search',
    asyncHandler(async (req, res) => {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      res.json(search(db, req.user!.id, query));
    }),
  );

  return router;
}
