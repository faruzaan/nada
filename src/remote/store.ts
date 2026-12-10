import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '../../shared/types';

export interface RemoteDevice {
  id: string;
  name: string;
  kind: 'browser' | 'mobile' | 'car' | 'unknown';
  lastSeenAt: string;
  isActive: boolean;
  state?: RemotePlayerState | null;
}

export interface RemotePlayerState {
  track?: Track | null;
  isPlaying?: boolean;
  currentTime?: number;
  duration?: number;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeat?: 'off' | 'all' | 'one';
  contextLabel?: string | null;
  queue?: Track[];
  index?: number;
  updatedAt?: string;
}

interface RemoteStore {
  deviceId: string;
  deviceName: string;
  deviceKind: 'browser' | 'mobile';
  devices: RemoteDevice[];
  targetId: string | null;
  targetState: RemotePlayerState | null;
  optimisticUntil: number;
  setDevices: (devices: RemoteDevice[]) => void;
  setTarget: (targetId: string | null, targetState?: RemotePlayerState | null) => void;
  setTargetState: (state: RemotePlayerState | null) => void;
  patchTargetState: (patch: Partial<RemotePlayerState>) => void;
  applyOptimistic: (type: string, payload?: unknown) => void;
}

function createDeviceId(): string {
  const key = 'nada.deviceId';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function detectDevice(): { name: string; kind: 'browser' | 'mobile' } {
  const ua = navigator.userAgent;
  const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return { name: `${platform} · ${browser}`, kind: mobile ? 'mobile' : 'browser' };
}

const detected = detectDevice();

export const useRemote = create<RemoteStore>()(
  persist(
    (set) => ({
      deviceId: createDeviceId(),
      deviceName: detected.name,
      deviceKind: detected.kind,
      devices: [],
      targetId: null,
      targetState: null,
      optimisticUntil: 0,
      setDevices: (devices) =>
        set((state) => {
          const target = devices.find((device) => device.id === state.targetId);
          return {
            devices,
            ...(target?.state ? { targetState: target.state } : {}),
          };
        }),
      setTarget: (targetId, targetState = null) =>
        set({ targetId, targetState, optimisticUntil: 0 }),
      setTargetState: (targetState) => set({ targetState }),
      patchTargetState: (patch) =>
        set((state) =>
          state.targetState
            ? { targetState: { ...state.targetState, ...patch } }
            : state,
        ),
      applyOptimistic: (type, payload) =>
        set((state) => {
          if (!state.targetState) return state;
          const next = { ...state.targetState };
          const data = payload as { positionMs?: number; volume?: number } | undefined;
          switch (type) {
            case 'play':
              next.isPlaying = true;
              break;
            case 'pause':
              next.isPlaying = false;
              break;
            case 'toggle':
              next.isPlaying = !next.isPlaying;
              break;
            case 'volume':
              if (typeof data?.volume === 'number') {
                const volume = Math.max(0, Math.min(1, data.volume));
                next.volume = volume;
                next.muted = volume <= 0;
              }
              break;
            case 'mute':
              next.muted = !next.muted;
              break;
            case 'shuffle':
              next.shuffle = !next.shuffle;
              break;
            case 'repeat':
              next.repeat =
                next.repeat === 'off' ? 'all' : next.repeat === 'all' ? 'one' : 'off';
              break;
            case 'seek':
              if (typeof data?.positionMs === 'number') {
                next.currentTime = Math.max(0, data.positionMs);
              }
              break;
            default:
              return state;
          }
          return { targetState: next, optimisticUntil: Date.now() + 1200 };
        }),
    }),
    {
      name: 'nada.remote',
      partialize: (state) => ({ targetId: state.targetId }),
    },
  ),
);
