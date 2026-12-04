import { create } from 'zustand';
import type { JamMember, JamPlayerState, JamSession } from '../../shared/types';

interface JamStore {
  role: 'host' | 'guest' | null;
  session: JamSession | null;
  setSession: (session: JamSession, role: 'host' | 'guest') => void;
  setMembers: (members: JamMember[]) => void;
  setState: (state: JamPlayerState | null) => void;
  clear: () => void;
}

export const useJam = create<JamStore>((set) => ({
  role: null,
  session: null,
  setSession: (session, role) => set({ session, role }),
  setMembers: (members) =>
    set((state) => (state.session ? { session: { ...state.session, members } } : state)),
  setState: (playerState) =>
    set((state) =>
      state.session ? { session: { ...state.session, state: playerState } } : state,
    ),
  clear: () => set({ role: null, session: null }),
}));
