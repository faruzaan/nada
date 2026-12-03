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
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { formatDuration } from '../lib/display';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useOfflineCover } from '../offline/useOfflineCover';
import { useCurrentTrack, usePlayer } from '../player/store';
import { Cover } from './Cover';
import { FavoriteButton } from './FavoriteButton';
import { Menu } from './Menu';
import { useUI } from '../ui/ui';

function Range({
  value,
  max,
  onChange,
  className = '',
  ariaLabel,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
  ariaLabel: string;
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
      className={`range ${className}`}
      style={{ '--range-progress': `${percent}%` } as CSSProperties}
      aria-label={ariaLabel}
    />
  );
}

export function PlayerBar() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useI18n();
  const track = useCurrentTrack();
  const offlineCover = useOfflineCover(user?.id, track?.albumId);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const rightPanel = usePlayer((state) => state.rightPanel);
  const queueLength = usePlayer((state) => state.queue.length);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const prev = usePlayer((state) => state.prev);
  const seek = usePlayer((state) => state.seek);
  const setVolume = usePlayer((state) => state.setVolume);
  const toggleMute = usePlayer((state) => state.toggleMute);
  const toggleShuffle = usePlayer((state) => state.toggleShuffle);
  const cycleRepeat = usePlayer((state) => state.cycleRepeat);
  const setRightPanel = usePlayer((state) => state.setRightPanel);
  const openAddToPlaylist = useUI((state) => state.openAddToPlaylist);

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
        <div className="volume-control">
          <button type="button" className="icon-button" onClick={toggleMute} aria-label={t('Bisukan')}>
            <VolumeIcon size={18} />
          </button>
          <Range
            value={muted ? 0 : volume}
            max={1}
            onChange={(value) => setVolume(value)}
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
  const track = useCurrentTrack();
  const offlineCover = useOfflineCover(user?.id, track?.albumId);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const openNowPlaying = usePlayer((state) => state.openNowPlaying);

  if (!track) return null;
  const percent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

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
