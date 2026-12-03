import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Heart, Music2, Sparkles } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { HomeData } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { AlbumCard } from '../components/AlbumCard';
import { EmptyState } from '../components/EmptyState';
import { PlaylistCard } from '../components/PlaylistCard';
import { Section } from '../components/Section';
import { CardSkeleton } from '../components/Skeleton';
import { TrackCard } from '../components/TrackCard';
import { greeting } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { getOfflineCollections } from '../offline/db';
import { usePlayer } from '../player/store';

export function HomePage() {
  const { user } = useAuth();
  const online = useOnline();
  const current = usePlayer((state) => state.queue[state.index]);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const home = useQuery({
    queryKey: ['home'],
    queryFn: () => api.get<HomeData>('/api/home'),
    enabled: online,
  });
  const offlineCollections = useLiveQuery(
    () => (user ? getOfflineCollections(user.id) : Promise.resolve([])),
    [user?.id],
  );

  if (!online) {
    return (
      <div className="page">
        <header className="page-header">
          <div>
            <h1>Mode offline</h1>
            <p className="muted">Kamu sedang offline. Ini koleksi yang tersedia.</p>
          </div>
        </header>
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
                className="offline-card"
              >
                <div
                  className="offline-card__art"
                  style={{
                    background: collection.color
                      ? `linear-gradient(145deg, ${collection.color}, #111118)`
                      : undefined,
                  }}
                >
                  {collection.name.slice(0, 2).toUpperCase()}
                </div>
                <strong>{collection.name}</strong>
                <span>{collection.subtitle}</span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Download size={30} />}
            title="Belum ada unduhan"
            message="Sambungkan internet dan unduh album atau playlist dari halaman Downloads."
            action={
              <Link to="/downloads" className="button button--primary">
                Buka Downloads
              </Link>
            }
          />
        )}
      </div>
    );
  }

  if (home.isLoading) {
    return (
      <div className="page">
        <div className="page-header">
          <h1>{greeting()}</h1>
        </div>
        <div className="card-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <CardSkeleton key={index} />
          ))}
        </div>
      </div>
    );
  }

  if (home.isError || !home.data) {
    return (
      <div className="page">
        <EmptyState
          icon={<Music2 size={30} />}
          title="Gagal memuat beranda"
          message={home.error instanceof Error ? home.error.message : 'Coba muat ulang.'}
          action={
            <button type="button" className="button button--primary" onClick={() => void home.refetch()}>
              Coba lagi
            </button>
          }
        />
      </div>
    );
  }

  const data = home.data;

  return (
    <div className="page page--home">
      <header className="page-header page-header--hero">
        <div>
          <p className="eyebrow">{greeting()}</p>
          <h1>Siap mendengarkan?</h1>
          <p className="muted">
            {data.recentlyAdded.length} album terbaru, {data.likedCount} lagu disukai.
          </p>
        </div>
        <div className="home-actions">
          <Link to="/liked" className="quick-tile quick-tile--liked">
            <span className="quick-tile__icon">
              <Heart size={22} fill="currentColor" />
            </span>
            <span>
              <strong>Liked Songs</strong>
              <small>{data.likedCount} lagu</small>
            </span>
          </Link>
          <Link to="/downloads" className="quick-tile">
            <span className="quick-tile__icon">
              <Download size={22} />
            </span>
            <span>
              <strong>Downloads</strong>
              <small>Putar offline</small>
            </span>
          </Link>
          <Link to="/car" className="quick-tile">
            <span className="quick-tile__icon">
              <Sparkles size={22} />
            </span>
            <span>
              <strong>Car Mode</strong>
              <small>Kontrol besar</small>
            </span>
          </Link>
        </div>
      </header>

      {current && (
        <div className="now-strip">
          <div>
            <span className="eyebrow">Sedang diputar</span>
            <strong>{current.title}</strong>
            <span className="muted">{current.artistName}</span>
          </div>
          <button
            type="button"
            className="button button--soft"
            onClick={() => usePlayer.getState().toggle()}
          >
            {isPlaying ? 'Jeda' : 'Lanjutkan'}
          </button>
        </div>
      )}

      {data.recentlyPlayed.length > 0 && (
        <Section title="Baru diputar" action={<span className="muted">Terakhir kamu dengarkan</span>}>
          <div className="card-row">
            {data.recentlyPlayed.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Baru ditambahkan"
        action={
          <Link to="/library?tab=albums&sort=recent" className="text-link">
            Lihat semua
          </Link>
        }
      >
        <div className="card-row">
          {data.recentlyAdded.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      </Section>

      {data.playlists.length > 0 && (
        <Section
          title="Playlist kamu"
          action={
            <Link to="/library?tab=playlists" className="text-link">
              Lihat semua
            </Link>
          }
        >
          <div className="card-row">
            {data.playlists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} />
            ))}
          </div>
        </Section>
      )}

      {data.mostPlayed.length > 0 && (
        <Section title="Paling sering diputar">
          <div className="card-row">
            {data.mostPlayed.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Temukan lagi" subtitle="Album yang belum kamu sentuh belakangan ini">
        <div className="card-row">
          {data.discover.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      </Section>

      {data.recentlyAdded.length === 0 && (
        <EmptyState
          icon={<Music2 size={30} />}
          title="Library masih kosong"
          message="Tambahkan musik ke folder library, lalu jalankan scan dari Pengaturan."
        />
      )}
    </div>
  );
}
