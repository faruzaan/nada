import { t } from '../i18n';
import { useQuery } from '@tanstack/react-query';
import { Heart, Play, Shuffle } from 'lucide-react';
import type { Track } from '../../shared/types';
import { api } from '../api';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { PlayButton } from '../components/PlayButton';
import { RowSkeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { formatLongDuration } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { usePlayLiked } from '../player/actions';
import { useCurrentTrack, usePlayer } from '../player/store';

export function LikedPage() {
  const online = useOnline();
  const playLiked = usePlayLiked();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const query = useQuery({
    queryKey: ['liked'],
    queryFn: () => api.get<{ items: Track[] }>('/api/favorites/tracks'),
    enabled: online,
  });
  const tracks = query.data?.items ?? [];
  const playing = Boolean(current && tracks.some((track) => track.id === current.id) && isPlaying);
  const duration = tracks.reduce((total, track) => total + track.durationMs, 0);
  const covers = tracks.slice(0, 4);

  if (!online) {
    return (
      <EmptyState
        icon={<Heart size={30} />}
        title={t('Liked Songs butuh koneksi')}
        message={t('Unduh album atau playlist untuk mendengarkan offline.')}
      />
    );
  }

  if (query.isLoading) {
    return (
      <div className="page">
        <div className="liked-hero">
          <div className="liked-hero__cover">
            <Heart size={48} fill="currentColor" />
          </div>
          <div>
            <h1>{t('Liked Songs')}</h1>
          </div>
        </div>
        <RowSkeleton count={10} />
      </div>
    );
  }

  return (
    <div className="page page--liked">
      <header className="liked-hero">
        <div className="liked-hero__cover">
          {covers.length > 0 ? (
            <div className={`liked-hero__mosaic liked-hero__mosaic--${covers.length}`}>
              {covers.map((track) => (
                <Cover
                  key={track.id}
                  albumId={track.albumId}
                  version={track.coverVersion}
                  color={track.color}
                  title={track.albumTitle}
                  size={320}
                  priority
                />
              ))}
            </div>
          ) : (
            <Heart size={52} fill="currentColor" />
          )}
        </div>
        <div className="liked-hero__info">
          <span className="eyebrow">{t('Playlist')}</span>
          <h1>{t('Liked Songs')}</h1>
          <div className="liked-hero__meta">
            <span>{t('{count} lagu', { count: tracks.length })}</span>
            <span>{formatLongDuration(duration)}</span>
          </div>
          <div className="liked-hero__actions">
            <PlayButton
              playing={playing}
              size="lg"
              onClick={() => {
                if (playing) usePlayer.getState().toggle();
                else void playLiked();
              }}
            />
            <button type="button" className="button button--soft" onClick={() => void playLiked(true)}>
              <Shuffle size={17} /> {t('Acak')}
            </button>
            {tracks.length > 0 && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => usePlayer.getState().playQueue(tracks, 0, 'Liked Songs')}
              >
                <Play size={16} /> {t('Putar semua')}
              </button>
            )}
          </div>
        </div>
      </header>

      {tracks.length === 0 ? (
        <EmptyState
          icon={<Heart size={30} />}
          title={t('Belum ada lagu disukai')}
          message={t('Tekan ikon hati pada lagu mana pun untuk menyimpannya di sini.')}
        />
      ) : (
        <TrackList tracks={tracks} contextLabel="Liked Songs" showAlbum showCover />
      )}
    </div>
  );
}
