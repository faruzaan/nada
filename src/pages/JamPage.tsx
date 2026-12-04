import { useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Copy,
  LogOut,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { JamPlayerState, JamSession, SearchResults, Track } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { RemoteQueueList } from '../components/RemoteQueueList';
import { useI18n } from '../i18n';
import { useDebounce } from '../lib/useDebounce';
import { formatDuration } from '../lib/display';
import { useCurrentTrack, usePlayer } from '../player/store';
import { useRemote } from '../remote/store';
import { toast } from '../ui/toast';
import { useJam } from '../jam/store';

type CommandType =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'next'
  | 'prev'
  | 'seek'
  | 'volume'
  | 'mute'
  | 'shuffle'
  | 'repeat'
  | 'jump'
  | 'remove'
  | 'clearQueue'
  | 'add';

export function JamPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { deviceId, deviceName } = useRemote();
  const [params] = useSearchParams();
  const session = useJam((state) => state.session);
  const role = useJam((state) => state.role);
  const setSession = useJam((state) => state.setSession);
  const clear = useJam((state) => state.clear);
  const [jamName, setJamName] = useState('');
  const [joinCode, setJoinCode] = useState((params.get('code') ?? '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const debounced = useDebounce(searchQuery.trim(), 280);
  const [seekTimer, setSeekTimer] = useState<number | null>(null);

  const localTrack = useCurrentTrack();
  const localIsPlaying = usePlayer((state) => state.isPlaying);
  const localCurrentTime = usePlayer((state) => state.currentTime);
  const localDuration = usePlayer((state) => state.duration);
  const localVolume = usePlayer((state) => state.volume);
  const localMuted = usePlayer((state) => state.muted);
  const localShuffle = usePlayer((state) => state.shuffle);
  const localRepeat = usePlayer((state) => state.repeat);
  const localQueue = usePlayer((state) => state.queue);
  const localIndex = usePlayer((state) => state.index);
  const localContextLabel = usePlayer((state) => state.contextLabel);

  const search = useQuery({
    queryKey: ['jam-search', debounced],
    queryFn: () => api.get<SearchResults>(`/api/search?q=${encodeURIComponent(debounced)}`),
    enabled: Boolean(session) && debounced.length >= 2,
  });

  const state: JamPlayerState | null =
    role === 'host'
      ? {
          track: localTrack,
          isPlaying: localIsPlaying,
          currentTime: localCurrentTime,
          duration: localDuration,
          volume: localVolume,
          muted: localMuted,
          shuffle: localShuffle,
          repeat: localRepeat,
          queue: localQueue,
          index: localIndex,
          contextLabel: localContextLabel,
        }
      : session?.state ?? null;

  const track = state?.track ?? null;
  const isPlaying = Boolean(state?.isPlaying);
  const currentTime = state?.currentTime ?? 0;
  const duration = state?.duration || track?.durationMs || 0;
  const volume = state?.volume ?? 0.85;
  const muted = Boolean(state?.muted);
  const shuffle = Boolean(state?.shuffle);
  const repeat = state?.repeat ?? 'off';
  const queue = state?.queue ?? [];
  const index = state?.index ?? 0;

  async function send(type: CommandType, payload?: unknown) {
    if (!session) return;
    try {
      await api.post(`/api/jam/${encodeURIComponent(session.code)}/command`, {
        deviceId,
        type,
        payload,
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mengirim perintah'), 'error');
    }
  }

  function toggle() {
    if (role === 'host') usePlayer.getState().toggle();
    else void send('toggle');
  }

  function next() {
    if (role === 'host') usePlayer.getState().next();
    else void send('next');
  }

  function prev() {
    if (role === 'host') usePlayer.getState().prev();
    else void send('prev');
  }

  function seek(value: number) {
    if (role === 'host') {
      usePlayer.getState().seek(value);
      return;
    }
    if (seekTimer) window.clearTimeout(seekTimer);
    const timer = window.setTimeout(() => void send('seek', { positionMs: value }), 150);
    setSeekTimer(timer);
  }

  function setVolume(value: number) {
    if (role === 'host') usePlayer.getState().setVolume(value);
    else void send('volume', { volume: value });
  }

  function toggleMute() {
    if (role === 'host') usePlayer.getState().toggleMute();
    else void send('mute');
  }

  function toggleShuffle() {
    if (role === 'host') usePlayer.getState().toggleShuffle();
    else void send('shuffle');
  }

  function cycleRepeat() {
    if (role === 'host') usePlayer.getState().cycleRepeat();
    else void send('repeat');
  }

  function jumpTo(indexValue: number) {
    if (role === 'host') usePlayer.getState().jumpTo(indexValue);
    else void send('jump', { index: indexValue });
  }

  function remove(indexValue: number) {
    if (role === 'host') usePlayer.getState().removeFromQueue(indexValue);
    else void send('remove', { index: indexValue });
  }

  function clearQueue() {
    if (role === 'host') usePlayer.getState().clearQueue();
    else void send('clearQueue');
  }

  function addTrack(trackToAdd: Track, playNext = false) {
    if (!trackToAdd) return;
    if (role === 'host') {
      if (playNext) usePlayer.getState().playNext(trackToAdd);
      else usePlayer.getState().addToQueue(trackToAdd);
      toast(t('Ditambahkan ke Jam'), 'success');
    } else {
      void send('add', { track: trackToAdd, next: playNext });
      toast(t('Ditambahkan ke Jam'), 'success');
    }
  }

  async function createJam(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await api.post<{ session: JamSession; role: 'host' }>('/api/jam', {
        deviceId,
        deviceName,
        name: jamName.trim() || undefined,
      });
      useRemote.getState().setTarget(null);
      setSession(response.session, 'host');
      toast(t('Jam dibuat'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat Jam'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function joinJam(event: React.FormEvent) {
    event.preventDefault();
    if (joinCode.trim().length !== 6) return;
    setBusy(true);
    try {
      const response = await api.post<{ session: JamSession; role: 'host' | 'guest' }>(
        '/api/jam/join',
        {
          code: joinCode.trim().toUpperCase(),
          deviceId,
          deviceName,
        },
      );
      useRemote.getState().setTarget(null);
      setSession(response.session, response.role);
      toast(t('Bergabung ke Jam'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Jam tidak ditemukan'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function leaveJam() {
    if (!session) {
      clear();
      return;
    }
    try {
      if (role === 'host') {
        await api.post(`/api/jam/${encodeURIComponent(session.code)}/end`);
      } else {
        await api.post(`/api/jam/${encodeURIComponent(session.code)}/leave`, { deviceId });
      }
    } catch {
      // leave locally even if network fails
    }
    clear();
    toast(t('Keluar dari Jam'), 'info');
  }

  function copyCode() {
    if (!session) return;
    void navigator.clipboard?.writeText(session.code);
    toast(t('Kode Jam disalin'), 'success');
  }

  if (!session || !role) {
    return (
      <div className="page page--jam">
        <header className="page-header">
          <div>
            <p className="eyebrow">{t('Sosial')}</p>
            <h1>{t('Jam')}</h1>
            <p className="muted">
              {t('Buat sesi jam dan ajak user lain menambah lagu atau mengontrol playback.')}
            </p>
          </div>
        </header>
        <div className="jam-entry">
          <form className="jam-card" onSubmit={createJam}>
            <span className="jam-card__icon">
              <Radio size={26} />
            </span>
            <h2>{t('Buat Jam')}</h2>
            <p className="muted">{t('Perangkat ini akan menjadi host dan memutar musik.')}</p>
            <input
              value={jamName}
              onChange={(event) => setJamName(event.target.value)}
              placeholder={t('Nama Jam (opsional)')}
              maxLength={80}
            />
            <button type="submit" className="button button--primary" disabled={busy}>
              <Plus size={16} /> {t('Buat Jam')}
            </button>
          </form>
          <form className="jam-card" onSubmit={joinJam}>
            <span className="jam-card__icon jam-card__icon--guest">
              <Users size={26} />
            </span>
            <h2>{t('Gabung Jam')}</h2>
            <p className="muted">{t('Masukkan kode 6 karakter dari host.')}</p>
            <input
              value={joinCode}
              onChange={(event) =>
                setJoinCode(event.target.value.replace(/[^a-fA-F0-9]/g, '').toUpperCase().slice(0, 6))
              }
              placeholder={t('Kode Jam')}
              maxLength={6}
              className="jam-code-input"
            />
            <button
              type="submit"
              className="button button--primary"
              disabled={busy || joinCode.length !== 6}
            >
              <Users size={16} /> {t('Gabung Jam')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="page page--jam">
      <header className="jam-header">
        <div>
          <p className="eyebrow">{t('Jam aktif')}</p>
          <h1>{session.name}</h1>
          <p className="muted">
            {t('Host: {name}', { name: session.hostName })} ·{' '}
            {t('{count} anggota', { count: session.members.length })}
          </p>
        </div>
        <div className="jam-header__actions">
          <button type="button" className="jam-code" onClick={copyCode} title={t('Salin kode')}>
            <span>{session.code}</span>
            <Copy size={15} />
          </button>
          <button type="button" className="button button--ghost" onClick={() => void leaveJam()}>
            <LogOut size={16} /> {role === 'host' ? t('Akhiri Jam') : t('Keluar dari Jam')}
          </button>
        </div>
      </header>

      <section className="jam-layout">
        <div className="jam-player">
          {track ? (
            <>
              <div className="jam-player__track">
                <Cover
                  albumId={track.albumId}
                  version={track.coverVersion}
                  color={track.color}
                  title={track.albumTitle}
                  size={640}
                  className="jam-player__cover"
                />
                <div className="jam-player__meta">
                  <span className="eyebrow">{state?.contextLabel ?? t('Sekarang diputar')}</span>
                  <h2>{track.title}</h2>
                  <p>{track.artistName} · {track.albumTitle}</p>
                </div>
              </div>
              <div className="jam-player__progress">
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
                <div className="jam-times">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(duration)}</span>
                </div>
              </div>
              <div className="jam-controls">
                <button
                  type="button"
                  className={`icon-button ${shuffle ? 'is-active' : ''}`}
                  onClick={toggleShuffle}
                  aria-label={t('Acak')}
                >
                  <Shuffle size={19} />
                </button>
                <button type="button" className="icon-button" onClick={prev} aria-label={t('Sebelumnya')}>
                  <SkipBack size={22} fill="currentColor" />
                </button>
                <button type="button" className="jam-play" onClick={toggle} aria-label={isPlaying ? t('Jeda') : t('Putar')}>
                  {isPlaying ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
                </button>
                <button type="button" className="icon-button" onClick={next} aria-label={t('Berikutnya')}>
                  <SkipForward size={22} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className={`icon-button ${repeat !== 'off' ? 'is-active' : ''}`}
                  onClick={cycleRepeat}
                  aria-label={t('Ulangi')}
                >
                  {repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
                </button>
              </div>
              <div className="jam-volume">
                <button type="button" className="icon-button" onClick={toggleMute} aria-label={t('Bisukan')}>
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="range range--volume"
                  aria-label={t('Volume')}
                />
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Radio size={30} />}
              title={t('Menunggu host')}
              message={t('Host belum mulai memutar lagu.')}
            />
          )}
        </div>

        <aside className="jam-side">
          <section className="jam-members">
            <div className="section__header">
              <h2>{t('Anggota')}</h2>
              <span className="muted">{session.members.length}</span>
            </div>
            <div className="jam-member-list">
              {session.members.map((member) => (
                <div key={member.deviceId} className="jam-member">
                  <span className="avatar">{member.username.slice(0, 1).toUpperCase()}</span>
                  <span>
                    <strong>{member.username}</strong>
                    <small>
                      {member.role === 'host' ? t('Host') : t('Guest')} · {member.deviceName}
                    </small>
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="jam-add">
            <div className="section__header">
              <h2>{t('Tambah lagu')}</h2>
            </div>
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('Cari lagu untuk Jam…')}
            />
            {search.data?.tracks.length ? (
              <div className="jam-search-results">
                {search.data.tracks.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="jam-search-result"
                    onClick={() => addTrack(item)}
                  >
                    <span>{item.title}</span>
                    <small>{item.artistName}</small>
                    <Plus size={15} />
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          {queue.length > 0 && (
            <RemoteQueueList
              queue={queue}
              index={index}
              onJump={jumpTo}
              onRemove={remove}
              onClear={clearQueue}
              disabled={role !== 'host' && !session.state}
            />
          )}
        </aside>
      </section>
    </div>
  );
}
