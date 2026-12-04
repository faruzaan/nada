import { t } from '../i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe2, Heart, Lock, Play, Shuffle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Track, User, Visibility } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { PlayButton } from '../components/PlayButton';
import { ShareButton } from '../components/ShareButton';
import { RowSkeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { formatLongDuration } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { useCurrentTrack, usePlayer } from '../player/store';
import { toast } from '../ui/toast';

interface LikedResponse {
  items: Track[];
  user?: {
    id: number;
    username: string;
    likedVisibility: Visibility;
  };
}

function shuffleTracks(tracks: Track[]): Track[] {
  const copy = [...tracks];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[random]] = [copy[random]!, copy[index]!];
  }
  return copy;
}

export function LikedPage() {
  const { userId } = useParams();
  const viewedId = userId ? Number(userId) : null;
  const { user, setUser } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const isOwn = !viewedId || viewedId === user?.id;
  const [visibilityBusy, setVisibilityBusy] = useState(false);

  const query = useQuery({
    queryKey: ['liked', isOwn ? user?.id : viewedId],
    queryFn: () =>
      isOwn
        ? api.get<LikedResponse>('/api/favorites/tracks')
        : api.get<LikedResponse>(`/api/favorites/users/${viewedId}/tracks`),
    enabled: online && Boolean(user) && (isOwn || Boolean(viewedId)),
    retry: false,
  });

  const tracks = query.data?.items ?? [];
  const ownerName = isOwn ? user?.username : query.data?.user?.username;
  const visibility = user?.likedVisibility ?? 'private';
  const playing = Boolean(current && tracks.some((track) => track.id === current.id) && isPlaying);
  const duration = tracks.reduce((total, track) => total + track.durationMs, 0);
  const covers = tracks.slice(0, 4);

  async function toggleVisibility() {
    const next: Visibility = visibility === 'public' ? 'private' : 'public';
    setVisibilityBusy(true);
    try {
      const response = await api.patch<{ user: User }>('/api/auth/privacy', {
        likedVisibility: next,
      });
      setUser(response.user);
      await queryClient.invalidateQueries({ queryKey: ['public-liked'] });
      toast(
        next === 'public'
          ? t('Liked Songs sekarang publik')
          : t('Liked Songs sekarang privat'),
        'success',
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mengubah visibilitas'), 'error');
    } finally {
      setVisibilityBusy(false);
    }
  }

  function play(shuffle = false) {
    if (tracks.length === 0) {
      toast(t('Belum ada lagu yang disukai'), 'info');
      return;
    }
    const queue = shuffle ? shuffleTracks(tracks) : tracks;
    usePlayer
      .getState()
      .playQueue(
        queue,
        0,
        isOwn ? 'Liked Songs' : t('Liked Songs oleh {name}', { name: ownerName ?? '' }),
      );
  }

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

  if (query.isError) {
    return (
      <EmptyState
        icon={<Lock size={30} />}
        title={t('Liked Songs ini privat')}
        message={t('User ini belum membuka Liked Songs-nya untuk publik.')}
      />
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
          <span className="eyebrow">{isOwn ? t('Playlist') : t('Playlist publik')}</span>
          <h1>{t('Liked Songs')}</h1>
          {!isOwn && (
            <p className="muted">
              {t('Oleh {name}', { name: ownerName ?? '' })}{' '}
              {ownerName && (
                <Link to={`/u/${encodeURIComponent(ownerName)}`} className="link-subtle">
                  {t('Lihat profil')}
                </Link>
              )}
            </p>
          )}
          <div className="liked-hero__meta">
            <span>{t('{count} lagu', { count: tracks.length })}</span>
            <span>{formatLongDuration(duration)}</span>
            {isOwn && (
              <button
                type="button"
                className="liked-visibility"
                onClick={() => void toggleVisibility()}
                disabled={visibilityBusy}
                title={t('Ubah visibilitas Liked Songs')}
              >
                {visibility === 'public' ? <Globe2 size={13} /> : <Lock size={13} />}
                {visibility === 'public' ? t('Public') : t('Private')}
              </button>
            )}
          </div>
          <div className="liked-hero__actions">
            <PlayButton playing={playing} size="lg" onClick={() => play(false)} />
            <button type="button" className="button button--soft" onClick={() => play(true)}>
              <Shuffle size={17} /> {t('Acak')}
            </button>
            {tracks.length > 0 && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => play(false)}
              >
                <Play size={16} /> {t('Putar semua')}
              </button>
            )}
            {isOwn && visibility === 'public' && user && (
              <ShareButton path={`/liked/${user.id}`} />
            )}
          </div>
        </div>
      </header>

      {tracks.length === 0 ? (
        <EmptyState
          icon={<Heart size={30} />}
          title={t('Belum ada lagu disukai')}
          message={
            isOwn
              ? t('Tekan ikon hati pada lagu mana pun untuk menyimpannya di sini.')
              : t('User ini belum menyukai lagu.')
          }
        />
      ) : (
        <TrackList
          tracks={tracks}
          contextLabel={isOwn ? 'Liked Songs' : t('Liked Songs oleh {name}', { name: ownerName ?? '' })}
          showAlbum
          showCover
        />
      )}
    </div>
  );
}
