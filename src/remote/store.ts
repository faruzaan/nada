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
  setDevices: (devices: RemoteDevice[]) => void;
  setTarget: (targetId: string | null, targetState?: RemotePlayerState | null) => void;
  setTargetState: (state: RemotePlayerState | null) => void;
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
      setDevices: (devices) =>
        set((state) => {
          const target = devices.find((device) => device.id === state.targetId);
          return {
            devices,
            ...(target?.state ? { targetState: target.state } : {}),
          };
        }),
      setTarget: (targetId, targetState = null) => set({ targetId, targetState }),
      setTargetState: (targetState) => set({ targetState }),
    }),
    {
      name: 'nada.remote',
      partialize: (state) => ({ targetId: state.targetId }),
    },
  ),
);
