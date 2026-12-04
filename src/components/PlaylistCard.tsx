import { Link } from 'react-router-dom';
import { ListMusic, Play, Shuffle } from 'lucide-react';
import type { PlaylistSummary } from '../../shared/types';
import { useI18n } from '../i18n';
import { usePlayer, useCurrentTrack } from '../player/store';
import { usePlayPlaylist } from '../player/actions';
import { Cover } from './Cover';
import { Menu, type MenuItem } from './Menu';
import { PlayButton } from './PlayButton';

export function PlaylistCard({ playlist }: { playlist: PlaylistSummary }) {
  const { t } = useI18n();
  const playPlaylist = usePlayPlaylist();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const active = current?.albumId === playlist.coverAlbumId && playlist.coverAlbumId !== null;
  const items: MenuItem[] = [
    {
      label: t('Putar playlist'),
      icon: <Play size={16} />,
      onSelect: () => void playPlaylist(playlist.id),
    },
    {
      label: t('Acak playlist'),
      icon: <Shuffle size={16} />,
      onSelect: () => void playPlaylist(playlist.id, true),
    },
  ];

  return (
    <article className="media-card playlist-card">
      <div className="media-card__art">
        <Link to={`/playlist/${playlist.id}`} aria-label={t('Buka playlist {name}', { name: playlist.name })}>
          <Cover
            albumId={playlist.coverAlbumId}
            version={playlist.coverVersion}
            color={playlist.color}
            title={playlist.name}
            size={640}
          />
        </Link>
        <div className="playlist-card__badge">
          <ListMusic size={14} />
          <span>
            {playlist.isAuto
              ? 'Auto'
              : playlist.memberCount && playlist.memberCount > 0
                ? t('Collab')
                : playlist.visibility === 'public'
                  ? t('Public')
                  : t('Private')}
          </span>
        </div>
        <PlayButton
          playing={false}
          size="md"
          className="media-card__play"
          onClick={() => void playPlaylist(playlist.id)}
        />
        <Menu items={items} className="media-card__menu" />
      </div>
      <Link to={`/playlist/${playlist.id}`} className="media-card__title">
        {playlist.name}
      </Link>
      <div className="media-card__sub">
        {t('{count} lagu', { count: playlist.trackCount })}
        {playlist.ownerName ? ` · ${playlist.ownerName}` : ''}
      </div>
    </article>
  );
}
