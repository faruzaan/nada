import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { usePlayer } from '../player/store';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { MiniPlayer, PlayerBar } from './PlayerBar';
import { MobileNav } from './MobileNav';
import { NowPlaying } from './NowPlaying';
import { RightPanel } from './RightPanel';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const player = usePlayer.getState();
      if (event.code === 'Space') {
        event.preventDefault();
        player.toggle();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (event.shiftKey) player.next();
        else player.seek(player.currentTime + 5000);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (event.shiftKey) player.prev();
        else player.seek(Math.max(0, player.currentTime - 5000));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        player.setVolume(Math.min(1, player.volume + 0.05));
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        player.setVolume(Math.max(0, player.volume - 0.05));
      } else if (event.key.toLowerCase() === 'm') {
        player.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

export function AppShell() {
  const rightPanel = usePlayer((state) => state.rightPanel);
  useKeyboardShortcuts();

  return (
    <div className={`app-shell ${rightPanel ? 'app-shell--panel' : ''}`}>
      <Sidebar />
      <div className="app-main">
        <TopBar />
        <main className="app-content">
          <Outlet />
        </main>
        <RightPanel />
      </div>
      <PlayerBar />
      <MiniPlayer />
      <MobileNav />
      <NowPlaying />
      <AddToPlaylistModal />
    </div>
  );
}
