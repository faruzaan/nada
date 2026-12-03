import { ListMusic, Play, Trash2, X } from 'lucide-react';
import { useCurrentTrack, usePlayer } from '../player/store';
import { useI18n } from '../i18n';
import { Cover } from './Cover';
import { EmptyState } from './EmptyState';

export function QueueList({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const contextLabel = usePlayer((state) => state.contextLabel);
  const jumpTo = usePlayer((state) => state.jumpTo);
  const removeFromQueue = usePlayer((state) => state.removeFromQueue);
  const clearQueue = usePlayer((state) => state.clearQueue);
  const current = useCurrentTrack();

  if (queue.length === 0) {
    return (
      <EmptyState
        icon={<ListMusic size={28} />}
        title={t('Antrean kosong')}
        message={t('Putar album atau playlist untuk mengisi antrean.')}
      />
    );
  }

  return (
    <div className={`queue-list ${compact ? 'queue-list--compact' : ''}`}>
      <div className="queue-list__header">
        <div>
          <div className="queue-list__label">{t('Antrean')}</div>
          {contextLabel && (
            <div className="queue-list__context">
              {contextLabel}
              {contextLabel.includes('pintar') && <span className="sonic-badge">Sonic</span>}
            </div>
          )}
        </div>
        <button type="button" className="button button--ghost button--small" onClick={clearQueue}>
          {t('Bersihkan')}
        </button>
      </div>
      <div className="queue-list__items">
        {queue.map((track, trackIndex) => {
          const active = current?.id === track.id && index === trackIndex;
          return (
            <div key={`${track.id}-${trackIndex}`} className={`queue-item ${active ? 'is-active' : ''}`}>
              <button
                type="button"
                className="queue-item__main"
                onClick={() => jumpTo(trackIndex)}
              >
                <div className="queue-item__art">
                  <Cover
                    albumId={track.albumId}
                    version={track.coverVersion}
                    color={track.color}
                    title={track.albumTitle}
                    size={160}
                  />
                  {active && (
                    <span className="queue-item__playing">
                      <Play size={12} fill="currentColor" />
                    </span>
                  )}
                </div>
                <div className="queue-item__meta">
                  <div className="queue-item__title">{track.title}</div>
                  <div className="queue-item__artist">{track.artistName}</div>
                </div>
              </button>
              <button
                type="button"
                className="icon-button icon-button--small"
                onClick={() => removeFromQueue(trackIndex)}
                aria-label={t('Hapus dari antrean')}
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function QueueClearButton() {
  const { t } = useI18n();
  const clearQueue = usePlayer((state) => state.clearQueue);
  return (
    <button type="button" className="button button--ghost button--small" onClick={clearQueue}>
      <Trash2 size={15} /> {t('Bersihkan')}
    </button>
  );
}
