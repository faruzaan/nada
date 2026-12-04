import { Link, useNavigate } from 'react-router-dom';
import {
  Disc3,
  ListPlus,
  Play,
  Plus,
  Radio,
  Trash2,
  UserRound,
  Volume2,
  ListMusic,
} from 'lucide-react';
import type { Track } from '../../shared/types';
import { formatDuration } from '../lib/display';
import { useI18n } from '../i18n';
import { usePlayRadio } from '../player/actions';
import { usePlayer, useCurrentTrack } from '../player/store';
import { useUI } from '../ui/ui';
import { Cover } from './Cover';
import { FavoriteButton } from './FavoriteButton';
import { Menu, type MenuItem } from './Menu';
import { StarRating } from './StarRating';

interface TrackRowProps {
  track: Track;
  index: number;
  onPlay: () => void;
  showAlbum?: boolean;
  showCover?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  dragHandle?: React.ReactNode;
  className?: string;
}

export function TrackRow({
  track,
  index,
  onPlay,
  showAlbum = false,
  showCover = false,
  onRemove,
  removeLabel = 'Hapus dari playlist',
  dragHandle,
  className = '',
}: TrackRowProps) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const toggle = usePlayer((state) => state.toggle);
  const playNext = usePlayer((state) => state.playNext);
  const addToQueue = usePlayer((state) => state.addToQueue);
  const playRadio = usePlayRadio();
  const openAddToPlaylist = useUI((state) => state.openAddToPlaylist);
  const active = current?.id === track.id;
  const playing = active && isPlaying;

  const items: MenuItem[] = [
    { label: t('Putar'), icon: <Play size={16} />, onSelect: onPlay },
    {
      label: t('Putar radio'),
      icon: <Radio size={16} />,
      onSelect: () => void playRadio(track),
    },
    { label: t('Putar berikutnya'), icon: <ListPlus size={16} />, onSelect: () => playNext(track) },
    { label: t('Tambah ke antrean'), icon: <ListMusic size={16} />, onSelect: () => addToQueue(track) },
    {
      label: t('Tambah ke playlist'),
      icon: <Plus size={16} />,
      onSelect: () => openAddToPlaylist(track),
    },
    ...(track.albumId
      ? [
          {
            label: t('Lihat album'),
            icon: <Disc3 size={16} />,
            onSelect: () => navigate(`/album/${track.albumId}`),
          },
        ]
      : []),
    ...(track.artistId
      ? [
          {
            label: t('Lihat artist'),
            icon: <UserRound size={16} />,
            onSelect: () => navigate(`/artist/${track.artistId}`),
          },
        ]
      : []),
    ...(onRemove
      ? [
          {
            label: t(removeLabel),
            icon: <Trash2 size={16} />,
            onSelect: onRemove,
            danger: true,
          },
        ]
      : []),
  ];

  return (
    <div
      className={`track-row ${showCover ? 'track-row--with-cover' : ''} ${
        dragHandle ? 'track-row--with-drag' : ''
      } ${active ? 'is-active' : ''} ${className}`}
      role="button"
      tabIndex={0}
      onClick={() => {
        if (active) toggle();
        else onPlay();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (active) toggle();
          else onPlay();
        }
      }}
    >
      {dragHandle && <div className="track-row__drag">{dragHandle}</div>}
      <div className="track-row__index">
        {active ? (
          playing ? (
            <Volume2 size={16} />
          ) : (
            <Play size={15} fill="currentColor" />
          )
        ) : (
          <>
            <span className="track-row__number">{index + 1}</span>
            <Play size={15} fill="currentColor" className="track-row__hover-play" />
          </>
        )}
      </div>
      {showCover && (
        <Cover
          albumId={track.albumId}
          version={track.coverVersion}
          color={track.color}
          title={track.albumTitle}
          size={160}
          className="track-row__cover"
        />
      )}
      <div className="track-row__main">
        <div className="track-row__title" title={track.title}>
          {track.title}
        </div>
        <div className="track-row__sub">
          {track.artistId ? (
            <Link
              to={`/artist/${track.artistId}`}
              onClick={(event) => event.stopPropagation()}
              className="link-subtle"
            >
              {track.artistName}
            </Link>
          ) : (
            <span>{track.artistName}</span>
          )}
          {showAlbum && (
            <>
              <span className="dot">·</span>
              <Link
                to={`/album/${track.albumId}`}
                onClick={(event) => event.stopPropagation()}
                className="link-subtle"
              >
                {track.albumTitle}
              </Link>
            </>
          )}
        </div>
      </div>
      <div className="track-row__aside">
        <StarRating
          trackId={track.id}
          rating={track.rating ?? 0}
          className="track-row__rating"
        />
        <div className="track-row__duration">{formatDuration(track.durationMs)}</div>
      </div>
      <FavoriteButton
        type="track"
        id={track.id}
        isFavorite={track.isFavorite}
        className="track-row__like"
      />
      <Menu items={items} className="track-row__menu" />
    </div>
  );
}
