import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { formatDuration } from '../lib/display';
import { t } from '../i18n';
import { useCurrentTrack, usePlayer } from '../player/store';
import { BrandMark } from './BrandMark';
import { Cover } from './Cover';

export function DesktopMini() {
  const track = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const prev = usePlayer((state) => state.prev);

  if (!track) {
    return (
      <div className="desktop-mini desktop-mini--empty">
        <BrandMark />
        <span className="muted">{t('Pilih lagu untuk mulai.')}</span>
      </div>
    );
  }

  const percent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="desktop-mini">
      <Cover
        albumId={track.albumId}
        version={track.coverVersion}
        color={track.color}
        title={track.albumTitle}
        size={320}
        className="desktop-mini__cover"
      />
      <div className="desktop-mini__main">
        <div className="desktop-mini__top">
          <div className="desktop-mini__meta">
            <strong>{track.title}</strong>
            <span>{track.artistName}</span>
          </div>
          <span className="desktop-mini__hint">{t('Mini player')}</span>
        </div>
        <div className="desktop-mini__progress">
          <span style={{ width: `${percent}%` }} />
        </div>
        <div className="desktop-mini__bottom">
          <span>{formatDuration(currentTime)}</span>
          <div className="desktop-mini__controls">
            <button type="button" className="icon-button" onClick={prev} aria-label={t('Sebelumnya')}>
              <SkipBack size={17} fill="currentColor" />
            </button>
            <button type="button" className="desktop-mini__play" onClick={toggle} aria-label={isPlaying ? t('Jeda') : t('Putar')}>
              {isPlaying ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button" onClick={() => next()} aria-label={t('Berikutnya')}>
              <SkipForward size={17} fill="currentColor" />
            </button>
          </div>
          <span>{formatDuration(duration || track.durationMs)}</span>
        </div>
      </div>
    </div>
  );
}
