import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  MonitorSpeaker,
  Settings,
  Sparkles,
  Trophy,
  Tv,
  UserRound,
  Users,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useOnline } from '../lib/useOnline';
import { useRemote } from '../remote/store';
import { useUI } from '../ui/ui';
import { Menu, type MenuItem } from './Menu';

const TITLES: Record<string, string> = {
  '/': 'Beranda',
  '/search': 'Cari',
  '/library': 'Koleksi',
  '/liked': 'Liked Songs',
  '/downloads': 'Downloads',
  '/stats': 'Statistik',
  '/wrapped': 'Wrapped',
  '/jam': 'Jam',
  '/settings': 'Pengaturan',
  '/car': 'Car Mode',
};
export function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const online = useOnline();
  const deviceId = useRemote((state) => state.deviceId);
  const devices = useRemote((state) => state.devices);
  const targetId = useRemote((state) => state.targetId);
  const openRemote = useUI((state) => state.openRemote);
  const targetName = devices.find((device) => device.id === targetId)?.name ?? null;
  const remoteLabel = targetName
    ? t('Mengontrol {name}', { name: targetName })
    : t('Remote control');
  const remoteCount = devices.filter(
    (device) => device.id !== deviceId && device.isActive,
  ).length;
  const title = t(
    TITLES[location.pathname] ??
      (location.pathname.startsWith('/album/')
        ? 'Album (singular)'
        : location.pathname.startsWith('/artist/')
          ? 'Artist (singular)'
          : location.pathname.startsWith('/playlist/')
            ? 'Playlist (singular)'
            : location.pathname.startsWith('/liked/')
              ? 'Liked Songs'
              : location.pathname.startsWith('/u/')
                ? 'Profil'
                : 'Nada'),
  );

  const items: MenuItem[] = [
    {
      label: t('Profil'),
      icon: <UserRound size={16} />,
      onSelect: () => navigate(`/u/${user?.username ?? ''}`),
    },
    {
      label: t('Pengaturan'),
      icon: <Settings size={16} />,
      onSelect: () => navigate('/settings'),
    },
    {
      label: t('Wrapped'),
      icon: <Trophy size={16} />,
      onSelect: () => navigate('/wrapped'),
    },
    {
      label: t('Car Mode'),
      icon: <Sparkles size={16} />,
      onSelect: () => navigate('/car'),
    },
    {
      label: t('TV Mode'),
      icon: <Tv size={16} />,
      onSelect: () => navigate('/tv'),
    },
    {
      label: t('Jam'),
      icon: <Users size={16} />,
      onSelect: () => navigate('/jam'),
    },
    {
      label: t('Keluar'),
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
            aria-label={t('Kembali')}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => navigate(1)}
            aria-label={t('Maju')}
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
        {targetName && <span className="remote-target-label">{targetName}</span>}
        <button
          type="button"
          className="icon-button"
          onClick={openRemote}
          aria-label={remoteLabel}
          title={remoteLabel}
        >
          <MonitorSpeaker size={19} />
          {remoteCount > 0 && <span className="remote-count">{remoteCount}</span>}
        </button>
        <div className="topbar__user">
          <span className="topbar__username">{user?.username}</span>
          <Menu
            items={items}
            label={t('Menu pengguna')}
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
