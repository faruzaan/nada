import { Play, Trash2, X } from 'lucide-react';
import type { Track } from '../../shared/types';
import { useI18n } from '../i18n';

interface RemoteQueueListProps {
  queue: Track[];
  index?: number;
  onJump: (index: number) => void;
  onRemove?: (index: number) => void;
  onClear?: () => void;
  disabled?: boolean;
}

export function RemoteQueueList({
  queue,
  index,
  onJump,
  onRemove,
  onClear,
  disabled = false,
}: RemoteQueueListProps) {
  const { t } = useI18n();
  if (queue.length === 0) return null;

  return (
    <section className="remote-queue">
      <div className="remote-queue__header">
        <span className="eyebrow">{t('Antrean')}</span>
        {onClear && (
          <button
            type="button"
            className="text-link"
            onClick={onClear}
            disabled={disabled}
          >
            <Trash2 size={13} /> {t('Bersihkan')}
          </button>
        )}
      </div>
      <div className="remote-queue__items">
        {queue.map((item, itemIndex) => (
          <div
            key={`${item.id}-${itemIndex}`}
            className={`remote-queue__item ${index === itemIndex ? 'is-active' : ''}`}
          >
            <button
              type="button"
              className="remote-queue__main"
              onClick={() => onJump(itemIndex)}
              disabled={disabled}
            >
              <span className="remote-queue__index">
                {index === itemIndex ? <Play size={12} fill="currentColor" /> : itemIndex + 1}
              </span>
              <span className="remote-queue__meta">
                <strong>{item.title}</strong>
                <small>{item.artistName}</small>
              </span>
            </button>
            {onRemove && (
              <button
                type="button"
                className="icon-button icon-button--small"
                onClick={() => onRemove(itemIndex)}
                aria-label={t('Hapus dari antrean')}
                disabled={disabled}
              >
                <X size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
