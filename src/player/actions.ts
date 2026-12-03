import { useCallback } from 'react';
import type { AlbumDetail, ArtistDetail, PlaylistDetail, Track } from '../../shared/types';
import { api } from '../api';
import { toast } from '../ui/toast';
import { usePlayer } from './store';

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[random]] = [copy[random]!, copy[index]!];
  }
  return copy;
}

export function usePlayAlbum() {
  const playQueue = usePlayer((state) => state.playQueue);
  return useCallback(
    async (albumId: number, shuffle = false) => {
      try {
        const detail = await api.get<AlbumDetail>(`/api/albums/${albumId}`);
        if (detail.tracks.length === 0) {
          toast('Album ini belum punya track', 'info');
          return;
        }
        const tracks = shuffle ? shuffled(detail.tracks) : detail.tracks;
        playQueue(tracks, 0, detail.album.title);
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal memutar album', 'error');
      }
    },
    [playQueue],
  );
}

export function usePlayPlaylist() {
  const playQueue = usePlayer((state) => state.playQueue);
  return useCallback(
    async (playlistId: number, shuffle = false) => {
      try {
        const detail = await api.get<PlaylistDetail>(`/api/playlists/${playlistId}`);
        if (detail.tracks.length === 0) {
          toast('Playlist ini masih kosong', 'info');
          return;
        }
        const tracks = shuffle ? shuffled(detail.tracks) : detail.tracks;
        playQueue(tracks, 0, detail.name);
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal memutar playlist', 'error');
      }
    },
    [playQueue],
  );
}

export function usePlayArtist() {
  const playQueue = usePlayer((state) => state.playQueue);
  return useCallback(
    async (artistId: number, shuffle = false) => {
      try {
        const detail = await api.get<ArtistDetail>(`/api/artists/${artistId}`);
        const tracks = detail.topTracks.length > 0 ? detail.topTracks : [];
        if (tracks.length === 0) {
          toast('Belum ada track untuk artist ini', 'info');
          return;
        }
        playQueue(shuffle ? shuffled(tracks) : tracks, 0, detail.name);
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal memutar artist', 'error');
      }
    },
    [playQueue],
  );
}

export function usePlayLiked() {
  const playQueue = usePlayer((state) => state.playQueue);
  return useCallback(
    async (shuffle = false) => {
      try {
        const response = await api.get<{ items: Track[] }>('/api/favorites/tracks');
        if (response.items.length === 0) {
          toast('Belum ada lagu yang disukai', 'info');
          return;
        }
        playQueue(shuffle ? shuffled(response.items) : response.items, 0, 'Liked Songs');
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal memutar liked songs', 'error');
      }
    },
    [playQueue],
  );
}

export function usePlayAll() {
  const playQueue = usePlayer((state) => state.playQueue);
  return useCallback(
    async (shuffle = true) => {
      try {
        const first = await api.get<{ items: Track[]; total: number }>(
          '/api/tracks?sort=title&limit=500&offset=0',
        );
        let items = first.items;
        if (first.total > items.length) {
          const second = await api.get<{ items: Track[]; total: number }>(
            `/api/tracks?sort=title&limit=500&offset=${items.length}`,
          );
          items = [...items, ...second.items];
        }
        if (items.length === 0) {
          toast('Library masih kosong', 'info');
          return;
        }
        playQueue(shuffle ? shuffled(items) : items, 0, 'Semua lagu');
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal memutar library', 'error');
      }
    },
    [playQueue],
  );
}

export function useQueueAlbum() {
  const addToQueue = usePlayer((state) => state.addToQueue);
  return useCallback(
    async (albumId: number) => {
      try {
        const detail = await api.get<AlbumDetail>(`/api/albums/${albumId}`);
        detail.tracks.forEach((track) => addToQueue(track));
        toast(`${detail.album.title} ditambahkan ke antrean`, 'success');
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Gagal menambah ke antrean', 'error');
      }
    },
    [addToQueue],
  );
}
