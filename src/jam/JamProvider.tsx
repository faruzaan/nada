import { useEffect, useRef } from 'react';
import type { JamMember, JamPlayerState, JamSession, Track } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { t } from '../i18n';
import { useCurrentTrack, usePlayer } from '../player/store';
import { useRemote } from '../remote/store';
import { toast } from '../ui/toast';
import { useJam } from './store';

interface JamCommand {
  targetDeviceId: string;
  fromDeviceId: string;
  fromName: string;
  type:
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
  payload?: {
    positionMs?: number;
    volume?: number;
    index?: number;
    track?: Track;
    next?: boolean;
  };
}

function snapshot(): JamPlayerState {
  const state = usePlayer.getState();
  return {
    track: state.queue[state.index] ?? null,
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
  };
}

function applyJamCommand(command: JamCommand): void {
  const player = usePlayer.getState();
  const payload = command.payload;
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
    case 'jump':
      if (typeof payload?.index === 'number') player.jumpTo(payload.index);
      break;
    case 'remove':
      if (typeof payload?.index === 'number') player.removeFromQueue(payload.index);
      break;
    case 'clearQueue':
      player.clearQueue();
      break;
    case 'add':
      if (payload?.track) {
        if (payload.next) player.playNext(payload.track);
        else player.addToQueue(payload.track);
      }
      break;
  }
}

export function JamProvider() {
  const { user } = useAuth();
  const { deviceId, deviceName } = useRemote();
  const session = useJam((state) => state.session);
  const role = useJam((state) => state.role);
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
    if (!user || !session || !role) return;
    const code = session.code;
    let source: EventSource | null = null;

    source = new EventSource(
      `/api/jam/events?code=${encodeURIComponent(code)}&deviceId=${encodeURIComponent(deviceId)}`,
    );
    source.addEventListener('session', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { session: JamSession };
        useJam.getState().setSession(data.session, role);
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('members', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { members: JamMember[] };
        useJam.getState().setMembers(data.members);
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('state', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { state: JamPlayerState };
        useJam.getState().setState(data.state);
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('command', (event) => {
      try {
        const command = JSON.parse((event as MessageEvent).data) as JamCommand;
        if (command.targetDeviceId !== deviceId) return;
        applyJamCommand(command);
        window.setTimeout(() => reportRef.current?.(), 120);
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('ended', () => {
      useJam.getState().clear();
      toast(t('Jam berakhir'), 'info');
    });

    reportRef.current = () => {
      void api
        .post(`/api/jam/${encodeURIComponent(code)}/state`, {
          deviceId,
          state: snapshot(),
        })
        .catch(() => undefined);
    };

    if (role === 'host') {
      reportRef.current();
      const timer = window.setInterval(() => reportRef.current?.(), 2000);
      return () => {
        window.clearInterval(timer);
        source?.close();
        reportRef.current = null;
      };
    }

    return () => {
      source?.close();
      reportRef.current = null;
    };
  }, [user, session?.code, role, deviceId, deviceName]);

  useEffect(() => {
    if (role !== 'guest' || !session) return;
    usePlayer.getState().setPlaying(false);
  }, [role, session?.code]);

  useEffect(() => {
    if (!user || !session || role !== 'host') return;
    const timer = window.setTimeout(() => reportRef.current?.(), 250);
    return () => window.clearTimeout(timer);
  }, [user, session?.code, role, track?.id, isPlaying, queue, index, volume, muted, shuffle, repeat]);

  return null;
}
