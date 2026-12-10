import { t } from '../i18n';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Heart,
  Maximize,
  Mic,
  Mic2,
  MicOff,
  Minimize,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type { SearchResults, Track } from '../../shared/types';
import { api } from '../api';
import { BrandMark } from '../components/BrandMark';
import { Cover } from '../components/Cover';
import { LyricsPanel } from '../components/LyricsPanel';
import { useOnline } from '../lib/useOnline';
import { useSpeechRecognition } from '../lib/speech';
import { useWakeLock } from '../lib/wakeLock';
import { formatDuration, gradientFromColor } from '../lib/display';
import { usePlayAll, usePlayLiked } from '../player/actions';
import { useCurrentTrack, usePlayer } from '../player/store';
import { toast } from '../ui/toast';

function CarSeek({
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
      className="range range--car"
      style={{ '--range-progress': `${percent}%` } as CSSProperties}
      aria-label={t('Posisi lagu')}
    />
  );
}

export function CarPage() {
  const online = useOnline();
  const track = useCurrentTrack();
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const prev = usePlayer((state) => state.prev);
  const seek = usePlayer((state) => state.seek);
  const toggleShuffle = usePlayer((state) => state.toggleShuffle);
  const cycleRepeat = usePlayer((state) => state.cycleRepeat);
  const setVolume = usePlayer((state) => state.setVolume);
  const toggleMute = usePlayer((state) => state.toggleMute);
  const playQueue = usePlayer((state) => state.playQueue);
  const playLiked = usePlayLiked();
  const playAll = usePlayAll();
  const [clock, setClock] = useState(() => new Date());
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [showLyrics, setShowLyrics] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const wakeLock = useWakeLock(true);

  const speech = useSpeechRecognition((transcript) => {
    void handleVoice(transcript);
  });

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30_000);
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      toast(t('Fullscreen tidak didukung browser ini'), 'error');
    }
  }

  async function handleVoice(raw: string) {
    const text = raw.toLowerCase().trim();
    setVoiceFeedback(raw);
    const player = usePlayer.getState();

    const searchAndPlay = async (query: string, kind: 'track' | 'album' | 'playlist') => {
      try {
        const results = await api.get<SearchResults>(`/api/search?q=${encodeURIComponent(query)}`);
        if (kind === 'album' && results.albums[0]) {
          const detail = await api.get<{ album: { title: string }; tracks: Track[] }>(
            `/api/albums/${results.albums[0].id}`,
          );
          player.playQueue(detail.tracks, 0, detail.album.title);
          toast(t('Memutar album {name}', { name: detail.album.title }), 'success');
          return;
        }
        if (kind === 'playlist' && results.playlists[0]) {
          const detail = await api.get<{ name: string; tracks: Track[] }>(
            `/api/playlists/${results.playlists[0].id}`,
          );
          player.playQueue(detail.tracks, 0, detail.name);
          toast(t('Memutar playlist {name}', { name: detail.name }), 'success');
          return;
        }
        if (results.tracks[0]) {
          player.playQueue(results.tracks.slice(0, 20), 0, t('Hasil: {query}', { query }));
          toast(t('Memutar {title}', { title: results.tracks[0].title }), 'success');
        } else {
          toast(t('Tidak ada hasil'), 'info');
        }
      } catch {
        toast(t('Pencarian gagal'), 'error');
      }
    };

    if (/^(pause|jeda|stop|berhenti)$/.test(text)) {
      player.setPlaying(false);
      return;
    }
    if (/^(play|putar|lanjutkan|mainkan)$/.test(text)) {
      player.setPlaying(true);
      return;
    }
    if (/(next|lanjut|berikutnya|skip)/.test(text)) {
      player.next();
      return;
    }
    if (/(previous|kembali|sebelumnya|back)/.test(text)) {
      player.prev();
      return;
    }
    if (/(shuffle|acak)/.test(text)) {
      player.toggleShuffle();
      toast(player.shuffle ? t('Acak mati') : t('Acak aktif'), 'info');
      return;
    }
    if (/(repeat|ulangi)/.test(text)) {
      player.cycleRepeat();
      return;
    }
    if (/(volume up|keraskan|naikkan volume)/.test(text)) {
      player.setVolume(Math.min(1, player.volume + 0.1));
      return;
    }
    if (/(volume down|kecilkan|turunkan volume)/.test(text)) {
      player.setVolume(Math.max(0, player.volume - 0.1));
      return;
    }
    if (/(like|suka)/.test(text) && track) {
      try {
        await api.put(`/api/favorites/track/${track.id}`);
        player.updateTrackFavorite(track.id, true);
        toast(t('Ditambahkan ke Liked Songs'), 'success');
      } catch {
        toast(t('Gagal menyukai lagu'), 'error');
      }
      return;
    }

    const albumMatch = text.match(/^(?:putar|play|mainkan) album (.+)$/);
    if (albumMatch?.[1]) {
      await searchAndPlay(albumMatch[1], 'album');
      return;
    }
    const playlistMatch = text.match(/^(?:putar|play|mainkan) playlist (.+)$/);
    if (playlistMatch?.[1]) {
      await searchAndPlay(playlistMatch[1], 'playlist');
      return;
    }
    const trackMatch = text.match(/^(?:putar|play|mainkan) (.+)$/);
    if (trackMatch?.[1]) {
      await searchAndPlay(trackMatch[1], 'track');
      return;
    }

    toast(t('Perintah tidak dikenal: “{raw}”', { raw }), 'info');
  }

  const VolumeIcon = muted || volume === 0 ? VolumeX : Volume2;
  const nextUp = queue.slice(index + 1, index + 4);
  const playing = isPlaying;

  return (
    <div
      className="car-page"
      style={{ background: track ? gradientFromColor(track.color) : undefined }}
    >
      <div className="car-page__scrim" />
      <header className="car-header">
        <Link to="/" className="car-exit">
          <ArrowLeft size={22} /> {t('Keluar')}
        </Link>
        <div className="car-header__center">
          <span className="car-clock">
            {clock.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
          </span>
          {!online && (
            <span className="offline-pill">
              <WifiOff size={14} /> {t('Offline')}
            </span>
          )}
        </div>
        <div className="car-header__actions">
          {wakeLock.supported && (
            <span className={`car-wake ${wakeLock.active ? 'is-active' : ''}`} title={t('Layar tetap menyala')}>
              <Sparkles size={16} /> {wakeLock.active ? t('Layar aktif') : t('Wake lock')}
            </span>
          )}
          <button type="button" className="icon-button" onClick={() => void toggleFullscreen()} aria-label={t('Fullscreen')}>
            {fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
          </button>
        </div>
      </header>

      <main className={`car-main ${showLyrics ? 'car-main--lyrics' : ''}`}>
        {track ? (
          <>
            <div className="car-stage-left">
              <div className="car-art">
                <Cover
                  albumId={track.albumId}
                  version={track.coverVersion}
                  color={track.color}
                  title={track.albumTitle}
                  size={1200}
                  priority
                />
              </div>
              <div className="car-info">
              <div className="car-track-meta">
                <span className="car-context">
                  {usePlayer.getState().contextLabel ?? t('Sedang diputar')}
                </span>
                <h1>{track.title}</h1>
                <p>
                  {track.artistName} · {track.albumTitle}
                </p>
              </div>

              <div className="car-progress">
                <CarSeek value={currentTime} max={duration || track.durationMs} onChange={seek} />
                <div className="car-times">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(duration || track.durationMs)}</span>
                </div>
              </div>

              <div className="car-controls">
                <button
                  type="button"
                  className={`car-button car-button--soft ${shuffle ? 'is-active' : ''}`}
                  onClick={toggleShuffle}
                  aria-label={t('Acak')}
                >
                  <Shuffle size={24} />
                </button>
                <button type="button" className="car-button car-button--soft" onClick={prev} aria-label={t('Sebelumnya')}>
                  <SkipBack size={30} fill="currentColor" />
                </button>
                <button type="button" className="car-button car-button--skip" onClick={() => seek(Math.max(0, currentTime - 10_000))} aria-label={t('Mundur 10 detik')}>
                  <RotateCcw size={26} />
                </button>
                <button type="button" className="car-play" onClick={toggle} aria-label={playing ? 'Jeda' : 'Putar'}>
                  {playing ? <Pause size={48} fill="currentColor" /> : <Play size={48} fill="currentColor" />}
                </button>
                <button type="button" className="car-button car-button--skip" onClick={() => seek(currentTime + 10_000)} aria-label={t('Maju 10 detik')}>
                  <RotateCw size={26} />
                </button>
                <button type="button" className="car-button car-button--soft" onClick={() => next()} aria-label={t('Berikutnya')}>
                  <SkipForward size={30} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className={`car-button car-button--soft ${repeat !== 'off' ? 'is-active' : ''}`}
                  onClick={cycleRepeat}
                  aria-label={t('Ulangi')}
                >
                  {repeat === 'one' ? <Repeat1 size={24} /> : <Repeat size={24} />}
                </button>
              </div>

              <div className="car-utility">
                <button type="button" className="car-button car-button--soft" onClick={toggleMute} aria-label={t('Bisukan')}>
                  <VolumeIcon size={22} />
                </button>
                <button
                  type="button"
                  className={`car-button car-button--soft ${showLyrics ? 'is-active' : ''}`}
                  onClick={() => setShowLyrics((value) => !value)}
                  aria-label={t('Lirik')}
                  title={t('Lirik')}
                >
                  <Mic2 size={22} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="range range--car-volume"
                  style={{ '--range-progress': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                  aria-label={t('Volume')}
                />
                <button
                  type="button"
                  className={`car-button car-button--soft ${track.isFavorite ? 'is-active' : ''}`}
                  onClick={async () => {
                    try {
                      if (track.isFavorite) await api.delete(`/api/favorites/track/${track.id}`);
                      else await api.put(`/api/favorites/track/${track.id}`);
                      usePlayer.getState().updateTrackFavorite(track.id, !track.isFavorite);
                    } catch {
                      toast(t('Gagal mengubah favorit'), 'error');
                    }
                  }}
                  aria-label={t('Suka')}
                >
                  <Heart size={22} fill={track.isFavorite ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className={`car-voice ${speech.listening ? 'is-listening' : ''}`}
                  onClick={() => (speech.listening ? speech.stop() : speech.start())}
                  disabled={!speech.supported}
                  aria-label={t('Perintah suara')}
                >
                  {speech.supported ? <Mic size={22} /> : <MicOff size={22} />}
                  <span>{speech.listening ? t('Mendengarkan…') : t('Voice')}</span>
                </button>
              </div>

              {voiceFeedback && (
                <div className="car-voice-feedback">
                  <Mic size={14} /> “{voiceFeedback}”
                  {speech.error && <span> · {speech.error}</span>}
                </div>
              )}
              </div>
            </div>
            {showLyrics && (
              <div className="car-lyrics">
                <div className="car-lyrics__header">
                  <div>
                    <span className="car-context">{t('Lirik')}</span>
                    <strong>{track.title}</strong>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setShowLyrics(false)}
                    aria-label={t('Tutup lirik')}
                    title={t('Tutup lirik')}
                  >
                    <X size={20} />
                  </button>
                </div>
                <LyricsPanel track={track} currentTime={currentTime} onSeek={seek} />
              </div>
            )}
          </>
        ) : (
          <div className="car-empty">
            <BrandMark large />
            <h1>{t('Car Mode')}</h1>
            <p>{t('Pilih sumber musik untuk mulai. Kontrol besar, aman disentuh saat berhenti.')}</p>
            <div className="car-empty__actions">
              <button type="button" className="car-start" onClick={() => void playLiked(true)}>
                <Heart size={22} /> {t('Acak Liked Songs')}
              </button>
              <button type="button" className="car-start" onClick={() => void playAll(true)}>
                <Shuffle size={22} /> {t('Acak semua lagu')}
              </button>
              <button
                type="button"
                className="car-start"
                onClick={() => {
                  if (queue.length > 0) playQueue(queue, 0, t('Antrean'));
                  else toast(t('Antrean kosong'), 'info');
                }}
              >
                <Play size={22} /> {t('Lanjutkan antrean')}
              </button>
            </div>
            <Link to="/" className="text-link">
              {t('Kembali ke beranda')}
            </Link>
          </div>
        )}
      </main>

      {track && !showLyrics && nextUp.length > 0 && (
        <footer className="car-next">
          <span className="car-next__label">{t('Berikutnya')}</span>
          <div className="car-next__items">
            {nextUp.map((item) => (
              <button
                key={item.id}
                type="button"
                className="car-next__item"
                onClick={() => {
                  const position = queue.findIndex((queued) => queued.id === item.id);
                  if (position >= 0) usePlayer.getState().jumpTo(position);
                }}
              >
                <Cover
                  albumId={item.albumId}
                  version={item.coverVersion}
                  color={item.color}
                  title={item.albumTitle}
                  size={160}
                />
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.artistName}</small>
                </span>
              </button>
            ))}
          </div>
        </footer>
      )}
    </div>
  );
}
