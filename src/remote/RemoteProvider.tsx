import { useEffect, useRef } from 'react';
import { ApiError, api } from '../api';
import { useAuth } from '../auth';
import { t } from '../i18n';
import { toast } from '../ui/toast';
import { useCurrentTrack, usePlayer } from '../player/store';
import { useRemote, type RemoteDevice, type RemotePlayerState } from './store';
import { applyRemoteSession, sessionFromTargetState } from './session';
import type { RemoteCommandType } from './commands';

interface CommandPayload {
  targetDeviceId: string;
  type: RemoteCommandType;
  payload?: unknown;
}

function snapshot() {
  const state = usePlayer.getState();
  const track = state.queue[state.index] ?? null;
  return {
    track,
    isPlaying: state.isPlaying,
    currentTime: state.currentTime,
    duration: state.duration,
    volume: state.volume,
    muted: state.muted,
    shuffle: state.shuffle,
    repeat: state.repeat,
    contextLabel: state.contextLabel,
    queue: state.queue.slice(0, 500),
    index: state.index,
    updatedAt: new Date().toISOString(),
  };
}

function applyCommand(command: CommandPayload): void {
  const player = usePlayer.getState();
  const payload = command.payload as
    | { positionMs?: number; volume?: number; index?: number; queue?: unknown[] }
    | undefined;
  switch (command.type) {
    case 'play':
      player.setPlaying(true);
      break;
    case 'pause':
      player.setPlaying(false);
      break;
    case 'toggle':
      player.toggle();
      break;
    case 'next':
      player.next();
      break;
    case 'prev':
      player.prev();
      break;
    case 'seek':
      if (typeof payload?.positionMs === 'number') {
        player.seek(Math.max(0, payload.positionMs));
      }
      break;
    case 'volume':
      if (typeof payload?.volume === 'number') {
        player.setVolume(Math.max(0, Math.min(1, payload.volume)));
      }
      break;
    case 'mute':
      player.toggleMute();
      break;
    case 'shuffle':
      player.toggleShuffle();
      break;
    case 'repeat':
      player.cycleRepeat();
      break;
    case 'transfer': {
      const session = sessionFromTargetState(
        command.payload as (RemotePlayerState & { positionMs?: number }) | null,
      );
      if (session) applyRemoteSession(session);
      break;
    }
    case 'jump':
      if (typeof payload?.index === 'number') player.jumpTo(payload.index);
      break;
    case 'remove':
      if (typeof payload?.index === 'number') player.removeFromQueue(payload.index);
      break;
    case 'clearQueue':
      player.clearQueue();
      break;
  }
}

export function RemoteProvider() {
  const { user } = useAuth();
  const { deviceId, deviceName, deviceKind, targetId } = useRemote();
  const track = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const reportRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!user) {
      useRemote.getState().setDevices([]);
      useRemote.getState().setTarget(null);
      return;
    }

    let closed = false;
    let source: EventSource | null = null;
    let registerTimer: number | null = null;

    const register = async () => {
      try {
        await api.post('/api/devices/register', {
          deviceId,
          name: deviceName,
          kind: deviceKind,
        });
      } catch {
        if (!closed) registerTimer = window.setTimeout(register, 3000);
      }
    };

    void register();
    source = new EventSource(`/api/devices/events?deviceId=${encodeURIComponent(deviceId)}`);
    source.addEventListener('devices', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { items: RemoteDevice[] };
        useRemote.getState().setDevices(data.items);
        const targetId = useRemote.getState().targetId;
        if (targetId) {
          const target = data.items.find((device) => device.id === targetId);
          if (!target || !target.isActive) {
            useRemote.getState().setTarget(null);
            toast(t('Perangkat tujuan sedang offline'), 'info');
          }
        }
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('state', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          deviceId: string;
          state: RemotePlayerState;
        };
        if (data.deviceId === useRemote.getState().targetId) {
          useRemote.getState().setTargetState(data.state);
        }
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('progress', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          deviceId: string;
          currentTime: number;
          duration?: number;
          isPlaying: boolean;
        };
        if (data.deviceId === useRemote.getState().targetId) {
          useRemote.getState().patchTargetState({
            currentTime: data.currentTime,
            ...(typeof data.duration === 'number' ? { duration: data.duration } : {}),
            isPlaying: data.isPlaying,
          });
        }
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('command', (event) => {
      try {
        const command = JSON.parse((event as MessageEvent).data) as CommandPayload;
        if (command.targetDeviceId !== deviceId) return;
        applyCommand(command);
        reportRef.current?.();
      } catch {
        // ignore malformed event
      }
    });

    reportRef.current = () => {
      void api
        .post('/api/devices/heartbeat', { deviceId, state: snapshot() })
        .catch((error) => {
          if (error instanceof ApiError && error.status === 404) void register();
        });
    };

    const report = () => reportRef.current?.();
    report();
    const heartbeat = window.setInterval(report, 5000);

    return () => {
      closed = true;
      if (registerTimer) window.clearTimeout(registerTimer);
      window.clearInterval(heartbeat);
      source?.close();
      reportRef.current = null;
      void api.delete(`/api/devices/${encodeURIComponent(deviceId)}`).catch(() => undefined);
    };
  }, [user?.id, deviceId, deviceName, deviceKind]);

  useEffect(() => {
    if (!user) return;
    if (targetId) usePlayer.getState().setPlaying(false);
  }, [targetId, user]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => reportRef.current?.(), 250);
    return () => window.clearTimeout(timer);
  }, [user, track?.id, isPlaying, volume, muted, shuffle, repeat, queue, index]);

  useEffect(() => {
    if (!user) return;
    const progress = () => {
      const state = usePlayer.getState();
      if (!state.isPlaying) return;
      const currentTrack = state.queue[state.index];
      if (!currentTrack) return;
      void api
        .post('/api/devices/progress', {
          deviceId,
          trackId: currentTrack.id,
          currentTime: state.currentTime,
          duration: state.duration || currentTrack.durationMs,
          isPlaying: true,
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(progress, 1000);
    return () => window.clearInterval(timer);
  }, [user?.id, deviceId]);

  useEffect(() => {
    if (!user || !targetId) return;
    let cancelled = false;
    const poll = async () => {
      if (Date.now() < useRemote.getState().optimisticUntil) return;
      try {
        const response = await api.get<{ state: RemotePlayerState | null }>(
          `/api/devices/${encodeURIComponent(targetId)}/state`,
        );
        if (!cancelled && response.state) {
          useRemote.getState().setTargetState(response.state);
        }
      } catch {
        // transient poll failures are ignored; SSE remains the primary path
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user?.id, targetId]);

  return null;
}
