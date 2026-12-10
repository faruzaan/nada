import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { formatDuration, gradientFromColor } from '../lib/display';
import { useCurrentTrack, usePlayer } from '../player/store';
import { sendRemoteCommand, type RemoteCommandType } from '../remote/commands';
import { useRemote } from '../remote/store';
import { BrandMark } from '../components/BrandMark';
import { Cover } from '../components/Cover';
import { LyricsPanel } from '../components/LyricsPanel';

export function TvPage() {
  const { t } = useI18n();
  const { targetId, targetState, devices } = useRemote();
  const localTrack = useCurrentTrack();
  const track = targetId ? targetState?.track ?? null : localTrack;
  const targetName = devices.find((device) => device.id === targetId)?.name ?? null;
  const [lyrics, setLyrics] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [clock, setClock] = useState(new Date());
  const seekTimer = useRef<number | null>(null);

  const localIsPlaying = usePlayer((state) => state.isPlaying);
  const localCurrentTime = usePlayer((state) => state.currentTime);
  const localDuration = usePlayer((state) => state.duration);
  const localVolume = usePlayer((state) => state.volume);
  const localMuted = usePlayer((state) => state.muted);
  const localShuffle = usePlayer((state) => state.shuffle);
  const localRepeat = usePlayer((state) => state.repeat);
  const localContextLabel = usePlayer((state) => state.contextLabel);
  const localToggle = usePlayer((state) => state.toggle);
  const localNext = usePlayer((state) => state.next);
  const localPrev = usePlayer((state) => state.prev);
  const localSeek = usePlayer((state) => state.seek);
  const localSetVolume = usePlayer((state) => state.setVolume);
  const localToggleMute = usePlayer((state) => state.toggleMute);
  const localToggleShuffle = usePlayer((state) => state.toggleShuffle);
  const localCycleRepeat = usePlayer((state) => state.cycleRepeat);

  const isPlaying = targetId ? Boolean(targetState?.isPlaying) : localIsPlaying;
  const currentTime = targetId ? targetState?.currentTime ?? 0 : localCurrentTime;
  const duration = targetId ? targetState?.duration || track?.durationMs || 0 : localDuration;
  const volume = targetId ? targetState?.volume ?? 0.85 : localVolume;
  const muted = targetId ? Boolean(targetState?.muted) : localMuted;
  const shuffle = targetId ? Boolean(targetState?.shuffle) : localShuffle;
  const repeat = targetId ? targetState?.repeat ?? 'off' : localRepeat;
  const contextLabel = targetId
    ? targetState?.contextLabel ?? null
    : localContextLabel;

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

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // browser may reject fullscreen
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.tagName === 'INPUT') return;
      if (event.code === 'Space') {
        event.preventDefault();
        toggle();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (event.shiftKey) next();
        else seek(currentTime + 10_000);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (event.shiftKey) prev();
        else seek(Math.max(0, currentTime - 10_000));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setVolume(Math.min(1, volume + 0.05));
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setVolume(Math.max(0, volume - 0.05));
      } else if (event.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (event.key.toLowerCase() === 'l') {
        setLyrics((value) => !value);
      } else if (event.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!track) {
    return (
      <div className="tv tv--empty">
        <BrandMark large />
        <h1>Nada TV</h1>
        <p className="muted">{t('Pilih lagu dari perangkat lain untuk mulai.')}</p>
        <Link to="/" className="button button--primary">
          <ArrowLeft size={16} /> {t('Kembali ke library')}
        </Link>
      </div>
    );
  }

  return (
    <div className="tv" style={{ background: gradientFromColor(track.color) }}>
      <div className="tv__scrim" />
      <header className="tv__header">
        <div className="tv__brand">
          <BrandMark />
          <span>Nada TV</span>
        </div>
        <div className="tv__header-right">
          {targetName && <span className="tv__remote">{t('Memutar di {name}', { name: targetName })}</span>}
          <span className="tv__clock">
            {clock.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </span>
          <Link to="/" className="tv__exit" aria-label={t('Keluar')}>
            <ArrowLeft size={20} />
          </Link>
          <button
            type="button"
            className="tv__icon"
            onClick={() => void toggleFullscreen()}
            aria-label={t('Fullscreen')}
          >
            {fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
          </button>
        </div>
      </header>

      <main className={`tv__main ${lyrics ? 'tv__main--lyrics' : ''}`}>
        {!lyrics && (
          <div className="tv__art">
            <Cover
              albumId={track.albumId}
              version={track.coverVersion}
              color={track.color}
              title={track.albumTitle}
              size={1200}
              priority
            />
          </div>
        )}
        <div className="tv__info">
          {contextLabel && <span className="eyebrow">{contextLabel}</span>}
          <h1>{track.title}</h1>
          <p className="tv__artist">
            {track.artistName} · {track.albumTitle}
          </p>

          {lyrics ? (
            <div className="tv__lyrics">
              <LyricsPanel track={track} currentTime={currentTime} onSeek={seek} />
            </div>
          ) : (
            <div className="tv__progress">
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={1}
                value={Math.min(currentTime, duration || 1)}
                onChange={(event) => seek(Number(event.target.value))}
                className="range range--progress"
                style={{ '--range-progress': `${duration > 0 ? (currentTime / duration) * 100 : 0}%` } as CSSProperties}
                aria-label={t('Posisi lagu')}
              />
              <div className="tv__times">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration || track.durationMs)}</span>
              </div>
            </div>
          )}

          <div className="tv__controls">
            <button
              type="button"
              className={`tv__icon ${shuffle ? 'is-active' : ''}`}
              onClick={toggleShuffle}
              aria-label={t('Acak')}
            >
              <Shuffle size={26} />
            </button>
            <button type="button" className="tv__icon" onClick={prev} aria-label={t('Sebelumnya')}>
              <SkipBack size={34} fill="currentColor" />
            </button>
            <button type="button" className="tv__play" onClick={toggle} aria-label={isPlaying ? t('Jeda') : t('Putar')}>
              {isPlaying ? <Pause size={44} fill="currentColor" /> : <Play size={44} fill="currentColor" />}
            </button>
            <button type="button" className="tv__icon" onClick={next} aria-label={t('Berikutnya')}>
              <SkipForward size={34} fill="currentColor" />
            </button>
            <button
              type="button"
              className={`tv__icon ${repeat !== 'off' ? 'is-active' : ''}`}
              onClick={cycleRepeat}
              aria-label={t('Ulangi')}
            >
              {repeat === 'one' ? <Repeat1 size={26} /> : <Repeat size={26} />}
            </button>
          </div>

          <div className="tv__bottom">
            <div className="tv__volume">
              <button type="button" className="tv__icon" onClick={toggleMute} aria-label={t('Bisukan')}>
                {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                className="range range--volume"
                style={{ '--range-progress': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                aria-label={t('Volume')}
              />
            </div>
            <button
              type="button"
              className={`button button--soft ${lyrics ? 'is-active' : ''}`}
              onClick={() => setLyrics((value) => !value)}
            >
              {t('Lirik')}
            </button>
          </div>
        </div>
      </main>

      <footer className="tv__footer">
        <span>{t('Spasi: putar/jeda')}</span>
        <span>{t('Shift + panah: lagu berikutnya/sebelumnya')}</span>
        <span>{t('L: lirik')}</span>
        <span>{t('F: fullscreen')}</span>
      </footer>
    </div>
  );
}
