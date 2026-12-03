import { create } from 'zustand';
import type { AlbumDetail, PlaylistDetail } from '../../shared/types';
import { api, coverUrl, streamUrl } from '../api';
import {
  collectionKey,
  deleteOfflineCollection,
  getOfflineCollection,
  getOfflineTrack,
  offlineDb,
  trackKey,
} from './db';

export type DownloadStatus = 'queued' | 'downloading' | 'done' | 'error' | 'cancelled';

export interface DownloadJob {
  key: string;
  userId: number;
  type: 'album' | 'playlist';
  id: number;
  name: string;
  status: DownloadStatus;
  completed: number;
  total: number;
  bytes: number;
  error?: string;
}

interface DownloadState {
  jobs: Record<string, DownloadJob>;
  start: (userId: number, type: 'album' | 'playlist', id: number) => Promise<void>;
  cancel: (key: string) => void;
  dismiss: (key: string) => void;
}

const controllers = new Map<string, AbortController>();

async function fetchBlob(
  url: string,
  signal: AbortSignal,
  onProgress?: (bytes: number) => void,
): Promise<Blob> {
  const response = await fetch(url, { credentials: 'include', signal });
  if (!response.ok) throw new Error(`Gagal mengunduh (${response.status})`);
  if (!response.body) {
    const blob = await response.blob();
    onProgress?.(blob.size);
    return blob;
  }
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      bytes += value.byteLength;
      onProgress?.(bytes);
    }
  }
  return new Blob(chunks, {
    type: response.headers.get('content-type') ?? 'audio/mpeg',
  });
}

async function loadCollection(
  type: 'album' | 'playlist',
  id: number,
): Promise<{
  name: string;
  subtitle: string;
  color: string | null;
  coverAlbumId: number | null;
  coverVersion: number;
  tracks: AlbumDetail['tracks'];
}> {
  if (type === 'album') {
    const detail = await api.get<AlbumDetail>(`/api/albums/${id}`);
    return {
      name: detail.album.title,
      subtitle: detail.album.artistName,
      color: detail.album.color,
      coverAlbumId: detail.album.id,
      coverVersion: detail.album.coverVersion,
      tracks: detail.tracks,
    };
  }
  const detail = await api.get<PlaylistDetail>(`/api/playlists/${id}`);
  const first = detail.tracks[0];
  return {
    name: detail.name,
    subtitle: detail.ownerName ? `Playlist oleh ${detail.ownerName}` : 'Playlist',
    color: first?.color ?? null,
    coverAlbumId: first?.albumId ?? null,
    coverVersion: first?.coverVersion ?? 0,
    tracks: detail.tracks,
  };
}

export const useDownloads = create<DownloadState>((set, get) => ({
  jobs: {},

  start: async (userId, type, id) => {
    const key = collectionKey(userId, type, id);
    const existing = get().jobs[key];
    if (existing?.status === 'downloading' || existing?.status === 'queued') return;
    const controller = new AbortController();
    controllers.set(key, controller);

    set((state) => ({
      jobs: {
        ...state.jobs,
        [key]: {
          key,
          userId,
          type,
          id,
          name: existing?.name ?? 'Menyiapkan…',
          status: 'queued',
          completed: 0,
          total: 0,
          bytes: 0,
        },
      },
    }));

    try {
      const info = await loadCollection(type, id);
      const collection = {
        key,
        userId,
        type,
        id,
        name: info.name,
        subtitle: info.subtitle,
        color: info.color,
        coverAlbumId: info.coverAlbumId,
        coverVersion: info.coverVersion,
        trackIds: info.tracks.map((track) => track.id),
        size: 0,
        downloadedAt: new Date().toISOString(),
      };

      let coverBlob: Blob | undefined;
      const cover = coverUrl(info.coverAlbumId, info.coverVersion, 320);
      if (cover) {
        try {
          coverBlob = await fetchBlob(cover, controller.signal);
        } catch {
          coverBlob = undefined;
        }
      }

      const previous = await getOfflineCollection(userId, type, id);
      await offlineDb.collections.put({
        ...collection,
        coverBlob: coverBlob ?? previous?.coverBlob,
        size: previous?.size ?? 0,
      });

      set((state) => ({
        jobs: {
          ...state.jobs,
          [key]: {
            ...state.jobs[key]!,
            name: info.name,
            total: info.tracks.length,
            status: 'downloading',
          },
        },
      }));

      let bytes = previous?.size ?? 0;
      let completed = 0;

      for (const track of info.tracks) {
        if (controller.signal.aborted) throw new DOMException('Dibatalkan', 'AbortError');
        const existingTrack = await getOfflineTrack(userId, track.id);
        if (existingTrack) {
          completed += 1;
          bytes += existingTrack.size;
        } else {
          let trackBytes = 0;
          const blob = await fetchBlob(streamUrl(track.id), controller.signal, (progress) => {
            set((state) => ({
              jobs: {
                ...state.jobs,
                [key]: {
                  ...state.jobs[key]!,
                  bytes: bytes + progress,
                },
              },
            }));
          });
          trackBytes = blob.size;
          await offlineDb.tracks.put({
            key: trackKey(userId, track.id),
            userId,
            trackId: track.id,
            track,
            blob,
            size: trackBytes,
            downloadedAt: new Date().toISOString(),
          });
          bytes += trackBytes;
          completed += 1;
        }
        set((state) => ({
          jobs: {
            ...state.jobs,
            [key]: {
              ...state.jobs[key]!,
              completed,
              bytes,
              status: 'downloading',
            },
          },
        }));
      }

      await offlineDb.collections.update(key, {
        size: bytes,
        downloadedAt: new Date().toISOString(),
      });
      set((state) => ({
        jobs: {
          ...state.jobs,
          [key]: {
            ...state.jobs[key]!,
            completed: info.tracks.length,
            total: info.tracks.length,
            bytes,
            status: 'done',
          },
        },
      }));
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError';
      set((state) => ({
        jobs: {
          ...state.jobs,
          [key]: {
            ...state.jobs[key]!,
            status: aborted ? 'cancelled' : 'error',
            error: aborted ? undefined : error instanceof Error ? error.message : 'Gagal mengunduh',
          },
        },
      }));
    } finally {
      controllers.delete(key);
    }
  },

  cancel: (key) => {
    controllers.get(key)?.abort();
    set((state) => {
      const job = state.jobs[key];
      if (!job) return state;
      return { jobs: { ...state.jobs, [key]: { ...job, status: 'cancelled' } } };
    });
  },

  dismiss: (key) => {
    set((state) => {
      const jobs = { ...state.jobs };
      delete jobs[key];
      return { jobs };
    });
  },
}));

export async function removeDownload(
  userId: number,
  type: 'album' | 'playlist',
  id: number,
): Promise<void> {
  await deleteOfflineCollection(userId, type, id);
  useDownloads.getState().dismiss(collectionKey(userId, type, id));
}
