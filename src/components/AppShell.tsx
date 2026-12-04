import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { usePlayer } from '../player/store';
import { useRemote } from '../remote/store';
import { sendRemoteCommand, type RemoteCommandType } from '../remote/commands';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { DesktopMini } from './DesktopMini';
import { KeyboardHelp } from './KeyboardHelp';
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

function useKeyboardShortcuts(onHelp: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const remote = useRemote.getState();
      if (remote.targetId) {
        const state = remote.targetState;
        const send = (type: RemoteCommandType, payload?: unknown) => {
          void sendRemoteCommand(remote.targetId!, type, payload).catch(() => undefined);
        };
        if (event.code === 'Space') {
          event.preventDefault();
          send('toggle');
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          if (event.shiftKey) send('next');
          else send('seek', { positionMs: (state?.currentTime ?? 0) + 5000 });
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          if (event.shiftKey) send('prev');
          else send('seek', { positionMs: Math.max(0, (state?.currentTime ?? 0) - 5000) });
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          send('volume', { volume: Math.min(1, (state?.volume ?? 0.85) + 0.05) });
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          send('volume', { volume: Math.max(0, (state?.volume ?? 0.85) - 0.05) });
        } else if (event.key.toLowerCase() === 'm') {
          send('mute');
        } else if (event.key === '?') {
          event.preventDefault();
          onHelp();
        }
        return;
      }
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
      } else if (event.key === '?') {
        event.preventDefault();
        onHelp();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onHelp]);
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
  const [helpOpen, setHelpOpen] = useState(false);
  useKeyboardShortcuts(() => setHelpOpen(true));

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
      <KeyboardHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
