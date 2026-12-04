import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { GripVertical, ListMusic, Play, Save, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { useCurrentTrack, usePlayer } from '../player/store';
import { toast } from '../ui/toast';
import { Cover } from './Cover';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';

export function QueueList({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const contextLabel = usePlayer((state) => state.contextLabel);
  const jumpTo = usePlayer((state) => state.jumpTo);
  const removeFromQueue = usePlayer((state) => state.removeFromQueue);
  const moveInQueue = usePlayer((state) => state.moveInQueue);
  const clearQueue = usePlayer((state) => state.clearQueue);
  const current = useCurrentTrack();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);

  async function saveQueue(event: React.FormEvent) {
    event.preventDefault();
    if (!saveName.trim() || queue.length === 0) return;
    setSaving(true);
    try {
      const playlist = await api.post<{ id: number }>('/api/playlists', {
        name: saveName.trim(),
        visibility: 'private',
      });
      await api.post(`/api/playlists/${playlist.id}/items`, {
        trackIds: queue.slice(0, 500).map((track) => track.id),
      });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      setSaveOpen(false);
      setSaveName('');
      toast(t('Antrean disimpan'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menyimpan antrean'), 'error');
    } finally {
      setSaving(false);
    }
  }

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
        <div className="queue-list__actions">
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => setSaveOpen(true)}
          >
            <Save size={14} /> {t('Simpan antrean')}
          </button>
          <button type="button" className="button button--ghost button--small" onClick={clearQueue}>
            {t('Bersihkan')}
          </button>
        </div>
      </div>
      <div className="queue-list__items">
        {queue.map((track, trackIndex) => {
          const active = current?.id === track.id && index === trackIndex;
          return (
            <div
              key={`${track.id}-${trackIndex}`}
              className={`queue-item ${active ? 'is-active' : ''} ${
                dragIndex === trackIndex ? 'is-dragging' : ''
              }`}
              draggable
              onDragStart={() => setDragIndex(trackIndex)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== trackIndex) {
                  moveInQueue(dragIndex, trackIndex);
                }
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
            >
              <span className="queue-item__grip" aria-hidden="true">
                <GripVertical size={14} />
              </span>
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

      <Modal open={saveOpen} onClose={() => setSaveOpen(false)} title={t('Simpan antrean')}>
        <form className="stack" onSubmit={saveQueue}>
          <label>
            {t('Nama playlist')}
            <input
              value={saveName}
              onChange={(event) => setSaveName(event.target.value)}
              placeholder={t('Contoh: Perjalanan malam')}
              autoFocus
              maxLength={120}
              required
            />
          </label>
          <div className="row-actions">
            <button type="button" className="button button--ghost" onClick={() => setSaveOpen(false)}>
              {t('Batal')}
            </button>
            <button
              type="submit"
              className="button button--primary"
              disabled={saving || !saveName.trim()}
            >
              {saving ? t('Menyimpan…') : t('Simpan')}
            </button>
          </div>
        </form>
      </Modal>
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
