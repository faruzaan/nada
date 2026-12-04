import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Download,
  Heart,
  Home,
  Library,
  ListMusic,
  Plus,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { PlaylistSummary, Visibility } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { BrandMark } from './BrandMark';
import { Modal } from './Modal';
import { toast } from '../ui/toast';
import { useI18n } from '../i18n';

function navClass({ isActive }: { isActive: boolean }): string {
  return `nav-link ${isActive ? 'is-active' : ''}`;
}

export function Sidebar() {
  const { user } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [busy, setBusy] = useState(false);
  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<{ items: PlaylistSummary[] }>('/api/playlists'),
  });
  const ownPlaylists = playlists.data?.items.filter(
    (playlist) => playlist.role === 'owner' || playlist.role === 'editor' || playlist.role === 'viewer',
  ) ?? [];

  async function createPlaylist(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const playlist = await api.post<PlaylistSummary>('/api/playlists', {
        name: name.trim(),
        visibility,
      });
      setName('');
      setVisibility('private');
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(t('Playlist dibuat'), 'success');
      navigate(`/playlist/${playlist.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat playlist'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="sidebar">
      <NavLink to="/" className="brand">
        <BrandMark />
        <span className="brand-name">Nada</span>
      </NavLink>

      <nav className="sidebar__nav">
        <NavLink to="/" end className={navClass}>
          <Home size={20} />
          <span>{t('Beranda')}</span>
        </NavLink>
        <NavLink to="/search" className={navClass}>
          <Search size={20} />
          <span>{t('Cari')}</span>
        </NavLink>
        <NavLink to="/library" className={navClass}>
          <Library size={20} />
          <span>{t('Koleksi')}</span>
        </NavLink>
      </nav>

      <div className="sidebar__section">
        <div className="sidebar__label">{t('Musik kamu')}</div>
        <NavLink to="/liked" className={navClass}>
          <Heart size={18} />
          <span>Liked Songs</span>
        </NavLink>
        <NavLink to="/downloads" className={navClass}>
          <Download size={18} />
          <span>{t('Downloads')}</span>
        </NavLink>
        <NavLink to="/stats" className={navClass}>
          <BarChart3 size={18} />
          <span>{t('Statistik')}</span>
        </NavLink>
        <NavLink to="/car" className={navClass}>
          <Sparkles size={18} />
          <span>{t('Car Mode')}</span>
        </NavLink>
      </div>

      <div className="sidebar__section sidebar__playlists">
        <div className="sidebar__label-row">
          <span className="sidebar__label">{t('Playlist')}</span>
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={() => setCreateOpen(true)}
            aria-label={t('Buat playlist')}
            title={t('Buat playlist')}
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="sidebar__scroll">
          {ownPlaylists.length ? (
            ownPlaylists.map((playlist) => (
              <NavLink key={playlist.id} to={`/playlist/${playlist.id}`} className={navClass}>
                <ListMusic size={17} />
                <span className="nav-link__text">{playlist.name}</span>
                {playlist.isAuto && <span className="nav-link__badge">auto</span>}
              </NavLink>
            ))
          ) : (
            <p className="sidebar__empty">{t('Belum ada playlist.')}</p>
          )}
        </div>
      </div>

      <div className="sidebar__footer">
        <NavLink to="/settings" className={navClass}>
          <Settings size={18} />
          <span>{t('Pengaturan')}</span>
        </NavLink>
        {user?.role === 'admin' && (
          <span className="sidebar__admin">Admin · {user.username}</span>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t('Playlist baru')}>
        <form className="stack" onSubmit={createPlaylist}>
          <label>
            {t('Nama playlist')}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('Contoh: Perjalanan malam')}
              autoFocus
              maxLength={120}
            />
          </label>
          <label>
            {t('Visibilitas')}
            <select
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
            >
              <option value="private">{t('Private — hanya saya')}</option>
              <option value="public">{t('Public — semua user')}</option>
            </select>
          </label>
          <div className="row-actions">
            <button type="button" className="button button--ghost" onClick={() => setCreateOpen(false)}>
              {t('Batal')}
            </button>
            <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>
              {busy ? t('Membuat…') : t('Buat playlist')}
            </button>
          </div>
        </form>
      </Modal>
    </aside>
  );
}
