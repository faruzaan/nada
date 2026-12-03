import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogOut, Settings, Sparkles, UserRound, WifiOff } from 'lucide-react';
import { useAuth } from '../auth';
import { useOnline } from '../lib/useOnline';
import { Menu, type MenuItem } from './Menu';

const TITLES: Record<string, string> = {
  '/': 'Beranda',
  '/search': 'Cari',
  '/library': 'Koleksi',
  '/liked': 'Liked Songs',
  '/downloads': 'Downloads',
  '/settings': 'Pengaturan',
  '/car': 'Car Mode',
};

export function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const online = useOnline();
  const title =
    TITLES[location.pathname] ??
    (location.pathname.startsWith('/album/')
      ? 'Album'
      : location.pathname.startsWith('/artist/')
        ? 'Artist'
        : location.pathname.startsWith('/playlist/')
          ? 'Playlist'
          : 'Nada');

  const items: MenuItem[] = [
    {
      label: 'Pengaturan',
      icon: <Settings size={16} />,
      onSelect: () => navigate('/settings'),
    },
    {
      label: 'Car Mode',
      icon: <Sparkles size={16} />,
      onSelect: () => navigate('/car'),
    },
    {
      label: 'Keluar',
      icon: <LogOut size={16} />,
      danger: true,
      onSelect: () => void logout(),
    },
  ];

  return (
    <header className="topbar">
      <div className="topbar__left">
        <div className="topbar__history">
          <button
            type="button"
            className="icon-button"
            onClick={() => navigate(-1)}
            aria-label="Kembali"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => navigate(1)}
            aria-label="Maju"
          >
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="topbar__title">{title}</div>
      </div>
      <div className="topbar__right">
        {!online && (
          <span className="offline-pill">
            <WifiOff size={14} /> Offline
          </span>
        )}
        <div className="topbar__user">
          <span className="topbar__username">{user?.username}</span>
          <Menu
            items={items}
            label="Menu pengguna"
            className="user-menu"
            trigger={
              <span className="avatar">
                <UserRound size={17} />
              </span>
            }
          />
        </div>
      </div>
    </header>
  );
}
