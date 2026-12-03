import { useEffect, useState } from 'react';
import { useOnline } from '../lib/useOnline';
import { offlineDb } from './db';

/**
 * Returns a blob URL for a downloaded album cover while offline. Online covers
 * are served (and cached by the browser/service worker) from the API.
 */
export function useOfflineCover(
  userId: number | undefined,
  albumId: number | null | undefined,
): string | null {
  const online = useOnline();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (online || !userId || !albumId) {
      setUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    void (async () => {
      const collection = await offlineDb.collections
        .where('userId')
        .equals(userId)
        .filter((item) => item.coverAlbumId === albumId && Boolean(item.coverBlob))
        .first();
      if (!active || !collection?.coverBlob) return;
      objectUrl = URL.createObjectURL(collection.coverBlob);
      setUrl(objectUrl);
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [online, userId, albumId]);

  return url;
}
