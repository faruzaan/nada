import { t } from '../i18n';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { Disc3, ListMusic, Play, Shuffle, UserRound } from 'lucide-react';
import type { AlbumDetail, Track } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { AlbumCard } from '../components/AlbumCard';
import { Cover } from '../components/Cover';
import { DownloadButton } from '../components/DownloadButton';
import { EmptyState } from '../components/EmptyState';
import { FavoriteButton } from '../components/FavoriteButton';
import { Menu } from '../components/Menu';
import { PlayButton } from '../components/PlayButton';
import { Skeleton } from '../components/Skeleton';
import { TrackList } from '../components/TrackList';
import { formatLongDuration } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { offlineAlbumDetail } from '../offline/db';
import { useOfflineCover } from '../offline/useOfflineCover';
import { usePlayAlbum, useQueueAlbum } from '../player/actions';
import { usePlayer, useCurrentTrack } from '../player/store';

function shuffleTracks(tracks: Track[]): Track[] {
  const copy = [...tracks];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[random]] = [copy[random]!, copy[index]!];
  }
  return copy;
}

export function AlbumPage() {
  const { id } = useParams();
  const albumId = Number(id);
  const navigate = useNavigate();
  const online = useOnline();
  const { user } = useAuth();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const playQueue = usePlayer((state) => state.playQueue);
  const playAlbum = usePlayAlbum();
  const queueAlbum = useQueueAlbum();

  const albumQuery = useQuery({
    queryKey: ['album', albumId],
    queryFn: () => api.get<AlbumDetail>(`/api/albums/${albumId}`),
    enabled: online && Number.isInteger(albumId) && albumId > 0,
  });
  const offline = useLiveQuery(
    () => (user ? offlineAlbumDetail(user.id, albumId) : Promise.resolve(null)),
    [user?.id, albumId],
  );
  const detail = albumQuery.data ?? offline;
  const album = detail?.album;
  const offlineCover = useOfflineCover(user?.id, album?.id);
  const tracks = detail?.tracks ?? [];
  const albumActive = current?.albumId === albumId;
  const playing = albumActive && isPlaying;

  if (!Number.isInteger(albumId) || albumId <= 0) {
    return <EmptyState title={t('Album tidak ditemukan')} />;
  }

  if (albumQuery.isLoading && !detail) {
    return (
      <div className="page page--album">
        <Skeleton className="album-hero-skeleton" />
        <div className="row-skeleton">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="row-skeleton__row" />
          ))}
        </div>
      </div>
    );
  }

  if (!album || !detail) {
    return (
      <EmptyState
        icon={<Disc3 size={30} />}
        title={t('Album tidak ditemukan')}
        message={!online ? t('Album ini belum diunduh untuk mode offline.') : undefined}
        action={
          <Link to="/library?tab=albums" className="button button--primary">
            {t('Kembali ke library')}
          </Link>
        }
      />
    );
  }

  function play(shuffle = false) {
    if (tracks.length === 0) return;
    if (online) void playAlbum(albumId, shuffle);
    else playQueue(shuffle ? shuffleTracks(tracks) : tracks, 0, album!.title);
  }

  return (
    <div className="page page--album">
      <header
        className="album-hero"
        style={{
          background: album.color
            ? `linear-gradient(180deg, ${album.color}66, transparent 85%)`
            : undefined,
        }}
      >
        <Cover
          albumId={album.id}
          version={album.coverVersion}
          color={album.color}
          title={album.title}
          size={1200}
          priority
          className="album-hero__cover"
          srcOverride={offlineCover}
        />
        <div className="album-hero__info">
          <span className="eyebrow">{t('Album (singular)')}</span>
          <h1>{album.title}</h1>
          <div className="album-hero__meta">
            {album.artistId ? (
              <Link to={`/artist/${album.artistId}`} className="album-artist-link">
                <UserRound size={16} /> {album.artistName}
              </Link>
            ) : (
              <span>{album.artistName}</span>
            )}
            {album.year && <span>{album.year}</span>}
            <span>{t('{count} lagu', { count: album.trackCount })}</span>
            <span>{formatLongDuration(album.durationMs)}</span>
            {!online && <span className="offline-pill">{t('Offline')}</span>}
          </div>
          {album.genre && <p className="album-hero__genre">{album.genre}</p>}
          <div className="album-hero__actions">
            <PlayButton
              playing={playing}
              size="lg"
              onClick={() => {
                if (albumActive) usePlayer.getState().toggle();
                else play();
              }}
            />
            <button type="button" className="button button--soft" onClick={() => play(true)}>
              <Shuffle size={17} /> {t('Acak')}
            </button>
            <DownloadButton type="album" id={albumId} />
            <FavoriteButton type="album" id={albumId} isFavorite={album.isFavorite} size={20} />
            <Menu
              items={[
                { label: t('Putar album'), icon: <Play size={16} />, onSelect: () => play() },
                { label: t('Acak album'), icon: <Shuffle size={16} />, onSelect: () => play(true) },
                {
                  label: t('Tambah ke antrean'),
                  icon: <ListMusic size={16} />,
                  onSelect: () => void queueAlbum(albumId),
                },
                ...(album.artistId
                  ? [
                      {
                        label: t('Lihat artist'),
                        icon: <UserRound size={16} />,
                        onSelect: () => navigate(`/artist/${album.artistId}`),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </header>

      <TrackList
        tracks={tracks}
        contextLabel={album.title}
        emptyTitle={t('Album ini belum punya track')}
      />

      {detail.moreByArtist.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Lebih dari {name}', { name: album.artistName })}</h2>
            {album.artistId && (
              <Link to={`/artist/${album.artistId}`} className="text-link">
                {t('Lihat artist')}
              </Link>
            )}
          </div>
          <div className="card-row">
            {detail.moreByArtist.map((item) => (
              <AlbumCard key={item.id} album={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
