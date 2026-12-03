import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePlayer } from '../player/store';
import { toast } from '../ui/toast';

interface FavoriteButtonProps {
  type: 'track' | 'album' | 'artist';
  id: number;
  isFavorite: boolean;
  className?: string;
  size?: number;
  label?: boolean;
  onChanged?: (isFavorite: boolean) => void;
}

export function FavoriteButton({
  type,
  id,
  isFavorite,
  className = '',
  size = 18,
  label = false,
  onChanged,
}: FavoriteButtonProps) {
  const { t } = useI18n();
  const [favorite, setFavorite] = useState(isFavorite);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const updateTrackFavorite = usePlayer((state) => state.updateTrackFavorite);

  useEffect(() => setFavorite(isFavorite), [isFavorite, id]);

  async function toggle(event: React.MouseEvent) {
    event.stopPropagation();
    if (busy) return;
    const next = !favorite;
    setFavorite(next);
    setBusy(true);
    try {
      if (next) await api.put(`/api/favorites/${type}/${id}`);
      else await api.delete(`/api/favorites/${type}/${id}`);
      if (type === 'track') updateTrackFavorite(id, next);
      onChanged?.(next);
      for (const key of ['home', 'favorites', 'liked', 'album', 'artist', 'search', 'playlist']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      setFavorite(!next);
      toast(error instanceof Error ? error.message : t('Gagal mengubah favorit'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`icon-button favorite-button ${favorite ? 'is-active' : ''} ${className}`}
      onClick={toggle}
      aria-label={favorite ? t('Hapus dari favorit') : t('Tambah ke favorit')}
      title={favorite ? t('Hapus dari favorit') : t('Tambah ke favorit')}
      disabled={busy}
    >
      <Heart size={size} fill={favorite ? 'currentColor' : 'none'} />
      {label && <span>{favorite ? t('Disukai') : t('Suka')}</span>}
    </button>
  );
}
