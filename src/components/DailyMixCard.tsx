import type { DailyMix } from '../../shared/types';
import { useI18n } from '../i18n';
import { usePlayer } from '../player/store';
import { Cover } from './Cover';
import { PlayButton } from './PlayButton';

export function DailyMixCard({ mix }: { mix: DailyMix }) {
  const { t } = useI18n();

  return (
    <article className="media-card daily-mix-card">
      <div className="media-card__art">
        <Cover
          albumId={mix.coverAlbumId}
          version={mix.coverVersion}
          color={mix.color}
          title={mix.title}
          size={640}
        />
        <PlayButton
          playing={false}
          size="md"
          className="media-card__play"
          onClick={() => usePlayer.getState().playQueue(mix.tracks, 0, mix.title)}
          label={t('Putar')}
        />
      </div>
      <div className="media-card__title">{mix.title}</div>
      <div className="media-card__sub">{mix.subtitle}</div>
    </article>
  );
}
