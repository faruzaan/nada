import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { formatDuration, gradientFromColor } from '../lib/display';
import { useAuth } from '../auth';
import { useI18n, t as tr } from '../i18n';
import { useOfflineCover } from '../offline/useOfflineCover';
import { useCurrentTrack, usePlayer } from '../player/store';
import { useUI } from '../ui/ui';
import { Cover } from './Cover';
import { FavoriteButton } from './FavoriteButton';
import { LyricsPanel } from './LyricsPanel';
import { Menu } from './Menu';
import { QueueList } from './QueueList';

type Tab = 'now' | 'lyrics' | 'queue';

function SeekBar({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <input
      type="range"
      min={0}
      max={max || 1}
      step={1}
      value={Math.min(value, max || 1)}
      onChange={(event) => onChange(Number(event.target.value))}
      className="range range--now"
      style={{ '--range-progress': `${percent}%` } as CSSProperties}
      aria-label={tr('Posisi lagu')}
    />
  );
}

export function NowPlaying() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useI18n();
  const open = usePlayer((state) => state.nowPlayingOpen);
  const close = usePlayer((state) => state.closeNowPlaying);
  const track = useCurrentTrack();
  const offlineCover = useOfflineCover(user?.id, track?.albumId);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const prev = usePlayer((state) => state.prev);
  const seek = usePlayer((state) => state.seek);
  const toggleShuffle = usePlayer((state) => state.toggleShuffle);
  const cycleRepeat = usePlayer((state) => state.cycleRepeat);
  const contextLabel = usePlayer((state) => state.contextLabel);
  const queueLength = usePlayer((state) => state.queue.length);
  const openAddToPlaylist = useUI((state) => state.openAddToPlaylist);
  const [tab, setTab] = useState<Tab>('now');
  const touchStart = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab('now');
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  if (!open || !track) return null;

  return (
    <div
      className="now-playing"
      style={{ background: gradientFromColor(track.color) }}
      onTouchStart={(event) => {
        touchStart.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(event) => {
        if (touchStart.current === null) return;
        const end = event.changedTouches[0]?.clientY ?? touchStart.current;
        if (end - touchStart.current > 90) close();
        touchStart.current = null;
      }}
    >
      <div className="now-playing__scrim" />
      <header className="now-playing__header">
        <button type="button" className="icon-button" onClick={close} aria-label={t('Tutup')}>
          <ChevronDown size={24} />
        </button>
        <div className="now-playing__context">
          <span>{t('Sedang diputar')}</span>
          {contextLabel && <strong>{contextLabel}</strong>}
        </div>
        <Menu
          items={[
            { label: t('Tambah ke playlist'), icon: <Plus size={16} />, onSelect: () => openAddToPlaylist(track) },
            {
              label: t('Buka album'),
              onSelect: () => {
                close();
                navigate(`/album/${track.albumId}`);
              },
            },
            ...(track.artistId
              ? [
                  {
                    label: t('Buka artist'),
                    onSelect: () => {
                      close();
                      navigate(`/artist/${track.artistId}`);
                    },
                  },
                ]
              : []),
          ]}
        />
      </header>

      <div className="now-playing__body">
        {tab === 'now' && (
          <div className="now-playing__art-wrap">
            <Cover
              albumId={track.albumId}
              version={track.coverVersion}
              color={track.color}
              title={track.albumTitle}
              size={640}
              priority
              className="now-playing__art"
              srcOverride={offlineCover}
            />
          </div>
        )}

        <div className="now-playing__info">
          <div className="now-playing__title-row">
            <div className="now-playing__meta">
              <h1>{track.title}</h1>
              <div className="now-playing__sub">
                {track.artistId ? (
                  <Link to={`/artist/${track.artistId}`} onClick={close}>
                    {track.artistName}
                  </Link>
                ) : (
                  track.artistName
                )}
                <span>·</span>
                <Link to={`/album/${track.albumId}`} onClick={close}>
                  {track.albumTitle}
                </Link>
              </div>
            </div>
            <FavoriteButton type="track" id={track.id} isFavorite={track.isFavorite} size={22} />
          </div>

          <div className="now-playing__progress">
            <SeekBar value={currentTime} max={duration || track.durationMs} onChange={seek} />
            <div className="now-playing__times">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(duration || track.durationMs)}</span>
            </div>
          </div>

          <div className="now-playing__controls">
            <button
              type="button"
              className={`icon-button ${shuffle ? 'is-active' : ''}`}
              onClick={toggleShuffle}
              aria-label={t('Acak')}
            >
              <Shuffle size={20} />
            </button>
            <button type="button" className="icon-button icon-button--big" onClick={prev} aria-label={t('Sebelumnya')}>
              <SkipBack size={28} fill="currentColor" />
            </button>
            <button type="button" className="now-playing__play" onClick={toggle} aria-label={isPlaying ? t('Jeda') : t('Putar')}>
              {isPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" />}
            </button>
            <button type="button" className="icon-button icon-button--big" onClick={() => next()} aria-label={t('Berikutnya')}>
              <SkipForward size={28} fill="currentColor" />
            </button>
            <button
              type="button"
              className={`icon-button ${repeat !== 'off' ? 'is-active' : ''}`}
              onClick={cycleRepeat}
              aria-label={t('Ulangi')}
            >
              {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>

          <div className="now-playing__tabs">
            <button
              type="button"
              className={tab === 'now' ? 'is-active' : ''}
              onClick={() => setTab('now')}
            >
              <Play size={15} /> {t('Now')}
            </button>
            <button
              type="button"
              className={tab === 'lyrics' ? 'is-active' : ''}
              onClick={() => setTab('lyrics')}
            >
              <Mic2 size={15} /> {t('Lirik')}
            </button>
            <button
              type="button"
              className={tab === 'queue' ? 'is-active' : ''}
              onClick={() => setTab('queue')}
            >
              <ListMusic size={15} /> {t('Antrean')}
              {queueLength > 0 && <span className="tab-count">{queueLength}</span>}
            </button>
          </div>

          {tab !== 'now' && (
            <div className="now-playing__panel">
              {tab === 'lyrics' ? <LyricsPanel track={track} /> : <QueueList compact />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
