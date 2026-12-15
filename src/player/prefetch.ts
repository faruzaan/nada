import type { Track } from '../../shared/types';
import { streamUrl } from '../api';
import { getOfflineTrack } from '../offline/db';

interface CachedTrack {
  blob: Blob;
  url: string;
  size: number;
  lastUsed: number;
}

export const PREFETCH_COUNT = 5;
const MAX_CACHE_TRACKS = PREFETCH_COUNT + 1;
const MAX_CACHE_BYTES = 100 * 1024 * 1024;
const MAX_TRACK_BYTES = 50 * 1024 * 1024;

const cache = new Map<number, CachedTrack>();
let activeController: AbortController | null = null;
let generation = 0;

function dataSaverEnabled(): boolean {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean };
    }
  ).connection;
  return connection?.saveData === true;
}

function totalBytes(): number {
  let total = 0;
  for (const entry of cache.values()) total += entry.size;
  return total;
}

function makeRoom(bytes: number, protectTrackId?: number): boolean {
  while (cache.size >= MAX_CACHE_TRACKS || totalBytes() + bytes > MAX_CACHE_BYTES) {
    let oldestId: number | null = null;
    let oldestUsed = Number.POSITIVE_INFINITY;
    for (const [trackId, entry] of cache) {
      if (trackId === protectTrackId) continue;
      if (entry.lastUsed < oldestUsed) {
        oldestUsed = entry.lastUsed;
        oldestId = trackId;
      }
    }
    if (oldestId === null) return false;
    const removed = cache.get(oldestId);
    if (removed) {
      cache.delete(oldestId);
      URL.revokeObjectURL(removed.url);
    }
  }
  return true;
}

export function takePrefetched(trackId: number): string | null {
  const entry = cache.get(trackId);
  if (!entry) return null;
  entry.lastUsed = Date.now();
  return entry.url;
}

export function clearPrefetchCache(): void {
  generation += 1;
  activeController?.abort();
  activeController = null;
  for (const entry of cache.values()) URL.revokeObjectURL(entry.url);
  cache.clear();
}

/**
 * Download the next tracks into a bounded in-memory blob cache. This makes a
 * track change immediate even when the server sends audio with `no-store`.
 */
export async function prefetchTracks(
  tracks: Track[],
  userId: number,
  protectTrackId?: number,
): Promise<void> {
  if (!navigator.onLine || dataSaverEnabled() || tracks.length === 0) return;

  const currentGeneration = generation + 1;
  generation = currentGeneration;
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  for (const track of tracks) {
    const id = track.id;
    if (currentGeneration !== generation || controller.signal.aborted) return;
    if (id === protectTrackId || cache.has(id)) continue;
    if (track.fileSize > MAX_TRACK_BYTES) continue;

    const offline = await getOfflineTrack(userId, id);
    if (offline) continue;

    try {
      const response = await fetch(streamUrl(id), {
        credentials: 'include',
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const blob = await response.blob();
      if (currentGeneration !== generation || controller.signal.aborted) return;
      if (blob.size === 0 || blob.size > MAX_TRACK_BYTES) continue;
      if (!makeRoom(blob.size, protectTrackId)) continue;
      cache.set(id, {
        blob,
        url: URL.createObjectURL(blob),
        size: blob.size,
        lastUsed: Date.now(),
      });
    } catch {
      if (controller.signal.aborted) return;
      // Prefetch is best-effort; playback falls back to the network stream.
    }
  }

  if (currentGeneration === generation) activeController = null;
}
