import type { Track } from '../../shared/types';
import { usePlayer, type RepeatMode } from '../player/store';
import type { RemotePlayerState } from './store';

export interface RemoteSession {
  queue: Track[];
  index: number;
  positionMs: number;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  contextLabel: string | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function currentRemoteSession(): RemoteSession | null {
  const state = usePlayer.getState();
  if (state.queue.length === 0) return null;
  return {
    queue: state.queue.slice(0, 500),
    index: clamp(state.index, 0, Math.min(state.queue.length, 500) - 1),
    positionMs: Math.max(0, state.currentTime),
    isPlaying: state.isPlaying,
    volume: clamp(state.volume, 0, 1),
    muted: state.muted,
    shuffle: state.shuffle,
    repeat: state.repeat,
    contextLabel: state.contextLabel,
  };
}

export function sessionFromTargetState(
  state: (RemotePlayerState & { positionMs?: number }) | null,
): RemoteSession | null {
  if (!state?.queue?.length) return null;
  const queue = state.queue.slice(0, 500);
  return {
    queue,
    index: clamp(state.index ?? 0, 0, queue.length - 1),
    positionMs: Math.max(0, state.positionMs ?? state.currentTime ?? 0),
    isPlaying: Boolean(state.isPlaying),
    volume: clamp(state.volume ?? 0.85, 0, 1),
    muted: Boolean(state.muted),
    shuffle: Boolean(state.shuffle),
    repeat: state.repeat ?? 'off',
    contextLabel: state.contextLabel ?? null,
  };
}

export function applyRemoteSession(session: RemoteSession): void {
  usePlayer.getState().applySession({
    queue: session.queue,
    index: session.index,
    currentTime: session.positionMs,
    isPlaying: session.isPlaying,
    volume: session.volume,
    muted: session.muted,
    shuffle: session.shuffle,
    repeat: session.repeat,
    contextLabel: session.contextLabel,
  });
}
