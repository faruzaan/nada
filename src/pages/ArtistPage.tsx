import { t } from '../i18n';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Music2, Play, Shuffle, UserRound } from 'lucide-react';
import type { ArtistDetail } from '../../shared/types';
import { api } from '../api';
import { AlbumCard } from '../components/AlbumCard';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { FavoriteButton } from '../components/FavoriteButton';
import { PlayButton } from '../components/PlayButton';
import { Skeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { useOnline } from '../lib/useOnline';
import { usePlayArtist } from '../player/actions';
import { useCurrentTrack, usePlayer } from '../player/store';

export function ArtistPage() {
  const { id } = useParams();
  const artistId = Number(id);
  const online = useOnline();
  const playArtist = usePlayArtist();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);

  const query = useQuery({
    queryKey: ['artist', artistId],
    queryFn: () => api.get<ArtistDetail>(`/api/artists/${artistId}`),
    enabled: online && Number.isInteger(artistId) && artistId > 0,
  });

  if (!Number.isInteger(artistId) || artistId <= 0) {
    return <EmptyState title={t('Artist tidak ditemukan')} />;
  }

  if (query.isLoading) {
    return (
      <div className="page page--artist">
        <Skeleton className="artist-hero-skeleton" />
        <div className="row-skeleton">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="row-skeleton__row" />
          ))}
        </div>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        icon={<UserRound size={30} />}
        title={t('Artist tidak ditemukan')}
        message={!online ? t('Artist butuh koneksi internet.') : undefined}
        action={
          <Link to="/library?tab=artists" className="button button--primary">
            {t('Kembali ke library')}
          </Link>
        }
      />
    );
  }

  const artist = query.data;
  const playing = current?.artistId === artist.id && isPlaying;
  const collage = artist.albums.slice(0, 4);

  return (
    <div className="page page--artist">
      <header
        className="artist-hero"
        style={{
          background: artist.color
            ? `linear-gradient(180deg, ${artist.color}66, transparent 85%)`
            : undefined,
        }}
      >
        <div className={`artist-hero__collage artist-hero__collage--${Math.min(collage.length, 4)}`}>
          {collage.length > 0 ? (
            collage.map((album) => (
              <Cover
                key={album.id}
                albumId={album.id}
                version={album.coverVersion}
                color={album.color}
                title={album.title}
                size={320}
                priority
              />
            ))
          ) : (
            <div className="artist-hero__placeholder">
              <UserRound size={48} />
            </div>
          )}
        </div>
        <div className="artist-hero__info">
          <span className="eyebrow">{t('Artist (singular)')}</span>
          <h1>{artist.name}</h1>
          <div className="artist-hero__meta">
            <span>{t('{count} album', { count: artist.albumCount })}</span>
            <span>{t('{count} lagu', { count: artist.trackCount })}</span>
          </div>
          <div className="artist-hero__actions">
            <PlayButton
              playing={playing}
              size="lg"
              onClick={() => {
                if (playing) usePlayer.getState().toggle();
                else void playArtist(artist.id);
              }}
            />
            <button type="button" className="button button--soft" onClick={() => void playArtist(artist.id, true)}>
              <Shuffle size={17} /> {t('Acak')}
            </button>
            <FavoriteButton type="artist" id={artist.id} isFavorite={artist.isFavorite} size={20} />
          </div>
        </div>
      </header>

      {artist.topTracks.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Populer')}</h2>
          </div>
          <TrackList tracks={artist.topTracks} contextLabel={artist.name} showAlbum showCover />
        </section>
      )}

      {artist.albums.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Album')}</h2>
          </div>
          <div className="card-grid">
            {artist.albums.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </section>
      )}

      {artist.appearsOn.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Muncul di')}</h2>
          </div>
          <div className="card-grid">
            {artist.appearsOn.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </section>
      )}

      {artist.topTracks.length === 0 && artist.albums.length === 0 && (
        <EmptyState
          icon={<Music2 size={30} />}
          title={t('Belum ada musik')}
          message={t('Artist ini belum punya track di library.')}
        />
      )}
    </div>
  );
}
