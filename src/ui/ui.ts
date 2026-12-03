import { create } from 'zustand';
import type { Track } from '../../shared/types';

interface UIState {
  addToPlaylistTrack: Track | null;
  openAddToPlaylist: (track: Track) => void;
  closeAddToPlaylist: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}

export const useUI = create<UIState>((set) => ({
  addToPlaylistTrack: null,
  openAddToPlaylist: (track) => set({ addToPlaylistTrack: track }),
  closeAddToPlaylist: () => set({ addToPlaylistTrack: null }),
  searchOpen: false,
  setSearchOpen: (open) => set({ searchOpen: open }),
}));
