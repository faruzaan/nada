import type { AudioMuseNeighbor } from './audioMuse';
import { normalizeForMatch } from '../lib/text';

export interface RadioCandidate {
  id: number;
  title: string;
  artistName: string;
  albumId: number;
  albumTitle: string;
  albumArtist: string;
  genre: string | null;
  year: number | null;
  playCount: number;
  isFavorite: boolean;
}

export interface MatchedNeighbor {
  track: RadioCandidate;
  distance: number;
}

export type RadioSource = 'sonic' | 'metadata';

export interface RadioSelection {
  items: RadioCandidate[];
  source: RadioSource;
}

export function splitGenres(value: string | null | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean))];
}

function artistAffinity(left: string, right: string): number {
  const leftTokens = new Set(normalizeForMatch(left).split(' ').filter(Boolean));
  const rightTokens = new Set(normalizeForMatch(right).split(' ').filter(Boolean));
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;
  let shared = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) shared += 1;
  }
  return shared / Math.max(leftTokens.size, rightTokens.size);
}

function matchScore(neighbor: AudioMuseNeighbor, candidate: RadioCandidate): number {
  const neighborAlbum = normalizeForMatch(neighbor.album);
  const candidateAlbum = normalizeForMatch(candidate.albumTitle);
  const albumBonus = neighborAlbum && neighborAlbum === candidateAlbum ? 3 : 0;
  const authorBonus = artistAffinity(neighbor.author, candidate.artistName);
  return albumBonus + authorBonus;
}

/**
 * Map AudioMuse's title/album/author payload back to our local tracks. The
 * library and AudioMuse can disagree on punctuation and featured credits, so
 * title is the primary key and album/artist break ties.
 */
export function matchNeighbors(
  neighbors: AudioMuseNeighbor[],
  candidates: RadioCandidate[],
  seedId: number,
): MatchedNeighbor[] {
  const byTitle = new Map<string, RadioCandidate[]>();
  for (const candidate of candidates) {
    if (candidate.id === seedId) continue;
    const key = normalizeForMatch(candidate.title);
    if (!key) continue;
    const list = byTitle.get(key) ?? [];
    list.push(candidate);
    byTitle.set(key, list);
  }

  const best = new Map<number, MatchedNeighbor>();
  for (const neighbor of neighbors) {
    const options = byTitle.get(normalizeForMatch(neighbor.title));
    if (!options?.length) continue;

    let winner = options[0]!;
    let winnerScore = matchScore(neighbor, winner);
    for (const option of options.slice(1)) {
      const score = matchScore(neighbor, option);
      if (score > winnerScore) {
        winner = option;
        winnerScore = score;
      }
    }

    const current = best.get(winner.id);
    if (!current || neighbor.distance < current.distance) {
      best.set(winner.id, { track: winner, distance: neighbor.distance });
    }
  }

  return [...best.values()].sort((a, b) => a.distance - b.distance);
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[random]] = [copy[random]!, copy[index]!];
  }
  return copy;
}

interface SelectionState {
  items: RadioCandidate[];
  ids: Set<number>;
  albumCounts: Map<number, number>;
  artistCounts: Map<string, number>;
  currentQueueIds: Set<number>;
}

function artistKey(track: RadioCandidate): string {
  return (track.albumArtist || track.artistName).toLowerCase();
}

function canAdd(state: SelectionState, track: RadioCandidate): boolean {
  if (state.ids.has(track.id)) return false;
  if (state.currentQueueIds.has(track.id)) return false;
  if ((state.albumCounts.get(track.albumId) ?? 0) >= 2) return false;
  if ((state.artistCounts.get(artistKey(track)) ?? 0) >= 3) return false;
  return true;
}

function add(state: SelectionState, track: RadioCandidate): void {
  state.ids.add(track.id);
  state.items.push(track);
  state.albumCounts.set(track.albumId, (state.albumCounts.get(track.albumId) ?? 0) + 1);
  const key = artistKey(track);
  state.artistCounts.set(key, (state.artistCounts.get(key) ?? 0) + 1);
}

/**
 * Keep the selected batch sonically ranked, but avoid placing the same artist
 * back-to-back when another option exists. This is what makes a radio queue
 * feel curated instead of like an album on repeat.
 */
function interleaveByArtist(items: RadioCandidate[]): RadioCandidate[] {
  if (items.length < 3) return items;
  const [first, ...rest] = items;
  if (!first) return items;
  const ordered = [first];
  const remaining = [...rest];

  while (remaining.length > 0) {
    const lastArtist = artistKey(ordered[ordered.length - 1]!);
    const index = remaining.findIndex((track) => artistKey(track) !== lastArtist);
    const [next] = remaining.splice(index >= 0 ? index : 0, 1);
    if (next) ordered.push(next);
  }

  return ordered;
}

function genreOverlap(seedGenres: string[], track: RadioCandidate): number {
  const trackGenres = splitGenres(track.genre);
  let overlap = 0;
  for (const genre of seedGenres) {
    if (trackGenres.includes(genre)) overlap += 1;
  }
  return overlap;
}

function localScore(seed: RadioCandidate, seedGenres: string[], track: RadioCandidate): number {
  const overlap = genreOverlap(seedGenres, track);
  const sameArtist = artistKey(seed) === artistKey(track) ? 1 : 0;
  const yearDistance =
    seed.year !== null && track.year !== null ? Math.abs(seed.year - track.year) : 20;
  const yearScore = Math.max(0, 1 - yearDistance / 20) * 0.3;
  const userAffinity = Math.min(1, track.playCount / 20) * 0.2 + (track.isFavorite ? 0.2 : 0);
  return overlap * 2 + sameArtist * 1.5 + yearScore + userAffinity + Math.random() * 0.35;
}

/**
 * Select a Spotify-like radio batch: 70% sonic neighbours, 20% genre/artist
 * affinity, 10% discovery. Limits per album/artist keep the queue varied.
 */
export function buildRadioQueue(input: {
  seed: RadioCandidate;
  candidates: RadioCandidate[];
  neighbors: AudioMuseNeighbor[];
  currentQueueIds: number[];
  limit: number;
}): RadioSelection {
  const target = Math.max(1, Math.min(input.limit, 50));
  const seedGenres = splitGenres(input.seed.genre);
  const matched = matchNeighbors(input.neighbors, input.candidates, input.seed.id);
  const state: SelectionState = {
    items: [input.seed],
    ids: new Set([input.seed.id]),
    albumCounts: new Map([[input.seed.albumId, 1]]),
    artistCounts: new Map([[artistKey(input.seed), 1]]),
    currentQueueIds: new Set(input.currentQueueIds),
  };

  if (state.items.length < target) {
    const sonicCount = Math.ceil((target - 1) * 0.7);
    const sonicPool = matched
      .map((item) => ({
        ...item,
        score: 1 / (1 + item.distance * 10) + localScore(input.seed, seedGenres, item.track) * 0.1,
      }))
      .sort((a, b) => b.score - a.score);
    let added = 0;
    for (const item of sonicPool) {
      if (added >= sonicCount || state.items.length >= target) break;
      if (canAdd(state, item.track)) {
        add(state, item.track);
        added += 1;
      }
    }
  }

  if (state.items.length < target) {
    const affinityCount = Math.ceil((target - 1) * 0.2);
    const pool = input.candidates
      .filter(
        (track) =>
          track.id !== input.seed.id &&
          (genreOverlap(seedGenres, track) > 0 ||
            artistKey(input.seed) === artistKey(track)),
      )
      .map((track) => ({ track, score: localScore(input.seed, seedGenres, track) }))
      .sort((a, b) => b.score - a.score);
    let added = 0;
    for (const item of pool) {
      if (added >= affinityCount || state.items.length >= target) break;
      if (canAdd(state, item.track)) {
        add(state, item.track);
        added += 1;
      }
    }
  }

  if (state.items.length < target) {
    const discoveryPool = shuffled(
      input.candidates.filter((track) => track.id !== input.seed.id),
    );
    for (const track of discoveryPool) {
      if (state.items.length >= target) break;
      if (canAdd(state, track)) add(state, track);
    }
  }

  if (state.items.length < target) {
    const fillPool = [...input.candidates].sort(
      (a, b) => localScore(input.seed, seedGenres, b) - localScore(input.seed, seedGenres, a),
    );
    for (const track of fillPool) {
      if (state.items.length >= target) break;
      if (canAdd(state, track)) add(state, track);
    }
  }

  return {
    items: interleaveByArtist(state.items),
    source: matched.length > 0 ? 'sonic' : 'metadata',
  };
}
