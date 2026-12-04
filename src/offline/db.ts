import Dexie, { type Table } from 'dexie';
import type { AlbumDetail, PlaylistDetail, Track } from '../../shared/types';
import { streamUrl } from '../api';

export interface OfflineTrack {
  key: string;
  userId: number;
  trackId: number;
  track: Track;
  blob: Blob;
  size: number;
  downloadedAt: string;
}

export interface OfflineCollection {
  key: string;
  userId: number;
  type: 'album' | 'playlist';
  id: number;
  name: string;
  subtitle: string;
  color: string | null;
  coverAlbumId: number | null;
  coverVersion: number;
  coverBlob?: Blob;
  trackIds: number[];
  size: number;
  downloadedAt: string;
}

class NadaOfflineDB extends Dexie {
  tracks!: Table<OfflineTrack, string>;
  collections!: Table<OfflineCollection, string>;

  constructor() {
    super('nada-offline');
    this.version(1).stores({
      tracks: 'key, userId, trackId',
      collections: 'key, userId, type, id',
    });
  }
}

export const offlineDb = new NadaOfflineDB();

export function trackKey(userId: number, trackId: number): string {
  return `${userId}:${trackId}`;
}

export function collectionKey(userId: number, type: 'album' | 'playlist', id: number): string {
  return `${userId}:${type}:${id}`;
}

export async function getOfflineTrack(
  userId: number,
  trackId: number,
): Promise<OfflineTrack | undefined> {
  return offlineDb.tracks.get(trackKey(userId, trackId));
}

export interface ResolvedSource {
  url: string;
  revoke: boolean;
}

export async function resolveTrackSource(track: Track, userId: number): Promise<ResolvedSource> {
  const downloaded = await getOfflineTrack(userId, track.id);
  if (downloaded) {
    return { url: URL.createObjectURL(downloaded.blob), revoke: true };
  }
  if (!navigator.onLine) {
    throw new Error('Track ini belum diunduh dan kamu sedang offline');
  }
  return { url: streamUrl(track.id), revoke: false };
}

export async function getOfflineCollection(
  userId: number,
  type: 'album' | 'playlist',
  id: number,
): Promise<OfflineCollection | undefined> {
  return offlineDb.collections.get(collectionKey(userId, type, id));
}

export async function getOfflineCollections(userId: number): Promise<OfflineCollection[]> {
  const items = await offlineDb.collections.where('userId').equals(userId).toArray();
  return items.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export async function getOfflineTracks(userId: number, ids: number[]): Promise<Track[]> {
  const rows = await offlineDb.tracks.bulkGet(ids.map((id) => trackKey(userId, id)));
  return rows
    .filter((row): row is OfflineTrack => Boolean(row))
    .map((row) => row.track);
}

export async function offlineAlbumDetail(
  userId: number,
  albumId: number,
): Promise<AlbumDetail | null> {
  const collection = await getOfflineCollection(userId, 'album', albumId);
  if (!collection) return null;
  const tracks = await getOfflineTracks(userId, collection.trackIds);
  return {
    album: {
      id: collection.id,
      title: collection.name,
      artistId: null,
      artistName: collection.subtitle,
      year: null,
      genre: null,
      color: collection.color,
      coverVersion: collection.coverVersion,
      trackCount: tracks.length,
      durationMs: tracks.reduce((total, track) => total + track.durationMs, 0),
      addedAt: collection.downloadedAt,
      isFavorite: false,
    },
    tracks,
    moreByArtist: [],
  };
}

export async function offlinePlaylistDetail(
  userId: number,
  playlistId: number,
): Promise<PlaylistDetail | null> {
  const collection = await getOfflineCollection(userId, 'playlist', playlistId);
  if (!collection) return null;
  const tracks = await getOfflineTracks(userId, collection.trackIds);
  return {
    id: collection.id,
    name: collection.name,
    description: '',
    ownerId: null,
    ownerName: null,
    isShared: false,
    visibility: 'private',
    isAuto: false,
    autoAdd: false,
    trackCount: tracks.length,
    durationMs: tracks.reduce((total, track) => total + track.durationMs, 0),
    updatedAt: collection.downloadedAt,
    coverAlbumId: collection.coverAlbumId,
    coverVersion: collection.coverVersion,
    color: collection.color,
    tracks: tracks.map((track, index) => ({
      ...track,
      itemId: index,
      position: index,
    })),
  };
}

export async function deleteOfflineCollection(
  userId: number,
  type: 'album' | 'playlist',
  id: number,
): Promise<void> {
  const key = collectionKey(userId, type, id);
  await offlineDb.collections.delete(key);
  const remaining = await offlineDb.collections.where('userId').equals(userId).toArray();
  const referenced = new Set<number>();
  for (const collection of remaining) {
    for (const trackId of collection.trackIds) referenced.add(trackId);
  }
  const tracks = await offlineDb.tracks.where('userId').equals(userId).toArray();
  const orphaned = tracks.filter((track) => !referenced.has(track.trackId));
  await offlineDb.tracks.bulkDelete(orphaned.map((track) => track.key));
}

export async function clearOfflineData(userId: number): Promise<void> {
  const collections = await offlineDb.collections.where('userId').equals(userId).toArray();
  await offlineDb.collections.bulkDelete(collections.map((collection) => collection.key));
  const tracks = await offlineDb.tracks.where('userId').equals(userId).toArray();
  await offlineDb.tracks.bulkDelete(tracks.map((track) => track.key));
}
