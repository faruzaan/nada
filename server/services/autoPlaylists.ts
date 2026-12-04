import type { Db } from '../db';
import { nowIso } from '../lib/time';

interface PlaylistRow {
  id: number;
  name: string;
}

interface TrackIdRow {
  id: number;
}

const MATCH_SQL = `
  SELECT t.id
  FROM tracks t
  JOIN albums al ON al.id = t.album_id
  WHERE (
    LOWER(TRIM(t.title)) = LOWER(TRIM(@name))
    OR LOWER(TRIM(t.artist_name)) = LOWER(TRIM(@name))
    OR LOWER(TRIM(al.title)) = LOWER(TRIM(@name))
    OR LOWER(TRIM(al.album_artist_name)) = LOWER(TRIM(@name))
    OR instr(
      ',' || replace(lower(COALESCE(al.genre, '')), ' ', '') || ',',
      ',' || replace(lower(trim(@name)), ' ', '') || ','
    ) > 0
    OR EXISTS (
      SELECT 1
      FROM track_artists ta
      JOIN artists ar ON ar.id = ta.artist_id
      WHERE ta.track_id = t.id
        AND LOWER(TRIM(ar.name)) = LOWER(TRIM(@name))
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM playlist_items pi
    WHERE pi.playlist_id = @playlistId AND pi.track_id = t.id
  )
  ORDER BY t.added_at, t.id
`;

/**
 * Adds tracks to playlists whose title matches the track artist, album,
 * album artist, genre, or title. Existing playlist items are left untouched.
 */
export function syncAutoPlaylists(db: Db, playlistId?: number): { added: number; playlists: number } {
  const rows = (
    playlistId
      ? db
          .prepare('SELECT id, name FROM playlists WHERE auto_add = 1 AND id = ?')
          .all(playlistId)
      : db.prepare('SELECT id, name FROM playlists WHERE auto_add = 1').all()
  ) as PlaylistRow[];
  if (rows.length === 0) return { added: 0, playlists: 0 };

  const match = db.prepare(MATCH_SQL);
  const maxPosition = db.prepare(
    'SELECT COALESCE(MAX(position), -1) AS max FROM playlist_items WHERE playlist_id = ?',
  );
  const insert = db.prepare(
    'INSERT INTO playlist_items (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)',
  );
  const bump = db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?');
  let added = 0;
  let playlists = 0;

  db.transaction(() => {
    for (const playlist of rows) {
      const tracks = match.all({
        name: playlist.name,
        playlistId: playlist.id,
      }) as TrackIdRow[];
      if (tracks.length === 0) continue;
      const max = maxPosition.get(playlist.id) as { max: number };
      let position = Number(max.max) + 1;
      for (const track of tracks) {
        insert.run(playlist.id, track.id, position, nowIso());
        position += 1;
      }
      bump.run(nowIso(), playlist.id);
      added += tracks.length;
      playlists += 1;
    }
  })();

  return { added, playlists };
}
