import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { toast } from '../ui/toast';

interface StarRatingProps {
  trackId: number;
  rating: number;
  size?: number;
  className?: string;
}

export function StarRating({ trackId, rating, size = 14, className = '' }: StarRatingProps) {
  const { t } = useI18n();
  const [value, setValue] = useState(rating);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(rating);
  }, [rating, trackId]);

  async function update(next: number) {
    if (busy) return;
    const previous = value;
    const target = next === previous ? 0 : next;
    setValue(target);
    setBusy(true);
    try {
      await api.put(`/api/ratings/track/${trackId}`, { rating: target });
    } catch (error) {
      setValue(previous);
      toast(error instanceof Error ? error.message : t('Gagal memberi rating'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span
      className={`star-rating ${className}`}
      role="group"
      aria-label={t('Rating')}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className={star <= value ? 'is-active' : ''}
          onClick={(event) => {
            event.stopPropagation();
            void update(star);
          }}
          aria-label={t('Beri rating {count}', { count: star })}
          title={t('Beri rating {count}', { count: star })}
          disabled={busy}
        >
          <Star size={size} fill={star <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </span>
  );
}
