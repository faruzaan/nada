import { t } from '../i18n';
import { Pause, Play } from 'lucide-react';

interface PlayButtonProps {
  playing: boolean;
  onClick: () => void;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
  disabled?: boolean;
}

export function PlayButton({
  playing,
  onClick,
  size = 'md',
  label,
  className = '',
  disabled = false,
}: PlayButtonProps) {
  return (
    <button
      type="button"
      className={`play-button play-button--${size} ${className}`}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      aria-label={label ?? (playing ? t('Jeda') : t('Putar'))}
      title={label ?? (playing ? t('Jeda') : t('Putar'))}
      disabled={disabled}
    >
      {playing ? (
        <Pause size={size === 'lg' ? 28 : size === 'sm' ? 14 : 20} fill="currentColor" />
      ) : (
        <Play
          size={size === 'lg' ? 28 : size === 'sm' ? 14 : 20}
          fill="currentColor"
          className="play-icon"
        />
      )}
    </button>
  );
}
