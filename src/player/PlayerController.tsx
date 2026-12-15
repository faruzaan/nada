import { useEffect, useRef, useState } from 'react';
import type { RadioResponse, Track } from '../../shared/types';
import { api, coverUrl, reportPlay } from '../api';
import { useAuth } from '../auth';
import { t } from '../i18n';
import { useRemote } from '../remote/store';
import { sendRemoteCommand, type RemoteCommandType } from '../remote/commands';
import { resolveTrackSource } from '../offline/db';
import { toast } from '../ui/toast';
import { useCurrentTrack, usePlayer } from './store';
import {
  cancelPrefetch,
  clearPrefetchCache,
  prefetchLimit,
  prefetchTracks,
  takePrefetched,
} from './prefetch';

interface ScrobbleSession {
  trackId: number;
  startedAt: number;
  maxPosition: number;
  reported: boolean;
}

function absoluteUrl(path: string | null): string | null {
  if (!path) return null;
  try {
    return new URL(path, window.location.origin).href;
  } catch {
    return null;
  }
}

export function PlayerController() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const sessionRef = useRef<ScrobbleSession | null>(null);
  const lastTimeUpdateRef = useRef(0);
  const extendingRef = useRef(false);
  const track = useCurrentTrack();
  const { user } = useAuth();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const seekNonce = usePlayer((state) => state.seekNonce);
  const currentTime = usePlayer((state) => state.currentTime);
  const sleepTimerEnd = usePlayer((state) => state.sleepTimerEnd);
  const repeat = usePlayer((state) => state.repeat);
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const targetId = useRemote((state) => state.targetId);
  const [bufferReady, setBufferReady] = useState(false);
  const lastBufferCheckRef = useRef(0);

  function finishSession(completed: boolean): void {
    const session = sessionRef.current;
    if (!session || session.reported) return;
    const playedMs = Math.max(session.maxPosition, completed ? session.maxPosition : 0);
    if (playedMs >= 5000 || completed) {
      reportPlay(session.trackId, playedMs, completed);
    }
    session.reported = true;
  }

  useEffect(() => {
    if (!sleepTimerEnd) return;
    const tick = () => {
      if (Date.now() < sleepTimerEnd) return;
      usePlayer.getState().setSleepTimer(null);
      usePlayer.getState().setPlaying(false);
      toast(t('Sleep timer selesai'), 'info');
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [sleepTimerEnd]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying && audio.src) {
      void audio.play().catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        usePlayer.getState().setPlaying(false);
      });
    } else if (!isPlaying) {
      audio.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.readyState > 0) {
      const duration = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0;
      audio.currentTime = Math.min(currentTime / 1000, duration ? duration / 1000 : currentTime / 1000);
    }
  }, [seekNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track || !user) {
      setBufferReady(false);
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      return;
    }

    setBufferReady(false);
    finishSession(false);
    sessionRef.current = {
      trackId: track.id,
      startedAt: Date.now(),
      maxPosition: 0,
      reported: false,
    };

    let cancelled = false;
    void (async () => {
      const prefetched = takePrefetched(track.id);
      const source = prefetched
        ? { url: prefetched, revoke: false }
        : await resolveTrackSource(track, user.id);
      if (cancelled) {
        if (source.revoke) URL.revokeObjectURL(source.url);
        return;
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = source.revoke ? source.url : null;
      audio.src = source.url;
      audio.load();
      usePlayer.getState().setDuration(track.durationMs);
      if (usePlayer.getState().isPlaying) {
        void audio.play().catch(() => usePlayer.getState().setPlaying(false));
      }
    })().catch((error) => {
      if (cancelled) return;
      toast(error instanceof Error ? error.message : t('Gagal memutar track'), 'error');
      usePlayer.getState().setPlaying(false);
    });

    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      const cover = absoluteUrl(coverUrl(track.albumId, track.coverVersion, 640));
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artistName,
        album: track.albumTitle,
        artwork: cover ? [{ src: cover, sizes: '640x640', type: 'image/webp' }] : [],
      });
      const dispatch = (type: RemoteCommandType, local: () => void, payload?: unknown) => {
        const target = useRemote.getState().targetId;
        if (target) {
          void sendRemoteCommand(target, type, payload).catch(() => undefined);
          return;
        }
        local();
      };
      const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
        ['play', () => dispatch('play', () => usePlayer.getState().setPlaying(true))],
        ['pause', () => dispatch('pause', () => usePlayer.getState().setPlaying(false))],
        ['previoustrack', () => dispatch('prev', () => usePlayer.getState().prev())],
        ['nexttrack', () => dispatch('next', () => usePlayer.getState().next())],
        [
          'seekto',
          (details) => {
            if (details.seekTime !== undefined) {
              dispatch(
                'seek',
                () => usePlayer.getState().seek(details.seekTime! * 1000),
                { positionMs: details.seekTime * 1000 },
              );
            }
          },
        ],
        [
          'seekbackward',
          () =>
            dispatch(
              'seek',
              () => usePlayer.getState().seek(Math.max(0, usePlayer.getState().currentTime - 10_000)),
              { positionMs: Math.max(0, usePlayer.getState().currentTime - 10_000) },
            ),
        ],
        [
          'seekforward',
          () =>
            dispatch(
              'seek',
              () => usePlayer.getState().seek(usePlayer.getState().currentTime + 10_000),
              { positionMs: usePlayer.getState().currentTime + 10_000 },
            ),
        ],
      ];
      for (const [action, handler] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // action not supported by this browser
        }
      }
    }

    return () => {
      cancelled = true;
      finishSession(false);
    };
  }, [track?.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    clearPrefetchCache();
  }, [user?.id]);

  useEffect(() => {
    if (!isPlaying) cancelPrefetch();
  }, [isPlaying]);

  useEffect(() => {
    if (!user || !isPlaying || targetId || repeat === 'one' || !bufferReady) return;
    const limit = prefetchLimit();
    if (limit === 0) return;
    const playerState = usePlayer.getState();
    const current = playerState.queue[playerState.index];
    if (!current) return;

    const upcoming: Track[] = [];
    for (let offset = 1; upcoming.length < limit; offset += 1) {
      const position = playerState.index + offset;
      if (position < playerState.queue.length) {
        const next = playerState.queue[position];
        if (next) upcoming.push(next);
        continue;
      }
      if (playerState.repeat === 'all' && playerState.queue.length > 0) {
        const next = playerState.queue[position % playerState.queue.length];
        if (next) upcoming.push(next);
        continue;
      }
      break;
    }

    const seen = new Set<number>();
    const unique = upcoming.filter((item) => {
      if (seen.has(item.id) || item.id === current.id) return false;
      seen.add(item.id);
      return true;
    });
    if (unique.length === 0) return;

    const timer = window.setTimeout(() => {
      void prefetchTracks(unique, user.id, current.id);
    }, 1500);
    return () => window.clearTimeout(timer);
    // A queue/index change intentionally starts a new prefetch batch.
  }, [user?.id, isPlaying, targetId, repeat, bufferReady, track?.id, queue, index]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateBufferReady = () => {
      if (audio.readyState < 3) {
        setBufferReady(false);
        cancelPrefetch();
        return;
      }
      const position = audio.currentTime;
      let ahead = 0;
      for (let index = 0; index < audio.buffered.length; index += 1) {
        if (audio.buffered.end(index) > position) {
          ahead = Math.max(ahead, audio.buffered.end(index) - position);
        }
      }
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const targetAhead = duration > 0 ? Math.min(30, duration * 0.5) : 30;
      const ready = ahead >= targetAhead;
      setBufferReady(ready);
      if (!ready) cancelPrefetch();
    };

    const onTimeUpdate = () => {
      const now = Date.now();
      if (now - lastBufferCheckRef.current >= 1000) {
        lastBufferCheckRef.current = now;
        updateBufferReady();
      }
      if (now - lastTimeUpdateRef.current < 250) return;
      lastTimeUpdateRef.current = now;
      const position = audio.currentTime * 1000;
      usePlayer.getState().setCurrentTime(position);
      if (sessionRef.current) {
        sessionRef.current.maxPosition = Math.max(sessionRef.current.maxPosition, position);
      }
      if ('mediaSession' in navigator && navigator.mediaSession.setPositionState) {
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (duration > 0 && position <= duration * 1000) {
          try {
            navigator.mediaSession.setPositionState({
              duration,
              position: Math.min(audio.currentTime, duration),
              playbackRate: audio.playbackRate,
            });
          } catch {
            // ignore
          }
        }
      }
    };

    const onLoadedMetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0;
      if (duration > 0) usePlayer.getState().setDuration(duration);
      const target = usePlayer.getState().currentTime;
      if (target > 0) {
        const max = Number.isFinite(audio.duration) ? audio.duration : target / 1000;
        audio.currentTime = Math.min(target / 1000, max);
      }
      updateBufferReady();
    };

    const onEnded = () => {
      const state = usePlayer.getState();
      if (state.sleepAtTrackEnd) {
        state.setSleepAtTrackEnd(false);
        state.setPlaying(false);
        if (sessionRef.current) {
          sessionRef.current.maxPosition = state.duration || sessionRef.current.maxPosition;
        }
        finishSession(true);
        return;
      }
      if (sessionRef.current) {
        sessionRef.current.maxPosition = state.duration || sessionRef.current.maxPosition;
        finishSession(true);
      }
      if (state.repeat === 'one') {
        audio.currentTime = 0;
        usePlayer.getState().setCurrentTime(0);
        sessionRef.current = state.queue[state.index]
          ? {
              trackId: state.queue[state.index]!.id,
              startedAt: Date.now(),
              maxPosition: 0,
              reported: false,
            }
          : null;
        void audio.play().catch(() => usePlayer.getState().setPlaying(false));
        return;
      }

      const hasNext = state.index < state.queue.length - 1;
      if (hasNext || state.repeat === 'all') {
        state.next(true);
        return;
      }

      const seed = state.queue[state.index];
      if (!seed || extendingRef.current) return;
      if (!navigator.onLine) {
        usePlayer.getState().setPlaying(false);
        return;
      }

      extendingRef.current = true;
      const seedId = seed.id;
      void api
        .get<RadioResponse>(`/api/tracks/${seedId}/radio?limit=20`)
        .then((radio) => {
          const current = usePlayer.getState();
          if (current.queue[current.index]?.id !== seedId) return;
          const existing = new Set(current.queue.map((item) => item.id));
          const extra = radio.items.filter(
            (item) => item.id !== seedId && !existing.has(item.id),
          );
          if (extra.length === 0) {
            current.setPlaying(false);
            return;
          }
          const prefix = radio.source === 'sonic' ? t('Autoplay pintar') : t('Autoplay');
          current.appendToQueue(
            extra,
            radio.genre ? `${prefix} · ${radio.genre}` : prefix,
          );
          toast(`${prefix} menambahkan ${extra.length} lagu`, 'info');
          usePlayer.getState().next(true);
        })
        .catch(() => {
          usePlayer.getState().setPlaying(false);
          toast(
            navigator.onLine
              ? t('Gagal memuat autoplay; antrean berhenti')
              : t('Autoplay butuh koneksi'),
            'info',
          );
        })
        .finally(() => {
          extendingRef.current = false;
        });
    };

    const onError = () => {
      setBufferReady(false);
      cancelPrefetch();
      if (!audio.src) return;
      toast(t('Gagal memutar audio. Coba lagi.'), 'error');
      usePlayer.getState().setPlaying(false);
    };

    const onPlay = () => {
      updateBufferReady();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    };
    const onPause = () => {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    };
    const onWaiting = () => {
      setBufferReady(false);
      cancelPrefetch();
    };
    const onPlaying = () => updateBufferReady();
    const onCanPlay = () => updateBufferReady();
    const onProgress = () => updateBufferReady();

    const onPageHide = () => finishSession(false);

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('stalled', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('progress', onProgress);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('stalled', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('progress', onProgress);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onDesktopMedia = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      const remoteTarget = useRemote.getState().targetId;
      if (remoteTarget) {
        const remoteAction = action as RemoteCommandType;
        if (['toggle', 'play', 'pause', 'next', 'prev', 'shuffle', 'repeat'].includes(remoteAction)) {
          void sendRemoteCommand(remoteTarget, remoteAction).catch(() => undefined);
        }
        return;
      }
      const player = usePlayer.getState();
      switch (action) {
        case 'toggle':
          player.toggle();
          break;
        case 'play':
          player.setPlaying(true);
          break;
        case 'pause':
          player.setPlaying(false);
          break;
        case 'next':
          player.next();
          break;
        case 'prev':
          player.prev();
          break;
        case 'shuffle':
          player.toggleShuffle();
          break;
        case 'repeat':
          player.cycleRepeat();
          break;
      }
    };
    window.addEventListener('nada:media', onDesktopMedia);
    return () => window.removeEventListener('nada:media', onDesktopMedia);
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  return <audio ref={audioRef} preload="metadata" playsInline />;
}
