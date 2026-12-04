import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '../../shared/types';

export type RepeatMode = 'off' | 'all' | 'one';
export type RightPanel = 'queue' | 'lyrics' | null;

export interface PlayerState {
  queue: Track[];
  index: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  contextLabel: string | null;
  seekNonce: number;
  nowPlayingOpen: boolean;
  rightPanel: RightPanel;
  sleepTimerEnd: number | null;
  sleepAtTrackEnd: boolean;
  playQueue: (tracks: Track[], startIndex?: number, contextLabel?: string | null) => void;
  applySession: (session: {
    queue: Track[];
    index: number;
    currentTime: number;
    isPlaying: boolean;
    volume: number;
    muted: boolean;
    shuffle: boolean;
    repeat: RepeatMode;
    contextLabel: string | null;
  }) => void;
  playTrack: (track: Track, contextLabel?: string | null) => void;
  addToQueue: (track: Track) => void;
  appendToQueue: (tracks: Track[], contextLabel?: string | null) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  jumpTo: (index: number) => void;
  toggle: () => void;
  next: (automatic?: boolean) => void;
  prev: () => void;
  seek: (ms: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setCurrentTime: (ms: number) => void;
  setDuration: (ms: number) => void;
  setPlaying: (playing: boolean) => void;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  setRightPanel: (panel: RightPanel) => void;
  setSleepTimer: (minutes: number | null) => void;
  setSleepAtTrackEnd: (enabled: boolean) => void;
  updateTrackFavorite: (trackId: number, isFavorite: boolean) => void;
  replaceQueue: (tracks: Track[]) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      index: 0,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      volume: 0.85,
      muted: false,
      shuffle: false,
      repeat: 'off',
      contextLabel: null,
      seekNonce: 0,
      nowPlayingOpen: false,
      rightPanel: null,
      sleepTimerEnd: null,
      sleepAtTrackEnd: false,

      playQueue: (tracks, startIndex = 0, contextLabel = null) => {
        if (tracks.length === 0) return;
        const index = clamp(Math.floor(startIndex), 0, tracks.length - 1);
        const track = tracks[index];
        set({
          queue: tracks,
          index,
          isPlaying: true,
          currentTime: 0,
          duration: track?.durationMs ?? 0,
          contextLabel,
          seekNonce: get().seekNonce + 1,
        });
      },

      applySession: (session) => {
        const queue = session.queue.filter(Boolean);
        if (queue.length === 0) return;
        const index = clamp(Math.floor(session.index), 0, queue.length - 1);
        set({
          queue,
          index,
          isPlaying: session.isPlaying,
          currentTime: Math.max(0, session.currentTime),
          duration: queue[index]?.durationMs ?? 0,
          volume: clamp(session.volume, 0, 1),
          muted: session.muted,
          shuffle: session.shuffle,
          repeat: session.repeat,
          contextLabel: session.contextLabel,
          seekNonce: get().seekNonce + 1,
        });
      },

      playTrack: (track, contextLabel = null) => {
        get().playQueue([track], 0, contextLabel);
      },

      addToQueue: (track) => {
        if (get().queue.length === 0) {
          get().playQueue([track], 0);
          return;
        }
        set((state) => ({ queue: [...state.queue, track] }));
      },

      appendToQueue: (tracks, contextLabel = null) => {
        if (tracks.length === 0) return;
        set((state) => ({
          queue: [...state.queue, ...tracks],
          ...(contextLabel ? { contextLabel } : {}),
        }));
      },

      playNext: (track) => {
        if (get().queue.length === 0) {
          get().playQueue([track], 0);
          return;
        }
        set((state) => {
          const queue = [...state.queue];
          queue.splice(state.index + 1, 0, track);
          return { queue };
        });
      },

      removeFromQueue: (removeIndex) => {
        set((state) => {
          if (removeIndex < 0 || removeIndex >= state.queue.length) return state;
          const queue = state.queue.filter((_, index) => index !== removeIndex);
          if (queue.length === 0) {
            return {
              queue: [],
              index: 0,
              isPlaying: false,
              currentTime: 0,
              duration: 0,
              contextLabel: null,
            };
          }
          let index = state.index;
          if (removeIndex < state.index) index -= 1;
          if (removeIndex === state.index) {
            index = Math.min(state.index, queue.length - 1);
            return {
              queue,
              index,
              currentTime: 0,
              duration: queue[index]?.durationMs ?? 0,
              seekNonce: state.seekNonce + 1,
            };
          }
          return { queue, index };
        });
      },

      moveInQueue: (from, to) => {
        set((state) => {
          if (
            from === to ||
            from < 0 ||
            to < 0 ||
            from >= state.queue.length ||
            to >= state.queue.length
          ) {
            return state;
          }
          const queue = [...state.queue];
          const [item] = queue.splice(from, 1);
          if (!item) return state;
          queue.splice(to, 0, item);
          let index = state.index;
          if (state.index === from) index = to;
          else if (from < state.index && to >= state.index) index -= 1;
          else if (from > state.index && to <= state.index) index += 1;
          return { queue, index };
        });
      },

      clearQueue: () =>
        set({
          queue: [],
          index: 0,
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          contextLabel: null,
        }),

      jumpTo: (index) => {
        const state = get();
        const track = state.queue[index];
        if (!track) return;
        set({
          index,
          isPlaying: true,
          currentTime: 0,
          duration: track.durationMs,
          seekNonce: state.seekNonce + 1,
        });
      },

      toggle: () => {
        if (get().queue.length === 0) return;
        set((state) => ({ isPlaying: !state.isPlaying }));
      },

      next: (automatic = false) => {
        const state = get();
        if (state.queue.length === 0) return;
        if (automatic && state.repeat === 'one') {
          set({ currentTime: 0, isPlaying: true, seekNonce: state.seekNonce + 1 });
          return;
        }

        let nextIndex: number;
        if (state.shuffle && state.queue.length > 1) {
          const candidates = state.queue
            .map((_, index) => index)
            .filter((index) => index !== state.index);
          const weights = candidates.map((index) => {
            const track = state.queue[index];
            if (!track) return 1;
            const plays = Math.min(track.playCount ?? 0, 25);
            const favorite = track.isFavorite ? 2.5 : 1;
            const days = track.lastPlayedAt
              ? (Date.now() - new Date(track.lastPlayedAt).getTime()) / 86_400_000
              : 365;
            const recency = days < 1 ? 0.35 : days < 3 ? 0.6 : days < 14 ? 0.85 : 1;
            return (1 + plays * 0.4) * favorite * recency;
          });
          const total = weights.reduce((sum, weight) => sum + weight, 0);
          let pick = Math.random() * total;
          nextIndex = candidates[candidates.length - 1] ?? 0;
          for (let index = 0; index < candidates.length; index += 1) {
            pick -= weights[index] ?? 0;
            if (pick <= 0) {
              nextIndex = candidates[index] ?? nextIndex;
              break;
            }
          }
        } else {
          nextIndex = state.index + 1;
        }

        if (nextIndex >= state.queue.length) {
          if (state.repeat === 'all') nextIndex = 0;
          else {
            set({ isPlaying: false, currentTime: state.duration });
            return;
          }
        }

        const track = state.queue[nextIndex];
        set({
          index: nextIndex,
          isPlaying: true,
          currentTime: 0,
          duration: track?.durationMs ?? 0,
          seekNonce: state.seekNonce + 1,
        });
      },

      prev: () => {
        const state = get();
        if (state.queue.length === 0) return;
        if (state.currentTime > 3000) {
          set({ currentTime: 0, seekNonce: state.seekNonce + 1 });
          return;
        }
        let index = state.index - 1;
        if (index < 0) index = state.repeat === 'all' ? state.queue.length - 1 : 0;
        const track = state.queue[index];
        set({
          index,
          isPlaying: true,
          currentTime: 0,
          duration: track?.durationMs ?? 0,
          seekNonce: state.seekNonce + 1,
        });
      },

      seek: (ms) => {
        const state = get();
        const next = clamp(ms, 0, state.duration || Number.MAX_SAFE_INTEGER);
        set({ currentTime: next, seekNonce: state.seekNonce + 1 });
      },

      setVolume: (volume) => {
        const next = clamp(volume, 0, 1);
        set({ volume: next, muted: next === 0 ? true : false });
      },

      toggleMute: () => set((state) => ({ muted: !state.muted })),

      toggleShuffle: () => set((state) => ({ shuffle: !state.shuffle })),

      cycleRepeat: () =>
        set((state) => ({
          repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off',
        })),

      setCurrentTime: (ms) => set({ currentTime: Math.max(0, ms) }),
      setDuration: (ms) => set({ duration: Math.max(0, ms) }),
      setPlaying: (playing) => set({ isPlaying: playing }),
      openNowPlaying: () => set({ nowPlayingOpen: true }),
      closeNowPlaying: () => set({ nowPlayingOpen: false }),
      setRightPanel: (panel) => set({ rightPanel: panel }),
      setSleepTimer: (minutes) =>
        set({
          sleepTimerEnd: minutes ? Date.now() + minutes * 60_000 : null,
          sleepAtTrackEnd: false,
        }),
      setSleepAtTrackEnd: (enabled) =>
        set({ sleepAtTrackEnd: enabled, sleepTimerEnd: null }),

      updateTrackFavorite: (trackId, isFavorite) =>
        set((state) => ({
          queue: state.queue.map((track) =>
            track.id === trackId ? { ...track, isFavorite } : track,
          ),
        })),

      replaceQueue: (tracks) => set({ queue: tracks }),
    }),
    {
      name: 'nada.player',
      partialize: (state) => ({
        queue: state.queue,
        index: state.index,
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeat: state.repeat,
        contextLabel: state.contextLabel,
      }),
    },
  ),
);

export function useCurrentTrack(): Track | null {
  return usePlayer((state) => state.queue[state.index] ?? null);
}
