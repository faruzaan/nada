import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mic2 } from 'lucide-react';
import type { LyricsResponse, Track } from '../../shared/types';
import { api } from '../api';
import { useI18n } from '../i18n';
import { useOnline } from '../lib/useOnline';
import { usePlayer } from '../player/store';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export function LyricsPanel({
  track,
  currentTime,
  onSeek,
}: {
  track: Track | null;
  currentTime?: number;
  onSeek?: (ms: number) => void;
}) {
  const online = useOnline();
  const { t } = useI18n();
  const localCurrentTime = usePlayer((state) => state.currentTime);
  const localSeek = usePlayer((state) => state.seek);
  const clock = currentTime ?? localCurrentTime;
  const seekTo = onSeek ?? localSeek;
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);

  const query = useQuery({
    queryKey: ['lyrics', track?.id],
    queryFn: () => api.get<LyricsResponse>(`/api/tracks/${track!.id}/lyrics`),
    enabled: Boolean(track?.id && online && track.hasLyrics),
    retry: false,
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`nada.lyricsOffset.${track?.id ?? 0}`);
      setOffsetMs(raw ? Number(raw) || 0 : 0);
    } catch {
      setOffsetMs(0);
    }
  }, [track?.id]);

  useEffect(() => {
    if (!track?.id) return;
    try {
      localStorage.setItem(`nada.lyricsOffset.${track.id}`, String(offsetMs));
    } catch {
      // ignore storage errors
    }
  }, [offsetMs, track?.id]);

  const adjustedTime = clock + offsetMs;
  const activeIndex =
    query.data?.synced && query.data.lines.length > 0
      ? query.data.lines.findIndex(
          (line, index) =>
            adjustedTime >= line.timeMs &&
            adjustedTime < (query.data!.lines[index + 1]?.timeMs ?? Number.MAX_SAFE_INTEGER),
        )
      : -1;

  useEffect(() => {
    const line = activeRef.current;
    if (!line) return;
    let scroller = line.parentElement;
    while (scroller) {
      const style = getComputedStyle(scroller);
      if (
        /(auto|scroll)/.test(style.overflowY) &&
        scroller.scrollHeight > scroller.clientHeight
      ) {
        break;
      }
      scroller = scroller.parentElement;
    }
    if (!scroller) {
      line.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const lineRect = line.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const top =
      scroller.scrollTop +
      (lineRect.top - scrollerRect.top) -
      scroller.clientHeight / 2 +
      lineRect.height / 2;
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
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
      <div className="lyrics__offset">
        <span>{t('Offset lirik')}</span>
        <button type="button" onClick={() => setOffsetMs((value) => value - 500)}>
          −0.5s
        </button>
        <span className="lyrics__offset-value">
          {offsetMs > 0 ? `+${(offsetMs / 1000).toFixed(1)}s` : `${(offsetMs / 1000).toFixed(1)}s`}
        </span>
        <button type="button" onClick={() => setOffsetMs((value) => value + 500)}>
          +0.5s
        </button>
        <button type="button" onClick={() => setOffsetMs(0)}>
          {t('Reset')}
        </button>
      </div>
      {query.data.lines.map((line, index) => (
        <button
          key={`${line.timeMs}-${index}`}
          ref={index === activeIndex ? activeRef : undefined}
          type="button"
          className={`lyric-line ${index === activeIndex ? 'is-active' : ''}`}
          onClick={() => seekTo(Math.max(0, line.timeMs - offsetMs))}
        >
          {line.text}
        </button>
      ))}
    </div>
  );
}
