import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Heart, Music2, Sparkles } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { HomeData, DailyMix } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { AlbumCard } from '../components/AlbumCard';
import { DailyMixCard } from '../components/DailyMixCard';
import { EmptyState } from '../components/EmptyState';
import { PlaylistCard } from '../components/PlaylistCard';
import { Section } from '../components/Section';
import { CardSkeleton } from '../components/Skeleton';
import { TrackCard } from '../components/TrackCard';
import { greeting } from '../lib/display';
import { useI18n } from '../i18n';
import { useOnline } from '../lib/useOnline';
import { getOfflineCollections } from '../offline/db';
import { usePlayer } from '../player/store';

export function HomePage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const online = useOnline();
  const current = usePlayer((state) => state.queue[state.index]);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const home = useQuery({
    queryKey: ['home'],
    queryFn: () => api.get<HomeData>('/api/home'),
    enabled: online,
  });
  const mixes = useQuery({
    queryKey: ['mixes'],
    queryFn: () => api.get<{ items: DailyMix[] }>('/api/mixes'),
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
            <h1>{t('Mode offline')}</h1>
            <p className="muted">{t('Kamu sedang offline. Koleksi di bawah bisa diputar.')}</p>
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
            title={t('Belum ada unduhan')}
            message={t('Sambungkan internet dan unduh album atau playlist dari halaman Downloads.')}
            action={
              <Link to="/downloads" className="button button--primary">
                {t('Buka Downloads')}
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
          <h1>{t(greeting())}</h1>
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
          title={t('Gagal memuat beranda')}
          message={home.error instanceof Error ? home.error.message : t('Coba muat ulang.')}
          action={
            <button type="button" className="button button--primary" onClick={() => void home.refetch()}>
              {t('Coba lagi')}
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
          <p className="eyebrow">{t(greeting())}</p>
          <h1>{t('Siap mendengarkan?')}</h1>
          <p className="muted">
            {t('{count} album terbaru, {likedCount} lagu disukai.', {
              count: data.recentlyAdded.length,
              likedCount: data.likedCount,
            })}
          </p>
        </div>
        <div className="home-actions">
          <Link to="/liked" className="quick-tile quick-tile--liked">
            <span className="quick-tile__icon">
              <Heart size={22} fill="currentColor" />
            </span>
            <span>
              <strong>{t('Liked Songs')}</strong>
              <small>{t('{count} lagu', { count: data.likedCount })}</small>
            </span>
          </Link>
          <Link to="/downloads" className="quick-tile">
            <span className="quick-tile__icon">
              <Download size={22} />
            </span>
            <span>
              <strong>{t('Downloads')}</strong>
              <small>{t('Putar offline')}</small>
            </span>
          </Link>
          <Link to="/car" className="quick-tile">
            <span className="quick-tile__icon">
              <Sparkles size={22} />
            </span>
            <span>
              <strong>{t('Car Mode')}</strong>
              <small>{t('Kontrol besar')}</small>
            </span>
          </Link>
        </div>
      </header>

      {current && (
        <div className="now-strip">
          <div>
            <span className="eyebrow">{t('Sedang diputar')}</span>
            <strong>{current.title}</strong>
            <span className="muted">{current.artistName}</span>
          </div>
          <button
            type="button"
            className="button button--soft"
            onClick={() => usePlayer.getState().toggle()}
          >
            {isPlaying ? t('Jeda') : t('Lanjutkan')}
          </button>
        </div>
      )}

      {mixes.data?.items.length ? (
        <Section
          title={t('Daily Mix')}
          subtitle={t('Dibuat dari kebiasaan mendengarkanmu')}
        >
          <div className="card-row">
            {mixes.data.items.map((mix) => (
              <DailyMixCard key={mix.id} mix={mix} />
            ))}
          </div>
        </Section>
      ) : null}

      {data.recentlyPlayed.length > 0 && (
        <Section title={t('Baru diputar')} action={<span className="muted">{t('Terakhir kamu dengarkan')}</span>}>
          <div className="card-row">
            {data.recentlyPlayed.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        </Section>
      )}

      <Section
        title={t('Baru ditambahkan')}
        action={
          <Link to="/library?tab=albums&sort=recent" className="text-link">
            {t('Lihat semua')}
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
          title={t('Playlist kamu')}
          action={
            <Link to="/library?tab=playlists" className="text-link">
              {t('Lihat semua')}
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
        <Section title={t('Paling sering diputar')}>
          <div className="card-row">
            {data.mostPlayed.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        </Section>
      )}

      <Section title={t('Temukan lagi')} subtitle={t('Album yang belum kamu sentuh belakangan ini')}>
        <div className="card-row">
          {data.discover.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      </Section>

      {data.recentlyAdded.length === 0 && (
        <EmptyState
          icon={<Music2 size={30} />}
          title={t('Library masih kosong')}
          message={t('Tambahkan musik ke folder library, lalu jalankan scan dari Pengaturan.')}
        />
      )}
    </div>
  );
}
