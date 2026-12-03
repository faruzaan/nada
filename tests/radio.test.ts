import { describe, expect, it } from 'vitest';
import {
  buildRadioQueue,
  matchNeighbors,
  type RadioCandidate,
} from '../server/services/radio';

function candidate(overrides: Partial<RadioCandidate> & { id: number; title: string }): RadioCandidate {
  return {
    artistName: 'Artist',
    albumId: overrides.id,
    albumTitle: 'Album',
    albumArtist: 'Artist',
    genre: 'Pop',
    year: 2020,
    playCount: 0,
    isFavorite: false,
    ...overrides,
  };
}

const seed = candidate({
  id: 1,
  title: 'Seed Song',
  albumId: 1,
  albumTitle: 'Seed Album',
  albumArtist: 'Seed Artist',
});

const candidates: RadioCandidate[] = [
  seed,
  candidate({ id: 2, title: 'Sonic One', albumId: 2, albumTitle: 'Sonic Album', artistName: 'A' }),
  candidate({ id: 3, title: 'Sonic Two', albumId: 3, albumTitle: 'Other Album', artistName: 'B' }),
  candidate({ id: 4, title: 'Same Artist', albumId: 4, albumArtist: 'Seed Artist', artistName: 'Seed Artist' }),
  candidate({ id: 5, title: 'Discovery One', albumId: 5, genre: 'Rock', artistName: 'C' }),
  candidate({ id: 6, title: 'Discovery Two', albumId: 6, genre: 'Jazz', artistName: 'D' }),
  candidate({ id: 7, title: 'Album Mate A', albumId: 7, genre: 'Pop', artistName: 'E' }),
  candidate({ id: 8, title: 'Album Mate B', albumId: 7, genre: 'Pop', artistName: 'E' }),
  candidate({ id: 9, title: 'Album Mate C', albumId: 7, genre: 'Pop', artistName: 'E' }),
];

describe('radio', () => {
  it('maps neighbors by normalized title and breaks ties by album/artist', () => {
    const matches = matchNeighbors(
      [
        { title: 'Sonic One', author: 'A', album: 'Sonic Album', distance: 0.1 },
        { title: 'Same Artist', author: 'Seed Artist', album: 'Album 4', distance: 0.2 },
        { title: 'Missing', author: 'Nobody', album: 'None', distance: 0.3 },
      ],
      candidates,
      seed.id,
    );
    expect(matches.map((item) => item.track.id)).toEqual([2, 4]);
  });

  it('starts with the seed and enforces diversity limits', () => {
    const queue = buildRadioQueue({
      seed,
      candidates,
      neighbors: [
        { title: 'Sonic One', author: 'A', album: 'Sonic Album', distance: 0.1 },
        { title: 'Sonic Two', author: 'B', album: 'Other Album', distance: 0.2 },
      ],
      currentQueueIds: [],
      limit: 6,
    });
    expect(queue.source).toBe('sonic');
    expect(queue.items[0]?.id).toBe(seed.id);
    expect(new Set(queue.items.map((item) => item.id)).size).toBe(queue.items.length);
    const albumSeven = queue.items.filter((item) => item.albumId === 7);
    expect(albumSeven.length).toBeLessThanOrEqual(2);
  });

  it('avoids back-to-back tracks from the same artist when possible', () => {
    const queue = buildRadioQueue({
      seed,
      candidates,
      neighbors: [
        { title: 'Sonic One', author: 'A', album: 'Sonic Album', distance: 0.1 },
        { title: 'Sonic Two', author: 'B', album: 'Other Album', distance: 0.2 },
      ],
      currentQueueIds: [],
      limit: 6,
    });
    expect(queue.items[1]?.albumArtist.toLowerCase()).not.toBe(
      queue.items[0]?.albumArtist.toLowerCase(),
    );
  });

  it('uses metadata fallback when AudioMuse returns no neighbors', () => {
    const queue = buildRadioQueue({
      seed,
      candidates,
      neighbors: [],
      currentQueueIds: [],
      limit: 6,
    });
    expect(queue.source).toBe('metadata');
    expect(queue.items[0]?.id).toBe(seed.id);
    expect(queue.items.length).toBeGreaterThanOrEqual(5);
    expect(queue.items.length).toBeLessThanOrEqual(6);
  });

  it('never duplicates tracks already in the active queue', () => {
    const queue = buildRadioQueue({
      seed,
      candidates,
      neighbors: [{ title: 'Sonic One', author: 'A', album: 'Sonic Album', distance: 0.1 }],
      currentQueueIds: [2, 3],
      limit: 6,
    });
    expect(queue.items.some((item) => item.id === 2 || item.id === 3)).toBe(false);
  });
});
