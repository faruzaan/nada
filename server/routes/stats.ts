import { Router } from 'express';
import { z } from 'zod';
import type { AlbumSummary, ArtistSummary, ListeningStats, Track } from '../../shared/types';
import type { Db } from '../db';
import { asyncHandler } from '../lib/errors';
import { getAlbum, getArtist, getTracksByIds } from '../services/library';
import { getDailyMixes } from '../services/mixes';

const yearSchema = z.coerce.number().int().min(1970).max(9999).optional();

interface PlayRow {
  id: number;
  plays: number;
  durationMs: number;
}

export function createStatsRouter(db: Db): Router {
  const router = Router();

  router.get(
    '/stats',
    asyncHandler(async (req, res) => {
      const requested = yearSchema.parse(req.query.year ?? undefined);
      const yearRows = db
        .prepare(
          `SELECT DISTINCT CAST(strftime('%Y', played_at) AS INTEGER) AS year
           FROM play_history WHERE user_id = ? ORDER BY year DESC`,
        )
        .all(req.user!.id) as { year: number }[];
      const availableYears = yearRows.map((row) => row.year);
      const currentYear = new Date().getFullYear();
      const year =
        requested ??
        (availableYears.includes(currentYear)
          ? currentYear
          : availableYears[0] ?? currentYear);

      const totalsRow = db
        .prepare(
          `SELECT COUNT(*) AS plays, COALESCE(SUM(played_ms), 0) AS durationMs
           FROM play_history
           WHERE user_id = ? AND strftime('%Y', played_at) = ?`,
        )
        .get(req.user!.id, String(year)) as { plays: number; durationMs: number };

      const uniqueRow = db
        .prepare(
          `SELECT COUNT(DISTINCT ph.track_id) AS tracks,
             COUNT(DISTINCT t.album_id) AS albums,
             COUNT(DISTINCT al.album_artist_id) AS artists
           FROM play_history ph
           JOIN tracks t ON t.id = ph.track_id
           JOIN albums al ON al.id = t.album_id
           WHERE ph.user_id = ? AND strftime('%Y', ph.played_at) = ?`,
        )
        .get(req.user!.id, String(year)) as {
        tracks: number;
        albums: number;
        artists: number;
      };

      const topTrackRows = db
        .prepare(
          `SELECT track_id AS id, COUNT(*) AS plays, COALESCE(SUM(played_ms), 0) AS durationMs
           FROM play_history
           WHERE user_id = ? AND strftime('%Y', played_at) = ?
           GROUP BY track_id
           ORDER BY durationMs DESC, plays DESC
           LIMIT 10`,
        )
        .all(req.user!.id, String(year)) as PlayRow[];
      const trackMap = new Map(
        getTracksByIds(db, req.user!.id, topTrackRows.map((row) => row.id)).map((track) => [
          track.id,
          track,
        ]),
      );
      const topTracks = topTrackRows
        .map((row) => {
          const track = trackMap.get(row.id);
          return track
            ? { track, plays: row.plays, durationMs: row.durationMs }
            : null;
        })
        .filter((item): item is { track: Track; plays: number; durationMs: number } =>
          Boolean(item),
        );

      const topAlbumRows = db
        .prepare(
          `SELECT t.album_id AS id, COUNT(*) AS plays, COALESCE(SUM(ph.played_ms), 0) AS durationMs
           FROM play_history ph
           JOIN tracks t ON t.id = ph.track_id
           WHERE ph.user_id = ? AND strftime('%Y', ph.played_at) = ?
           GROUP BY t.album_id
           ORDER BY durationMs DESC, plays DESC
           LIMIT 6`,
        )
        .all(req.user!.id, String(year)) as PlayRow[];
      const topAlbums = topAlbumRows
        .map((row) => {
          const album = getAlbum(db, req.user!.id, row.id);
          return album ? { album, plays: row.plays, durationMs: row.durationMs } : null;
        })
        .filter(
          (item): item is { album: AlbumSummary; plays: number; durationMs: number } =>
            Boolean(item),
        );

      const topArtistRows = db
        .prepare(
          `SELECT al.album_artist_id AS id, COUNT(*) AS plays, COALESCE(SUM(ph.played_ms), 0) AS durationMs
           FROM play_history ph
           JOIN tracks t ON t.id = ph.track_id
           JOIN albums al ON al.id = t.album_id
           WHERE ph.user_id = ? AND strftime('%Y', ph.played_at) = ?
             AND al.album_artist_id IS NOT NULL
           GROUP BY al.album_artist_id
           ORDER BY durationMs DESC, plays DESC
           LIMIT 6`,
        )
        .all(req.user!.id, String(year)) as PlayRow[];
      const topArtists = topArtistRows
        .map((row) => {
          const artist = getArtist(db, req.user!.id, row.id);
          if (!artist) return null;
          const summary: ArtistSummary = {
            id: artist.id,
            name: artist.name,
            albumCount: artist.albumCount,
            trackCount: artist.trackCount,
            color: artist.color,
            coverVersion: artist.coverVersion,
            coverAlbumId: artist.coverAlbumId,
            isFavorite: artist.isFavorite,
          };
          return { artist: summary, plays: row.plays, durationMs: row.durationMs };
        })
        .filter(
          (item): item is { artist: ArtistSummary; plays: number; durationMs: number } =>
            Boolean(item),
        );

      const monthlyRows = db
        .prepare(
          `SELECT CAST(strftime('%m', played_at) AS INTEGER) AS month,
             COUNT(*) AS plays, COALESCE(SUM(played_ms), 0) AS durationMs
           FROM play_history
           WHERE user_id = ? AND strftime('%Y', played_at) = ?
           GROUP BY month`,
        )
        .all(req.user!.id, String(year)) as {
        month: number;
        plays: number;
        durationMs: number;
      }[];
      const monthly = Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;
        const row = monthlyRows.find((item) => item.month === month);
        return { month, plays: row?.plays ?? 0, durationMs: row?.durationMs ?? 0 };
      });

      const genreRow = db
        .prepare(
          `SELECT al.genre, COUNT(*) AS plays
           FROM play_history ph
           JOIN tracks t ON t.id = ph.track_id
           JOIN albums al ON al.id = t.album_id
           WHERE ph.user_id = ? AND strftime('%Y', ph.played_at) = ?
             AND al.genre IS NOT NULL AND al.genre != ''
           GROUP BY al.genre
           ORDER BY plays DESC
           LIMIT 1`,
        )
        .get(req.user!.id, String(year)) as { genre: string } | undefined;

      const stats: ListeningStats = {
        year,
        availableYears,
        totals: {
          plays: totalsRow.plays,
          durationMs: totalsRow.durationMs,
          uniqueTracks: uniqueRow.tracks,
          uniqueArtists: uniqueRow.artists,
          uniqueAlbums: uniqueRow.albums,
        },
        topTracks,
        topAlbums,
        topArtists,
        monthly,
        topGenre: genreRow?.genre ?? null,
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(stats);
    }),
  );

  router.get(
    '/mixes',
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: getDailyMixes(db, req.user!.id) });
    }),
  );

  return router;
}
