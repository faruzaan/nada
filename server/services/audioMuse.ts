import type { AppConfig } from '../config';
import type { Track } from '../../shared/types';
import { normalizeForMatch } from '../lib/text';

export interface AudioMuseNeighbor {
  title: string;
  author: string;
  album: string;
  distance: number;
}

interface CacheEntry {
  fetchedAt: number;
  items: AudioMuseNeighbor[];
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 200;
const cache = new Map<string, CacheEntry>();

function cacheKey(track: Track): string {
  return `${normalizeForMatch(track.title)}|${normalizeForMatch(track.artistName)}|${
    track.albumId
  }`;
}

function remember(key: string, items: AudioMuseNeighbor[]): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { fetchedAt: Date.now(), items });
}

/**
 * Ask AudioMuse for sonically similar tracks. Failures are intentionally
 * swallowed by callers so radio can fall back to metadata scoring.
 */
export async function fetchAudioMuseNeighbors(
  config: AppConfig,
  track: Track,
  count = 80,
): Promise<AudioMuseNeighbor[]> {
  if (!config.audiomuseEnabled || !config.audiomuseUrl) return [];

  const key = cacheKey(track);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.items;

  const url = new URL('/api/similar_tracks', `${config.audiomuseUrl}/`);
  url.searchParams.set('title', track.title);
  url.searchParams.set('artist', track.artistName);
  url.searchParams.set('n', String(Math.max(10, Math.min(count, 100))));
  url.searchParams.set('eliminate_duplicates', 'false');

  const headers = new Headers();
  if (config.audiomuseApiToken) headers.set('Authorization', `Bearer ${config.audiomuseApiToken}`);

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    throw new Error(`AudioMuse HTTP ${response.status}`);
  }
  const payload = (await response.json()) as unknown;
  if (!Array.isArray(payload)) {
    throw new Error('AudioMuse mengembalikan format tak dikenal');
  }

  const items = payload
    .map((raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const item = raw as Record<string, unknown>;
      const title = typeof item.title === 'string' ? item.title : '';
      const author = typeof item.author === 'string' ? item.author : '';
      const album = typeof item.album === 'string' ? item.album : '';
      const distance = typeof item.distance === 'number' ? item.distance : Number(item.distance);
      if (!title || !Number.isFinite(distance)) return null;
      return { title, author, album, distance } satisfies AudioMuseNeighbor;
    })
    .filter((item): item is AudioMuseNeighbor => Boolean(item));

  if (items.length === 0) throw new Error('AudioMuse tidak mengembalikan kandidat');
  remember(key, items);
  return items;
}
