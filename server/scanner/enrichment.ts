import { setTimeout as sleep } from 'node:timers/promises';
import type { AppConfig } from '../config';
import type { Db } from '../db';
import type { EnrichmentStatus } from '../../shared/types';
import type { Logger } from '../lib/logger';
import { normalizeForMatch, normalizeWhitespace } from '../lib/text';
import { nowIso } from '../lib/time';

interface DeezerTrack {
  id: number;
  title: string;
  isrc?: string;
  track_position?: number;
  disk_number?: number;
}

interface DeezerAlbum {
  id: number;
  title: string;
  release_date?: string;
  genres?: { data?: { name: string }[] };
  tracks?: { data?: DeezerTrack[]; next?: string };
}

interface DeezerTrackLookup extends DeezerTrack {
  album?: { id: number; title?: string };
}

interface LocalTrack {
  id: number;
  title: string;
  isrc: string | null;
  track_no: number | null;
  disc_no: number | null;
}

interface AlbumToEnrich {
  id: number;
  title: string;
  album_artist_name: string;
  year: number | null;
  genre: string | null;
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function emptyStatus(): EnrichmentStatus {
  return {
    running: false,
    processed: 0,
    total: 0,
    updated: 0,
    failed: 0,
    startedAt: null,
    finishedAt: null,
    error: null,
  };
}

export class LibraryEnricher {
  private readonly db: Db;
  private readonly config: AppConfig;
  private readonly logger: Logger;
  private status: EnrichmentStatus = emptyStatus();
  private current: Promise<EnrichmentStatus> | null = null;

  constructor(db: Db, config: AppConfig, logger: Logger) {
    this.db = db;
    this.config = config;
    this.logger = logger;
  }

  statusSnapshot(): EnrichmentStatus {
    return { ...this.status };
  }

  private getCached<T>(key: string): T | null {
    const row = this.db
      .prepare('SELECT payload, fetched_at FROM enrichment_cache WHERE key = ?')
      .get(key) as { payload: string; fetched_at: string } | undefined;
    if (!row) return null;
    if (Date.now() - new Date(row.fetched_at).getTime() > CACHE_TTL_MS) return null;
    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  }

  private setCached(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO enrichment_cache (key, payload, fetched_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
      )
      .run(key, JSON.stringify(value), nowIso());
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const cached = this.getCached<T>(url);
    if (cached) return cached;
    await sleep(180);
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Nada/0.1 (personal music library)' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Deezer HTTP ${response.status}`);
    const data = (await response.json()) as T & { error?: { message?: string } };
    if (data && typeof data === 'object' && 'error' in data && data.error) {
      throw new Error(data.error.message ?? 'Deezer error');
    }
    this.setCached(url, data);
    return data;
  }

  private async fetchAlbumTracks(albumId: number): Promise<DeezerTrack[]> {
    const tracks: DeezerTrack[] = [];
    let next: string | undefined = `https://api.deezer.com/album/${albumId}/tracks?limit=100`;
    let page = 0;
    while (next && page < 6) {
      const response: { data?: DeezerTrack[]; next?: string } =
        await this.fetchJson<{ data?: DeezerTrack[]; next?: string }>(next);
      tracks.push(...(response.data ?? []));
      next = response.next;
      page += 1;
    }
    return tracks;
  }

  enrich(): Promise<EnrichmentStatus> {
    if (this.current) return this.current;
    this.current = this.doEnrich().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  private async doEnrich(): Promise<EnrichmentStatus> {
    if (!this.config.enrichmentEnabled) {
      return this.statusSnapshot();
    }
    const albums = this.db
      .prepare(
        `SELECT al.id, al.title, al.album_artist_name, al.year, al.genre
         FROM albums al
         WHERE al.enriched_at IS NULL
           AND EXISTS (SELECT 1 FROM tracks t WHERE t.album_id = al.id AND t.isrc IS NOT NULL)
         ORDER BY al.id`,
      )
      .all() as AlbumToEnrich[];

    this.status = {
      running: true,
      processed: 0,
      total: albums.length,
      updated: 0,
      failed: 0,
      startedAt: nowIso(),
      finishedAt: null,
      error: null,
    };
    this.logger.info({ albums: albums.length }, 'metadata enrichment started');

    const updateTrack = this.db.prepare(
      'UPDATE tracks SET track_no = COALESCE(?, track_no), disc_no = COALESCE(?, disc_no), updated_at = ? WHERE id = ?',
    );
    const updateAlbum = this.db.prepare(
      `UPDATE albums SET year = COALESCE(?, year), genre = COALESCE(NULLIF(?, ''), genre),
         enriched_at = ?, enrichment_error = ? WHERE id = ?`,
    );

    for (const album of albums) {
      try {
        const tracks = this.db
          .prepare('SELECT id, title, isrc, track_no, disc_no FROM tracks WHERE album_id = ?')
          .all(album.id) as LocalTrack[];
        const withIsrc = tracks.filter((track) => track.isrc);
        if (withIsrc.length === 0) throw new Error('Tidak ada ISRC');

        // Resolve each ISRC to its Deezer track. The album id of a track can
        // point to a single release (e.g. an earlier single), so choose the
        // album that most tracks of this local album agree on.
        const lookups: { local: LocalTrack; deezer: DeezerTrackLookup }[] = [];
        for (const local of withIsrc) {
          try {
            const deezer = await this.fetchJson<DeezerTrackLookup>(
              `https://api.deezer.com/track/isrc:${encodeURIComponent(local.isrc!)}`,
            );
            if (deezer.album?.id) lookups.push({ local, deezer });
          } catch {
            // ignore individual lookup failures
          }
        }
        if (lookups.length === 0) throw new Error('Album Deezer tidak ditemukan');

        const counts = new Map<number, number>();
        for (const { deezer } of lookups) {
          const id = deezer.album!.id;
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        const ranked = [...counts.entries()].sort((a, b) => {
          if (b[1] !== a[1]) return b[1] - a[1];
          const titleA = lookups.find((item) => item.deezer.album?.id === a[0])?.deezer.album?.title;
          const titleB = lookups.find((item) => item.deezer.album?.id === b[0])?.deezer.album?.title;
          const matchA = normalizeForMatch(titleA ?? '') === normalizeForMatch(album.title) ? 1 : 0;
          const matchB = normalizeForMatch(titleB ?? '') === normalizeForMatch(album.title) ? 1 : 0;
          return matchB - matchA;
        });
        const albumId = ranked[0]?.[0];
        if (!albumId) throw new Error('Album Deezer tidak ditemukan');

        const [deezerAlbum, deezerTracks] = await Promise.all([
          this.fetchJson<DeezerAlbum>(`https://api.deezer.com/album/${albumId}`),
          this.fetchAlbumTracks(albumId),
        ]);
        const byIsrc = new Map<string, DeezerTrack>();
        const byTitle = new Map<string, DeezerTrack>();
        for (const track of deezerTracks) {
          if (track.isrc) byIsrc.set(track.isrc.toUpperCase(), track);
          byTitle.set(normalizeForMatch(track.title), track);
        }
        const lookupByLocalId = new Map(lookups.map((item) => [item.local.id, item.deezer]));

        let matched = 0;
        for (const track of tracks) {
          const match =
            (track.isrc ? byIsrc.get(track.isrc.toUpperCase()) : undefined) ??
            byTitle.get(normalizeForMatch(track.title)) ??
            lookupByLocalId.get(track.id);
          if (!match) continue;
          updateTrack.run(
            match.track_position ?? null,
            match.disk_number ?? null,
            nowIso(),
            track.id,
          );
          matched += 1;
        }

        if (matched === 0) throw new Error('Tidak ada track yang cocok');

        const year = deezerAlbum.release_date
          ? Number(deezerAlbum.release_date.slice(0, 4))
          : null;
        const genre =
          deezerAlbum.genres?.data
            ?.map((item) => normalizeWhitespace(item.name))
            .filter(Boolean)
            .slice(0, 2)
            .join(', ') ?? null;
        updateAlbum.run(year, genre, nowIso(), null, album.id);
        this.status.updated += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.db
          .prepare('UPDATE albums SET enrichment_error = ? WHERE id = ?')
          .run(message, album.id);
        this.status.failed += 1;
        this.logger.warn({ album: album.title, err: message }, 'enrichment failed');
      }
      this.status.processed += 1;
      if (this.status.processed % 10 === 0) {
        this.logger.info(
          { processed: this.status.processed, total: this.status.total },
          'enrichment progress',
        );
      }
    }

    this.status.running = false;
    this.status.finishedAt = nowIso();
    this.logger.info(
      { updated: this.status.updated, failed: this.status.failed },
      'metadata enrichment finished',
    );
    return this.statusSnapshot();
  }
}
