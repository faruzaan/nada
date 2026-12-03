import { Link, useNavigate } from 'react-router-dom';
import { ListMusic, Play, Shuffle, UserRound } from 'lucide-react';
import type { AlbumSummary } from '../../shared/types';
import { usePlayer, useCurrentTrack } from '../player/store';
import { usePlayAlbum, useQueueAlbum } from '../player/actions';
import { Cover } from './Cover';
import { Menu, type MenuItem } from './Menu';
import { PlayButton } from './PlayButton';

interface AlbumCardProps {
  album: AlbumSummary;
  className?: string;
}

export function AlbumCard({ album, className = '' }: AlbumCardProps) {
  const navigate = useNavigate();
  const playAlbum = usePlayAlbum();
  const queueAlbum = useQueueAlbum();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const albumActive = current?.albumId === album.id;
  const playing = albumActive && isPlaying;

  const items: MenuItem[] = [
    { label: 'Putar album', icon: <Play size={16} />, onSelect: () => void playAlbum(album.id) },
    {
      label: 'Acak album',
      icon: <Shuffle size={16} />,
      onSelect: () => void playAlbum(album.id, true),
    },
    {
      label: 'Tambah ke antrean',
      icon: <ListMusic size={16} />,
      onSelect: () => void queueAlbum(album.id),
    },
    ...(album.artistId
      ? [
          {
            label: 'Lihat artist',
            icon: <UserRound size={16} />,
            onSelect: () => navigate(`/artist/${album.artistId}`),
          },
        ]
      : []),
  ];

  return (
    <article className={`media-card album-card ${className}`}>
      <div className="media-card__art">
        <Link to={`/album/${album.id}`} aria-label={`Buka album ${album.title}`}>
          <Cover
            albumId={album.id}
            version={album.coverVersion}
            color={album.color}
            title={album.title}
            size={640}
          />
        </Link>
        <PlayButton
          playing={playing}
          size="md"
          className="media-card__play"
          onClick={() => {
            if (albumActive) usePlayer.getState().toggle();
            else void playAlbum(album.id);
          }}
        />
        <Menu items={items} className="media-card__menu" />
      </div>
      <Link to={`/album/${album.id}`} className="media-card__title">
        {album.title}
      </Link>
      <div className="media-card__sub">
        {album.artistId ? (
          <Link to={`/artist/${album.artistId}`} className="link-subtle">
            {album.artistName}
          </Link>
        ) : (
          album.artistName
        )}
        {album.year ? <span> · {album.year}</span> : null}
      </div>
    </article>
  );
}

export function AlbumCardGrid({ albums }: { albums: AlbumSummary[] }) {
  return (
    <div className="card-grid">
      {albums.map((album) => (
        <AlbumCard key={album.id} album={album} />
      ))}
    </div>
  );
}
