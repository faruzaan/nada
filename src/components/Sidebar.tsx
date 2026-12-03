import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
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
import type { PlaylistSummary } from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { Modal } from './Modal';
import { toast } from '../ui/toast';

function navClass({ isActive }: { isActive: boolean }): string {
  return `nav-link ${isActive ? 'is-active' : ''}`;
}

export function Sidebar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<{ items: PlaylistSummary[] }>('/api/playlists'),
  });

  async function createPlaylist(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const playlist = await api.post<PlaylistSummary>('/api/playlists', {
        name: name.trim(),
      });
      setName('');
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast('Playlist dibuat', 'success');
      navigate(`/playlist/${playlist.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Gagal membuat playlist', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="sidebar">
      <NavLink to="/" className="brand">
        <span className="brand-mark">N</span>
        <span className="brand-name">Nada</span>
      </NavLink>

      <nav className="sidebar__nav">
        <NavLink to="/" end className={navClass}>
          <Home size={20} />
          <span>Beranda</span>
        </NavLink>
        <NavLink to="/search" className={navClass}>
          <Search size={20} />
          <span>Cari</span>
        </NavLink>
        <NavLink to="/library" className={navClass}>
          <Library size={20} />
          <span>Koleksi</span>
        </NavLink>
      </nav>

      <div className="sidebar__section">
        <div className="sidebar__label">Musik kamu</div>
        <NavLink to="/liked" className={navClass}>
          <Heart size={18} />
          <span>Liked Songs</span>
        </NavLink>
        <NavLink to="/downloads" className={navClass}>
          <Download size={18} />
          <span>Downloads</span>
        </NavLink>
        <NavLink to="/car" className={navClass}>
          <Sparkles size={18} />
          <span>Car Mode</span>
        </NavLink>
      </div>

      <div className="sidebar__section sidebar__playlists">
        <div className="sidebar__label-row">
          <span className="sidebar__label">Playlist</span>
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={() => setCreateOpen(true)}
            aria-label="Buat playlist"
            title="Buat playlist"
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="sidebar__scroll">
          {playlists.data?.items.length ? (
            playlists.data.items.map((playlist) => (
              <NavLink key={playlist.id} to={`/playlist/${playlist.id}`} className={navClass}>
                <ListMusic size={17} />
                <span className="nav-link__text">{playlist.name}</span>
                {playlist.isAuto && <span className="nav-link__badge">auto</span>}
              </NavLink>
            ))
          ) : (
            <p className="sidebar__empty">Belum ada playlist.</p>
          )}
        </div>
      </div>

      <div className="sidebar__footer">
        <NavLink to="/settings" className={navClass}>
          <Settings size={18} />
          <span>Pengaturan</span>
        </NavLink>
        {user?.role === 'admin' && (
          <span className="sidebar__admin">Admin · {user.username}</span>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Playlist baru">
        <form className="stack" onSubmit={createPlaylist}>
          <label>
            Nama playlist
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Contoh: Perjalanan malam"
              autoFocus
              maxLength={120}
            />
          </label>
          <div className="row-actions">
            <button type="button" className="button button--ghost" onClick={() => setCreateOpen(false)}>
              Batal
            </button>
            <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>
              {busy ? 'Membuat…' : 'Buat playlist'}
            </button>
          </div>
        </form>
      </Modal>
    </aside>
  );
}
