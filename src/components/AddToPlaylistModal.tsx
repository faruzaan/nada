import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListMusic, Plus } from 'lucide-react';
import type { PlaylistSummary } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useUI } from '../ui/ui';
import { toast } from '../ui/toast';
import { Modal } from './Modal';

export function AddToPlaylistModal() {
  const { t } = useI18n();
  const { user } = useAuth();
  const track = useUI((state) => state.addToPlaylistTrack);
  const close = useUI((state) => state.closeAddToPlaylist);
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<{ items: PlaylistSummary[] }>('/api/playlists'),
    enabled: Boolean(track),
  });
  const ownPlaylists =
    playlists.data?.items.filter(
      (playlist) => playlist.role === 'owner' || playlist.role === 'editor',
    ) ?? [];

  async function addTo(playlist: PlaylistSummary) {
    if (!track) return;
    setBusy(true);
    try {
      await api.post(`/api/playlists/${playlist.id}/items`, { trackIds: [track.id] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlist.id] });
      toast(t('Ditambahkan ke {name}', { name: playlist.name }), 'success');
      close();
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menambah ke playlist'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function createAndAdd(event: React.FormEvent) {
    event.preventDefault();
    if (!track || !name.trim()) return;
    setBusy(true);
    try {
      const playlist = await api.post<PlaylistSummary>('/api/playlists', { name: name.trim() });
      await api.post(`/api/playlists/${playlist.id}/items`, { trackIds: [track.id] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      setName('');
      toast(t('Ditambahkan ke {name}', { name: playlist.name }), 'success');
      close();
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat playlist'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={Boolean(track)} onClose={close} title={t('Tambah ke playlist')}>
      {track && (
        <div className="add-to-playlist">
          <div className="add-to-playlist__track">
            <strong>{track.title}</strong>
            <span>{track.artistName}</span>
          </div>
          <div className="add-to-playlist__list">
            {ownPlaylists.length ? (
              ownPlaylists.map((playlist) => (
                <button
                  key={playlist.id}
                  type="button"
                  className="add-to-playlist__item"
                  disabled={busy}
                  onClick={() => void addTo(playlist)}
                >
                  <span className="add-to-playlist__icon">
                    <ListMusic size={18} />
                  </span>
                  <span>
                    <strong>{playlist.name}</strong>
                    <small>{t('{count} lagu', { count: playlist.trackCount })}</small>
                  </span>
                  <Plus size={17} />
                </button>
              ))
            ) : (
              <p className="muted">{t('Belum ada playlist. Buat satu di bawah.')}</p>
            )}
          </div>
          <form className="add-to-playlist__create" onSubmit={createAndAdd}>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('Nama playlist baru')}
              maxLength={120}
            />
            <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>
              {t('Buat & tambah')}
            </button>
          </form>
        </div>
      )}
    </Modal>
  );
}
