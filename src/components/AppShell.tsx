import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { usePlayer } from '../player/store';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { DesktopMini } from './DesktopMini';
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

function useDesktopMiniMode() {
  const [mini, setMini] = useState(() => {
    try {
      return localStorage.getItem('nada.mini') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = Boolean((event as CustomEvent<string>).detail === 'true');
      setMini(next);
      try {
        localStorage.setItem('nada.mini', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('nada:mini', onChange);
    return () => window.removeEventListener('nada:mini', onChange);
  }, []);

  return mini;
}

export function AppShell() {
  const rightPanel = usePlayer((state) => state.rightPanel);
  const mini = useDesktopMiniMode();
  useKeyboardShortcuts();

  if (mini) return <DesktopMini />;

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
