import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Heart, ListMusic, Music2 } from 'lucide-react';
import type { PlaylistSummary, Visibility } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { EmptyState } from '../components/EmptyState';
import { PlaylistCard } from '../components/PlaylistCard';
import { ShareButton } from '../components/ShareButton';
import { useI18n } from '../i18n';

interface PublicProfile {
  user: {
    id: number;
    username: string;
    likedVisibility: Visibility;
  };
  playlists: PlaylistSummary[];
  likedCount: number;
  canViewLiked: boolean;
  isSelf: boolean;
}

export function ProfilePage() {
  const { username = '' } = useParams();
  const { user: currentUser } = useAuth();
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['profile', username],
    queryFn: () => api.get<PublicProfile>(`/api/profiles/${encodeURIComponent(username)}`),
    enabled: username.length > 0,
    retry: false,
  });

  if (query.isLoading) {
    return (
      <div className="page page--profile">
        <div className="profile-hero profile-hero--loading">
          <div className="profile-hero__avatar">{username.slice(0, 1).toUpperCase()}</div>
          <div>
            <h1>{username}</h1>
            <p className="muted">{t('Memuat profil…')}</p>
          </div>
        </div>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        icon={<Music2 size={30} />}
        title={t('Profil tidak ditemukan')}
        message={t('User ini tidak ada atau profilnya tidak bisa diakses.')}
      />
    );
  }

  const profile = query.data;
  const isSelf = profile.isSelf || profile.user.id === currentUser?.id;
  const playlistCount = profile.playlists.length;

  return (
    <div className="page page--profile">
      <header className="profile-hero">
        <div className="profile-hero__avatar">
          {profile.user.username.slice(0, 1).toUpperCase()}
        </div>
        <div className="profile-hero__info">
          <span className="eyebrow">{t('Profil publik')}</span>
          <h1>{profile.user.username}</h1>
          <div className="profile-hero__meta">
            <span>{t('{count} playlist publik', { count: playlistCount })}</span>
            {profile.canViewLiked && (
              <span>{t('{count} lagu disukai', { count: profile.likedCount })}</span>
            )}
            <span>
              {profile.user.likedVisibility === 'public' ? t('Liked Songs publik') : t('Liked Songs privat')}
            </span>
          </div>
          <div className="profile-hero__actions">
            <ShareButton path={`/u/${profile.user.username}`} />
            {isSelf && (
              <Link to="/settings" className="button button--ghost">
                {t('Kelola profil')}
              </Link>
            )}
          </div>
        </div>
      </header>

      {profile.canViewLiked && profile.likedCount > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Liked Songs')}</h2>
            <Link to={`/liked/${profile.user.id}`} className="text-link">
              {t('Lihat semua')}
            </Link>
          </div>
          <Link to={`/liked/${profile.user.id}`} className="profile-liked-card">
            <span className="profile-liked-card__icon">
              <Heart size={26} fill="currentColor" />
            </span>
            <span>
              <strong>{t('Liked Songs')}</strong>
              <small>{t('{count} lagu', { count: profile.likedCount })}</small>
            </span>
          </Link>
        </section>
      )}

      <section className="section">
        <div className="section__header">
          <h2>{t('Playlist publik')}</h2>
        </div>
        {profile.playlists.length > 0 ? (
          <div className="card-grid">
            {profile.playlists.map((playlist) => (
              <PlaylistCard key={playlist.id} playlist={playlist} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<ListMusic size={30} />}
            title={t('Belum ada playlist publik')}
            message={
              isSelf
                ? t('Ubah playlist menjadi publik untuk menampilkannya di profil.')
                : t('User ini belum membagikan playlist publik.')
            }
          />
        )}
      </section>
    </div>
  );
}
