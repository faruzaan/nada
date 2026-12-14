import { t } from '../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Heart, Library, ListMusic, Music2, Upload } from 'lucide-react';
import type {
  AlbumSummary,
  ArtistSummary,
  Paginated,
  PlaylistFolder,
  PlaylistSummary,
  Track,
} from '../../shared/types';
import { api, queryString } from '../api';
import { useAuth } from '../auth';
import { AlbumCard } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyState } from '../components/EmptyState';
import { ImportPlaylistModal } from '../components/ImportPlaylistModal';
import { PlaylistCard } from '../components/PlaylistCard';
import { CardSkeleton, RowSkeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { useOnline } from '../lib/useOnline';
import { getOfflineCollections } from '../offline/db';
import { toast } from '../ui/toast';

type Tab = 'albums' | 'artists' | 'songs' | 'playlists' | 'downloaded';

const TABS: { id: Tab; label: string }[] = [
  { id: 'albums', label: 'Album (plural)' },
  { id: 'artists', label: 'Artist (plural)' },
  { id: 'songs', label: 'Lagu' },
  { id: 'playlists', label: 'Playlist (plural)' },
  { id: 'downloaded', label: 'Offline' },
];

function Sentinel({ onVisible, disabled }: { onVisible: () => void; disabled: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || disabled) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onVisible();
      },
      { rootMargin: '500px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisible, disabled]);
  return <div ref={ref} className="sentinel" aria-hidden="true" />;
}

export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const tab = (params.get('tab') as Tab | null) ?? 'albums';
  const genre = params.get('genre');
  const year = params.get('year') ?? '';
  const favoriteOnly = params.get('favorite') === '1';
  const lyricsOnly = params.get('lyrics') === '1';
  const folderFilter = params.get('folder') ?? '';
  const sort = params.get('sort') ?? (tab === 'songs' ? 'title' : 'recent');
  const online = useOnline();
  const { user } = useAuth();
  const [importOpen, setImportOpen] = useState(false);

  const health = useQuery({
    queryKey: ['health'],
    queryFn: () =>
      api.get<{ tracks: number; albums: number; artists: number }>('/api/health'),
    enabled: online,
  });

  const setTab = (next: Tab) => {
    const nextParams = new URLSearchParams();
    nextParams.set('tab', next);
    if (next === 'songs') nextParams.set('sort', 'title');
    else if (next === 'albums') nextParams.set('sort', 'recent');
    else if (next === 'artists') nextParams.set('sort', 'name');
    setParams(nextParams);
  };

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  const albums = useInfiniteQuery({
    queryKey: ['library-albums', sort, genre],
    queryFn: ({ pageParam }) =>
      api.get<Paginated<AlbumSummary>>(
        `/api/albums${queryString({ sort, genre, limit: 60, offset: pageParam })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    enabled: online && tab === 'albums',
  });

  const artists = useInfiniteQuery({
    queryKey: ['library-artists', sort],
    queryFn: ({ pageParam }) =>
      api.get<Paginated<ArtistSummary>>(
        `/api/artists${queryString({ sort, limit: 80, offset: pageParam })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    enabled: online && tab === 'artists',
  });

  const songs = useInfiniteQuery({
    queryKey: ['library-songs', sort, genre, year, favoriteOnly, lyricsOnly],
    queryFn: ({ pageParam }) =>
      api.get<Paginated<Track>>(
        `/api/tracks${queryString({
          sort,
          genre,
          year: year || undefined,
          favorite: favoriteOnly ? 1 : undefined,
          hasLyrics: lyricsOnly ? 1 : undefined,
          limit: 100,
          offset: pageParam,
        })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
    enabled: online && tab === 'songs',
  });

  const genres = useQuery({
    queryKey: ['genres'],
    queryFn: () =>
      api.get<{ items: { genre: string; albumCount: number; color: string | null }[] }>(
        '/api/genres',
      ),
    enabled: online && (tab === 'songs' || tab === 'albums'),
  });

  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<{ items: PlaylistSummary[] }>('/api/playlists'),
    enabled: online && tab === 'playlists',
  });

  const publicLiked = useQuery({
    queryKey: ['public-liked'],
    queryFn: () =>
      api.get<{ items: { userId: number; username: string; trackCount: number }[] }>(
        '/api/favorites/public',
      ),
    enabled: online && tab === 'playlists',
  });

  const folders = useQuery({
    queryKey: ['playlist-folders'],
    queryFn: () => api.get<{ items: PlaylistFolder[] }>('/api/playlist-folders'),
    enabled: online && tab === 'playlists',
  });

  const offlineCollections = useLiveQuery(
    () => (user ? getOfflineCollections(user.id) : Promise.resolve([])),
    [user?.id],
  );

  const loadMoreAlbums = useCallback(() => {
    if (albums.hasNextPage && !albums.isFetchingNextPage) void albums.fetchNextPage();
  }, [albums]);
  const loadMoreArtists = useCallback(() => {
    if (artists.hasNextPage && !artists.isFetchingNextPage) void artists.fetchNextPage();
  }, [artists]);
  const loadMoreSongs = useCallback(() => {
    if (songs.hasNextPage && !songs.isFetchingNextPage) void songs.fetchNextPage();
  }, [songs]);

  const albumItems = albums.data?.pages.flatMap((page) => page.items) ?? [];
  const artistItems = artists.data?.pages.flatMap((page) => page.items) ?? [];
  const songItems = songs.data?.pages.flatMap((page) => page.items) ?? [];
  const playlistItems = playlists.data?.items ?? [];
  const visiblePlaylists = folderFilter
    ? playlistItems.filter(
        (playlist) =>
          (playlist.role === 'owner' || playlist.role === 'editor') &&
          (folderFilter === 'none'
            ? playlist.folderId == null
            : String(playlist.folderId) === folderFilter),
      )
    : playlistItems;

  async function createFolder() {
    const folderName = window.prompt(t('Nama folder'));
    if (!folderName?.trim()) return;
    try {
      await api.post('/api/playlist-folders', { name: folderName.trim() });
      await queryClient.invalidateQueries({ queryKey: ['playlist-folders'] });
      toast(t('Folder dibuat'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat folder'), 'error');
    }
  }

  return (
    <div className="page page--library">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('Koleksi')}</p>
          <h1>{t('Library kamu')}</h1>
          <p className="muted">
            {online
              ? t('{albumCount} album · {artistCount} artist · {trackCount} lagu', {
                  albumCount: health.data?.albums ?? 0,
                  artistCount: health.data?.artists ?? 0,
                  trackCount: health.data?.tracks ?? 0,
                })
              : t('Mode offline — hanya koleksi terunduh yang tampil.')}
          </p>
        </div>
        <div className="library-sort">
          {tab === 'playlists' && (
            <button
              type="button"
              className="button button--soft"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={16} /> {t('Import CSV')}
            </button>
          )}
          {tab !== 'playlists' && tab !== 'downloaded' && (
            <label>
              Urutkan
              <select
                value={sort}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  next.set('sort', event.target.value);
                  setParams(next);
                }}
              >
                {tab === 'albums' && (
                  <>
                    <option value="recent">{t('Terbaru')}</option>
                    <option value="title">{t('Judul')}</option>
                    <option value="artist">{t('Artist')}</option>
                    <option value="year">{t('Tahun')}</option>
                  </>
                )}
                {tab === 'artists' && (
                  <>
                    <option value="name">{t('Nama')}</option>
                    <option value="recent">{t('Terbaru')}</option>
                  </>
                )}
                {tab === 'songs' && (
                  <>
                    <option value="title">{t('Judul')}</option>
                    <option value="album">{t('Album')}</option>
                    <option value="recent">{t('Terbaru')}</option>
                    <option value="played">{t('Paling sering')}</option>
                  </>
                )}
              </select>
            </label>
          )}
        </div>
      </header>

      <div className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'is-active' : ''}
            onClick={() => setTab(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {(tab === 'songs' || tab === 'albums') && (
        <div className="library-filters">
          <select
            value={genre ?? ''}
            onChange={(event) => setParam('genre', event.target.value || null)}
            aria-label={t('Genre')}
          >
            <option value="">{t('Semua genre')}</option>
            {(genres.data?.items ?? []).map((item) => (
              <option key={item.genre} value={item.genre}>
                {item.genre}
              </option>
            ))}
          </select>
          {tab === 'songs' && (
            <>
              <input
                className="library-filters__year"
                value={year}
                onChange={(event) => {
                  const value = event.target.value.replace(/\D/g, '').slice(0, 4);
                  setParam('year', value || null);
                }}
                placeholder={t('Tahun')}
                inputMode="numeric"
                maxLength={4}
                aria-label={t('Tahun')}
              />
              <button
                type="button"
                className={`filter-chip ${favoriteOnly ? 'is-active' : ''}`}
                onClick={() => setParam('favorite', favoriteOnly ? null : '1')}
              >
                {t('Favorit')}
              </button>
              <button
                type="button"
                className={`filter-chip ${lyricsOnly ? 'is-active' : ''}`}
                onClick={() => setParam('lyrics', lyricsOnly ? null : '1')}
              >
                {t('Ada lirik')}
              </button>
            </>
          )}
        </div>
      )}

      {genre && tab === 'albums' && (
        <div className="filter-chip-row">
          <span className="filter-chip">
            Genre: {genre}
            <button
              type="button"
              onClick={() => {
                const next = new URLSearchParams(params);
                next.delete('genre');
                setParams(next);
              }}
            >
              ×
            </button>
          </span>
        </div>
      )}

      {!online && tab !== 'downloaded' && (
        <EmptyState
          icon={<Download size={30} />}
          title={t('Kamu sedang offline')}
          message={t('Buka tab Offline untuk memutar koleksi yang sudah diunduh.')}
          action={
            <button type="button" className="button button--primary" onClick={() => setTab('downloaded')}>
              {t('Lihat unduhan')}
            </button>
          }
        />
      )}

      {online && tab === 'albums' && (
        <>
          {albums.isLoading ? (
            <div className="card-grid">
              {Array.from({ length: 12 }).map((_, index) => (
                <CardSkeleton key={index} />
              ))}
            </div>
          ) : albumItems.length ? (
            <>
              <div className="card-grid">
                {albumItems.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
              <Sentinel onVisible={loadMoreAlbums} disabled={!albums.hasNextPage} />
              {albums.isFetchingNextPage && <p className="muted center">{t('Memuat…')}</p>}
            </>
          ) : (
            <EmptyState icon={<Music2 size={30} />} title={t('Belum ada album')} />
          )}
        </>
      )}

      {online && tab === 'artists' && (
        <>
          {artists.isLoading ? (
            <div className="card-grid">
              {Array.from({ length: 12 }).map((_, index) => (
                <CardSkeleton key={index} />
              ))}
            </div>
          ) : artistItems.length ? (
            <>
              <div className="card-grid">
                {artistItems.map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
              <Sentinel onVisible={loadMoreArtists} disabled={!artists.hasNextPage} />
              {artists.isFetchingNextPage && <p className="muted center">{t('Memuat…')}</p>}
            </>
          ) : (
            <EmptyState icon={<Music2 size={30} />} title={t('Belum ada artist')} />
          )}
        </>
      )}

      {online && tab === 'songs' && (
        <>
          {songs.isLoading ? (
            <RowSkeleton count={12} />
          ) : songItems.length ? (
            <>
              <TrackList tracks={songItems} contextLabel={t('Semua lagu')} showAlbum showCover />
              <Sentinel onVisible={loadMoreSongs} disabled={!songs.hasNextPage} />
              {songs.isFetchingNextPage && <p className="muted center">{t('Memuat…')}</p>}
            </>
          ) : (
            <EmptyState icon={<Music2 size={30} />} title={t('Belum ada lagu')} />
          )}
        </>
      )}

      {online && tab === 'playlists' && (
        <>
          <div className="folder-row">
            <button
              type="button"
              className={`folder-chip ${!folderFilter ? 'is-active' : ''}`}
              onClick={() => setParam('folder', null)}
            >
              {t('Semua playlist')}
            </button>
            <button
              type="button"
              className={`folder-chip ${folderFilter === 'none' ? 'is-active' : ''}`}
              onClick={() => setParam('folder', 'none')}
            >
              {t('Tanpa folder')}
            </button>
            {(folders.data?.items ?? []).map((folder) => (
              <button
                key={folder.id}
                type="button"
                className={`folder-chip ${folderFilter === String(folder.id) ? 'is-active' : ''}`}
                onClick={() => setParam('folder', String(folder.id))}
              >
                {folder.name}
                <span>{folder.playlistCount}</span>
              </button>
            ))}
            <button
              type="button"
              className="folder-chip folder-chip--add"
              onClick={() => void createFolder()}
            >
              + {t('Folder baru')}
            </button>
          </div>
          {publicLiked.data?.items.length ? (
            <section className="section">
              <div className="section__header">
                <h2>{t('Public liked songs')}</h2>
              </div>
              <div className="card-grid">
                {publicLiked.data.items.map((item) => (
                  <Link
                    key={item.userId}
                    to={`/liked/${item.userId}`}
                    className="media-card user-liked-card"
                  >
                    <div className="media-card__art user-liked-card__art">
                      <Heart size={44} fill="currentColor" />
                    </div>
                    <div className="media-card__title">{item.username}</div>
                    <div className="media-card__sub">
                      {t('{count} lagu', { count: item.trackCount })}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
          {playlists.isLoading ? (
            <div className="card-grid">
              {Array.from({ length: 8 }).map((_, index) => (
                <CardSkeleton key={index} />
              ))}
            </div>
          ) : visiblePlaylists.length ? (
            <div className="card-grid">
              {visiblePlaylists.map((playlist) => (
                <PlaylistCard key={playlist.id} playlist={playlist} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<ListMusic size={30} />}
              title={folderFilter ? t('Folder ini kosong') : t('Belum ada playlist')}
              message={folderFilter ? t('Pindahkan playlist ke folder ini.') : t('Buat playlist dari sidebar.')}
            />
          )}
        </>
      )}

      {tab === 'downloaded' && (
        <>
          {offlineCollections?.length ? (
            <div className="card-grid">
              {offlineCollections.map((collection) => (
                <Link
                  key={collection.key}
                  to={
                    collection.type === 'album'
                      ? `/album/${collection.id}`
                      : `/playlist/${collection.id}`
                  }
                  className="media-card offline-card"
                >
                  <div
                    className="offline-card__art"
                    style={{
                      background: collection.color
                        ? `linear-gradient(145deg, ${collection.color}, #15151f)`
                        : undefined,
                    }}
                  >
                    {collection.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="media-card__title">{collection.name}</div>
                  <div className="media-card__sub">
                    {collection.type === 'album' ? t('Album (singular)') : t('Playlist (singular)')} ·{' '}
                    {t('{count} lagu', { count: collection.trackIds.length })}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Library size={30} />}
              title={t('Belum ada unduhan')}
              message={t('Unduh album atau playlist untuk mendengarkan tanpa internet.')}
              action={
                <Link to="/downloads" className="button button--primary">
                  {t('Buka Downloads')}
                </Link>
              }
            />
          )}
        </>
      )}

      <ImportPlaylistModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
