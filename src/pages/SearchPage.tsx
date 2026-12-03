import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Music2, Search as SearchIcon, X } from 'lucide-react';
import type { SearchResults, Track } from '../../shared/types';
import { api } from '../api';
import { t } from '../i18n';
import { AlbumCard } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyState } from '../components/EmptyState';
import { PlaylistCard } from '../components/PlaylistCard';
import { RowSkeleton } from '../components/Skeleton';
import { TrackRow } from '../components/TrackRow';
import { useDebounce } from '../lib/useDebounce';
import { useOnline } from '../lib/useOnline';
import { usePlayRadio } from '../player/actions';
import { usePlayer, useCurrentTrack } from '../player/store';

type Tab = 'all' | 'tracks' | 'albums' | 'artists' | 'playlists';

const RECENT_KEY = 'nada.searches';

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveRecent(query: string): void {
  const trimmed = query.trim();
  if (!trimmed) return;
  const next = [trimmed, ...readRecent().filter((item) => item !== trimmed)].slice(0, 8);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initial = params.get('q') ?? '';
  const [query, setQuery] = useState(initial);
  const debounced = useDebounce(query.trim(), 280);
  const [tab, setTab] = useState<Tab>('all');
  const [recent, setRecent] = useState(readRecent);
  const online = useOnline();
  const playRadio = usePlayRadio();
  const current = useCurrentTrack();

  useEffect(() => {
    if (debounced) setParams({ q: debounced }, { replace: true });
    else setParams({}, { replace: true });
  }, [debounced, setParams]);

  const search = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.get<SearchResults>(`/api/search?q=${encodeURIComponent(debounced)}`),
    enabled: online && debounced.length >= 2,
  });

  const genres = useQuery({
    queryKey: ['genres'],
    queryFn: () =>
      api.get<{ items: { genre: string; albumCount: number; color: string | null }[] }>('/api/genres'),
    enabled: online && debounced.length < 2,
  });

  const total = useMemo(() => {
    if (!search.data) return 0;
    return (
      search.data.tracks.length +
      search.data.albums.length +
      search.data.artists.length +
      search.data.playlists.length
    );
  }, [search.data]);

  function commit(queryValue: string) {
    setQuery(queryValue);
    saveRecent(queryValue);
    setRecent(readRecent());
  }

  function playTrack(track: Track) {
    if (current?.id === track.id) {
      usePlayer.getState().toggle();
      return;
    }
    void playRadio(track);
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'all', label: t('Semua') },
    { id: 'tracks', label: t('Lagu'), count: search.data?.tracks.length },
    { id: 'albums', label: t('Album (plural)'), count: search.data?.albums.length },
    { id: 'artists', label: t('Artist (plural)'), count: search.data?.artists.length },
    { id: 'playlists', label: t('Playlist (plural)'), count: search.data?.playlists.length },
  ];

  return (
    <div className="page page--search">
      <header className="search-header">
        <div className="search-field">
          <SearchIcon size={20} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Cari lagu, album, artist…')}
            autoFocus
            aria-label={t('Cari')}
          />
          {query && (
            <button type="button" className="icon-button icon-button--small" onClick={() => setQuery('')} aria-label={t('Bersihkan')}>
              <X size={17} />
            </button>
          )}
        </div>
      </header>

      {debounced.length < 2 ? (
        <div className="search-browse">
          {recent.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{t('Pencarian terakhir')}</h2>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    localStorage.removeItem(RECENT_KEY);
                    setRecent([]);
                  }}
                >
                  {t('Hapus')}
                </button>
              </div>
              <div className="chip-row">
                {recent.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="chip"
                    onClick={() => commit(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="section__header">
              <h2>{t('Jelajahi genre')}</h2>
            </div>
            {genres.isLoading ? (
              <div className="genre-grid">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="genre-tile skeleton" />
                ))}
              </div>
            ) : genres.data?.items.length ? (
              <div className="genre-grid">
                {genres.data.items.slice(0, 18).map((genre) => (
                  <Link
                    key={genre.genre}
                    to={`/library?tab=albums&genre=${encodeURIComponent(genre.genre)}`}
                    className="genre-tile"
                    style={{
                      background: genre.color
                        ? `linear-gradient(145deg, ${genre.color}, #15151f)`
                        : undefined,
                    }}
                  >
                    <span>{genre.genre}</span>
                    <small>{t('{count} album', { count: genre.albumCount })}</small>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">{t('Genre belum tersedia. Jalankan enrichment metadata di Pengaturan.')}</p>
            )}
          </section>
        </div>
      ) : search.isLoading ? (
        <RowSkeleton count={8} />
      ) : search.isError ? (
        <EmptyState
          icon={<Music2 size={30} />}
          title={t('Pencarian gagal')}
          message={search.error instanceof Error ? search.error.message : t('Coba lagi.')}
        />
      ) : total === 0 ? (
        <EmptyState
          icon={<SearchIcon size={30} />}
          title={t('Tidak ada hasil untuk “{query}”', { query: debounced })}
          message={t('Coba kata kunci lain, atau cek ejaan.')}
        />
      ) : (
        <>
          <div className="tabs tabs--search">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                className={tab === item.id ? 'is-active' : ''}
                onClick={() => setTab(item.id)}
              >
                {item.label}
                {item.count !== undefined && item.count > 0 && <span>{item.count}</span>}
              </button>
            ))}
          </div>

          {(tab === 'all' || tab === 'tracks') && search.data!.tracks.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{t('Lagu')}</h2>
              </div>
              <div className="track-list">
                {search.data!.tracks.slice(0, tab === 'all' ? 5 : 30).map((track, index) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={index}
                    showAlbum
                    showCover
                    onPlay={() => {
                      commit(debounced);
                      playTrack(track);
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'albums') && search.data!.albums.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{t('Album (plural)')}</h2>
              </div>
              <div className="card-grid">
                {search.data!.albums.slice(0, tab === 'all' ? 4 : 24).map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'artists') && search.data!.artists.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{t('Artist (plural)')}</h2>
              </div>
              <div className="card-grid">
                {search.data!.artists.slice(0, tab === 'all' ? 4 : 24).map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'playlists') && search.data!.playlists.length > 0 && (
            <section className="section">
              <div className="section__header">
                <h2>{t('Playlist (plural)')}</h2>
              </div>
              <div className="card-grid">
                {search.data!.playlists.slice(0, tab === 'all' ? 4 : 24).map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
