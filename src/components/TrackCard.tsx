import { t } from '../i18n';
import { Link } from 'react-router-dom';
import type { Track } from '../../shared/types';
import { usePlayRadio } from '../player/actions';
import { usePlayer, useCurrentTrack } from '../player/store';
import { Cover } from './Cover';
import { PlayButton } from './PlayButton';

export function TrackCard({ track }: { track: Track }) {
  const playRadio = usePlayRadio();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const active = current?.id === track.id;

  return (
    <article className="media-card track-card">
      <div className="media-card__art">
        <Link to={`/album/${track.albumId}`} aria-label={t('Buka album {title}', { title: track.albumTitle })}>
          <Cover
            albumId={track.albumId}
            version={track.coverVersion}
            color={track.color}
            title={track.albumTitle}
            size={320}
          />
        </Link>
        <PlayButton
          playing={active && isPlaying}
          size="md"
          className="media-card__play"
          onClick={() => {
            if (active) usePlayer.getState().toggle();
            else void playRadio(track);
          }}
        />
      </div>
      <Link to={`/album/${track.albumId}`} className="media-card__title">
        {track.title}
      </Link>
      <div className="media-card__sub">{track.artistName}</div>
    </article>
  );
}
