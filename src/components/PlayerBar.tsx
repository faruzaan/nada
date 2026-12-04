import { Link, useNavigate } from 'react-router-dom';
import {
  ListMusic,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Timer,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useRef } from 'react';
import { formatDuration } from '../lib/display';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRemote } from '../remote/store';
import { sendRemoteCommand, type RemoteCommandType } from '../remote/commands';
import { useOfflineCover } from '../offline/useOfflineCover';
import { useCurrentTrack, usePlayer } from '../player/store';
import { Cover } from './Cover';
import { FavoriteButton } from './FavoriteButton';
import { Menu, type MenuItem } from './Menu';
import { useUI } from '../ui/ui';

function Range({
  value,
  max,
  onChange,
  className = '',
  ariaLabel,
  step,
  wheelStep,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
  ariaLabel: string;
  step?: number;
  wheelStep?: number;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const wheelValueRef = useRef<number | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  valueRef.current = value;
  onChangeRef.current = onChange;
  const resolvedStep = step ?? (max <= 1 ? 0.01 : 1);

  useEffect(() => {
    const input = inputRef.current;
    if (!input || !wheelStep) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const direction = event.deltaY < 0 ? 1 : -1;
      const base = wheelValueRef.current ?? valueRef.current;
      const next = Math.max(0, Math.min(max || 1, base + direction * wheelStep));
      wheelValueRef.current = next;
      onChangeRef.current(Number(next.toFixed(4)));
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        wheelValueRef.current = null;
      }, 350);
    };
    input.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      input.removeEventListener('wheel', handleWheel);
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      wheelValueRef.current = null;
    };
  }, [max, wheelStep]);

  return (
    <input
      ref={inputRef}
      type="range"
      min={0}
      max={max || 1}
      step={resolvedStep}
      value={Math.min(value, max || 1)}
      onChange={(event) => {
        wheelValueRef.current = null;
        onChange(Number(event.target.value));
      }}
      className={`range ${className}`}
      style={{ '--range-progress': `${percent}%` } as CSSProperties}
      aria-label={ariaLabel}
      aria-valuetext={`${Math.round(percent)}%`}
    />
  );
}

export function PlayerBar() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useI18n();
  const { devices, targetId, targetState } = useRemote();
  const targetName = devices.find((device) => device.id === targetId)?.name ?? null;
  const localTrack = useCurrentTrack();
  const track = targetId ? targetState?.track ?? null : localTrack;
  const offlineCover = useOfflineCover(user?.id, track?.albumId);
  const localIsPlaying = usePlayer((state) => state.isPlaying);
  const localCurrentTime = usePlayer((state) => state.currentTime);
  const localDuration = usePlayer((state) => state.duration);
  const localVolume = usePlayer((state) => state.volume);
  const localMuted = usePlayer((state) => state.muted);
  const localShuffle = usePlayer((state) => state.shuffle);
  const localRepeat = usePlayer((state) => state.repeat);
  const sleepTimerEnd = usePlayer((state) => state.sleepTimerEnd);
  const sleepAtTrackEnd = usePlayer((state) => state.sleepAtTrackEnd);
  const rightPanel = usePlayer((state) => state.rightPanel);
  const localQueueLength = usePlayer((state) => state.queue.length);
  const localToggle = usePlayer((state) => state.toggle);
  const localNext = usePlayer((state) => state.next);
  const localPrev = usePlayer((state) => state.prev);
  const localSeek = usePlayer((state) => state.seek);
  const localSetVolume = usePlayer((state) => state.setVolume);
  const localToggleMute = usePlayer((state) => state.toggleMute);
  const localToggleShuffle = usePlayer((state) => state.toggleShuffle);
  const localCycleRepeat = usePlayer((state) => state.cycleRepeat);
  const setRightPanel = usePlayer((state) => state.setRightPanel);
  const openAddToPlaylist = useUI((state) => state.openAddToPlaylist);
  const seekTimer = useRef<number | null>(null);
  const sleepItems: MenuItem[] = [
    { label: t('15 menit'), onSelect: () => usePlayer.getState().setSleepTimer(15) },
    { label: t('30 menit'), onSelect: () => usePlayer.getState().setSleepTimer(30) },
    { label: t('60 menit'), onSelect: () => usePlayer.getState().setSleepTimer(60) },
    { label: t('90 menit'), onSelect: () => usePlayer.getState().setSleepTimer(90) },
    { label: t('Akhir lagu'), onSelect: () => usePlayer.getState().setSleepAtTrackEnd(true) },
    ...(sleepTimerEnd || sleepAtTrackEnd
      ? [
          {
            label: t('Matikan sleep timer'),
            onSelect: () => usePlayer.getState().setSleepTimer(null),
            danger: true,
          },
        ]
      : []),
  ];

  const isPlaying = targetId ? Boolean(targetState?.isPlaying) : localIsPlaying;
  const currentTime = targetId ? targetState?.currentTime ?? 0 : localCurrentTime;
  const duration = targetId ? targetState?.duration || track?.durationMs || 0 : localDuration;
  const volume = targetId ? targetState?.volume ?? 0.85 : localVolume;
  const muted = targetId ? Boolean(targetState?.muted) : localMuted;
  const shuffle = targetId ? Boolean(targetState?.shuffle) : localShuffle;
  const repeat = targetId ? targetState?.repeat ?? 'off' : localRepeat;
  const queueLength = targetId ? targetState?.queue?.length ?? 0 : localQueueLength;

  function command(type: RemoteCommandType, payload?: unknown) {
    if (!targetId) return;
    void sendRemoteCommand(targetId, type, payload).catch(() => undefined);
  }

  function toggle() {
    if (targetId) command('toggle');
    else localToggle();
  }

  function next() {
    if (targetId) command('next');
    else localNext();
  }

  function prev() {
    if (targetId) command('prev');
    else localPrev();
  }

  function seek(ms: number) {
    if (!targetId) {
      localSeek(ms);
      return;
    }
    if (seekTimer.current) window.clearTimeout(seekTimer.current);
    seekTimer.current = window.setTimeout(() => command('seek', { positionMs: ms }), 150);
  }

  function setVolume(value: number) {
    if (targetId) command('volume', { volume: value });
    else localSetVolume(value);
  }

  function toggleMute() {
    if (targetId) command('mute');
    else localToggleMute();
  }

  function toggleShuffle() {
    if (targetId) command('shuffle');
    else localToggleShuffle();
  }

  function cycleRepeat() {
    if (targetId) command('repeat');
    else localCycleRepeat();
  }

  if (!track) {
    return (
      <div className="player-bar player-bar--empty">
        <span className="muted">{t('Pilih lagu untuk mulai mendengarkan.')}</span>
      </div>
    );
  }

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className="player-bar">
      <div className="player-bar__track">
        <Link to={`/album/${track.albumId}`} className="player-bar__cover">
          <Cover
            albumId={track.albumId}
            version={track.coverVersion}
            color={track.color}
            title={track.albumTitle}
            size={160}
            srcOverride={offlineCover}
          />
        </Link>
        <div className="player-bar__meta">
          <Link to={`/album/${track.albumId}`} className="player-bar__title">
            {track.title}
          </Link>
          {track.artistId ? (
            <Link to={`/artist/${track.artistId}`} className="player-bar__artist">
              {track.artistName}
            </Link>
          ) : (
            <span className="player-bar__artist">{track.artistName}</span>
          )}
          {targetName && (
            <span className="player-bar__remote">{t('Memutar di {name}', { name: targetName })}</span>
          )}
        </div>
        <FavoriteButton type="track" id={track.id} isFavorite={track.isFavorite} />
        <Menu
          items={[
            { label: t('Tambah ke playlist'), onSelect: () => openAddToPlaylist(track) },
            {
              label: t('Buka album'),
              onSelect: () => navigate(`/album/${track.albumId}`),
            },
            ...(track.artistId
              ? [
                  {
                    label: t('Buka artist'),
                    onSelect: () => navigate(`/artist/${track.artistId}`),
                  },
                ]
              : []),
          ]}
          className="player-bar__menu"
        />
      </div>

      <div className="player-bar__center">
        <div className="player-controls">
          <button
            type="button"
            className={`icon-button ${shuffle ? 'is-active' : ''}`}
            onClick={toggleShuffle}
            aria-label={t('Acak')}
            title={t('Acak')}
          >
            <Shuffle size={17} />
          </button>
          <button type="button" className="icon-button" onClick={prev} aria-label={t('Sebelumnya')}>
            <SkipBack size={20} fill="currentColor" />
          </button>
          <button type="button" className="player-controls__play" onClick={toggle} aria-label={isPlaying ? t('Jeda') : t('Putar')}>
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
          </button>
          <button type="button" className="icon-button" onClick={() => next()} aria-label={t('Berikutnya')}>
            <SkipForward size={20} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`icon-button ${repeat !== 'off' ? 'is-active' : ''}`}
            onClick={cycleRepeat}
            aria-label={t('Ulangi')}
            title={repeat === 'one' ? t('Ulangi satu lagu') : repeat === 'all' ? t('Ulangi semua') : t('Ulangi')}
          >
            {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>
        <div className="player-progress">
          <span>{formatDuration(currentTime)}</span>
          <Range
            value={currentTime}
            max={duration || track.durationMs}
            onChange={seek}
            className="range--progress"
            ariaLabel={t('Posisi lagu')}
          />
          <span>{formatDuration(duration || track.durationMs)}</span>
        </div>
      </div>

      <div className="player-bar__right">
        <button
          type="button"
          className={`icon-button ${rightPanel === 'lyrics' ? 'is-active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'lyrics' ? null : 'lyrics')}
          aria-label={t('Lirik')}
          title={t('Lirik')}
        >
          <Mic2 size={18} />
        </button>
        <button
          type="button"
          className={`icon-button ${rightPanel === 'queue' ? 'is-active' : ''}`}
          onClick={() => setRightPanel(rightPanel === 'queue' ? null : 'queue')}
          aria-label={t('Antrean ({count} lagu)', { count: queueLength })}
          title={t('Antrean ({count} lagu)', { count: queueLength })}
        >
          <ListMusic size={18} />
          {queueLength > 0 && <span className="queue-count">{queueLength}</span>}
        </button>
        <Menu
          items={sleepItems}
          label={t('Sleep timer')}
          className={`player-bar__sleep ${sleepTimerEnd || sleepAtTrackEnd ? 'is-active' : ''}`}
          trigger={<Timer size={18} />}
        />
        <div className="volume-control">
          <button type="button" className="icon-button" onClick={toggleMute} aria-label={t('Bisukan')}>
            <VolumeIcon size={18} />
          </button>
          <Range
            value={muted ? 0 : volume}
            max={1}
            onChange={(value) => setVolume(value)}
            wheelStep={0.05}
            className="range--volume"
            ariaLabel={t('Volume')}
          />
        </div>
      </div>
    </div>
  );
}

export function MiniPlayer() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { targetId, targetState } = useRemote();
  const localTrack = useCurrentTrack();
  const track = targetId ? targetState?.track ?? null : localTrack;
  const offlineCover = useOfflineCover(user?.id, track?.albumId);
  const localIsPlaying = usePlayer((state) => state.isPlaying);
  const localCurrentTime = usePlayer((state) => state.currentTime);
  const localDuration = usePlayer((state) => state.duration);
  const localToggle = usePlayer((state) => state.toggle);
  const localNext = usePlayer((state) => state.next);
  const openNowPlaying = usePlayer((state) => state.openNowPlaying);
  const isPlaying = targetId ? Boolean(targetState?.isPlaying) : localIsPlaying;
  const currentTime = targetId ? targetState?.currentTime ?? 0 : localCurrentTime;
  const duration = targetId ? targetState?.duration || track?.durationMs || 0 : localDuration;

  if (!track) return null;
  const percent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  function toggle() {
    if (targetId) void sendRemoteCommand(targetId, 'toggle').catch(() => undefined);
    else localToggle();
  }

  function next() {
    if (targetId) void sendRemoteCommand(targetId, 'next').catch(() => undefined);
    else localNext();
  }

  return (
    <div className="mini-player" onClick={openNowPlaying} role="button" tabIndex={0}>
      <div className="mini-player__progress" style={{ width: `${percent}%` }} />
      <Cover
        albumId={track.albumId}
        version={track.coverVersion}
        color={track.color}
        title={track.albumTitle}
        size={160}
        className="mini-player__cover"
        srcOverride={offlineCover}
      />
      <div className="mini-player__meta">
        <div className="mini-player__title">{track.title}</div>
        <div className="mini-player__artist">{track.artistName}</div>
      </div>
      <button
        type="button"
        className="icon-button"
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
        aria-label={isPlaying ? t('Jeda') : t('Putar')}
      >
        {isPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={(event) => {
          event.stopPropagation();
          next();
        }}
        aria-label={t('Berikutnya')}
      >
        <SkipForward size={20} fill="currentColor" />
      </button>
    </div>
  );
}
