import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mic2 } from 'lucide-react';
import type { LyricsResponse, Track } from '../../shared/types';
import { api } from '../api';
import { useI18n } from '../i18n';
import { useOnline } from '../lib/useOnline';
import { usePlayer } from '../player/store';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export function LyricsPanel({ track }: { track: Track | null }) {
  const online = useOnline();
  const { t } = useI18n();
  const currentTime = usePlayer((state) => state.currentTime);
  const seek = usePlayer((state) => state.seek);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const query = useQuery({
    queryKey: ['lyrics', track?.id],
    queryFn: () => api.get<LyricsResponse>(`/api/tracks/${track!.id}/lyrics`),
    enabled: Boolean(track?.id && online && track.hasLyrics),
    retry: false,
  });

  const activeIndex =
    query.data?.synced && query.data.lines.length > 0
      ? query.data.lines.findIndex(
          (line, index) =>
            currentTime >= line.timeMs &&
            currentTime < (query.data!.lines[index + 1]?.timeMs ?? Number.MAX_SAFE_INTEGER),
        )
      : -1;

  useEffect(() => {
    if (activeIndex >= 0) {
      activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeIndex]);

  if (!track) {
    return (
      <EmptyState icon={<Mic2 size={28} />} title={t('Belum ada lagu')} message={t('Putar lagu untuk melihat lirik.')} />
    );
  }

  if (!track.hasLyrics) {
    return (
      <EmptyState
        icon={<Mic2 size={28} />}
        title={t('Lirik tidak tersedia')}
        message={t('Track ini belum punya file .lrc.')}
      />
    );
  }

  if (!online) {
    return (
      <EmptyState
        icon={<Mic2 size={28} />}
        title={t('Lirik butuh koneksi')}
        message={t('Lirik tidak diunduh untuk mode offline.')}
      />
    );
  }

  if (query.isLoading) {
    return (
      <div className="lyrics lyrics--loading">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="lyrics__skeleton" />
        ))}
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        icon={<Mic2 size={28} />}
        title={t('Lirik tidak tersedia')}
        message={t('File lirik tidak bisa dibaca.')}
      />
    );
  }

  if (!query.data.synced) {
    return (
      <div className="lyrics lyrics--plain">
        {(query.data.plain ?? '').split('\n').map((line, index) => (
          <p key={index}>{line || '\u00A0'}</p>
        ))}
      </div>
    );
  }

  return (
    <div className="lyrics">
      {query.data.lines.map((line, index) => (
        <button
          key={`${line.timeMs}-${index}`}
          ref={index === activeIndex ? activeRef : undefined}
          type="button"
          className={`lyric-line ${index === activeIndex ? 'is-active' : ''}`}
          onClick={() => seek(line.timeMs)}
        >
          {line.text}
        </button>
      ))}
    </div>
  );
}
