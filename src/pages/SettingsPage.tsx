import { t, useI18n, type Locale } from '../i18n';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Database,
  Files,
  HardDrive,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  RefreshCw,
  UploadCloud,
  ScanSearch,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AdminStats,
  DuplicateGroup,
  DuplicateTrack,
  UploadFileItem,
  User,
  Visibility,
} from '../../shared/types';
import { APP_VERSION } from '../../shared/version';
import { api } from '../api';
import { useAuth } from '../auth';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { formatBytes } from '../../shared/format';
import { useOnline } from '../lib/useOnline';
import { readTheme, saveTheme, type Theme } from '../theme';
import { toast } from '../ui/toast';

interface AdminUser {
  id: number;
  username: string;
  role: 'admin' | 'user';
  mustChangePassword: number;
  createdAt: string;
  lastLoginAt: string | null;
}


function StatCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="stat-card">
      <span className="stat-card__icon">{icon}</span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { user, logout, changePassword, setUser } = useAuth();
  const { locale, setLocale } = useI18n();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [subsonicBusy, setSubsonicBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadCurrent, setUploadCurrent] = useState<{
    index: number;
    total: number;
    name: string;
    processing: boolean;
  } | null>(null);
  const [duplicateBusyId, setDuplicateBusyId] = useState<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [tempPassword, setTempPassword] = useState<{ username: string; password: string } | null>(null);
  const [userBusy, setUserBusy] = useState(false);

  const isAdmin = user?.role === 'admin';
  const stats = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => api.get<AdminStats>('/api/admin/stats'),
    enabled: Boolean(isAdmin && online),
    refetchInterval: (query) =>
      query.state.data?.scan.running || query.state.data?.enrichment.running ? 1500 : false,
  });
  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.get<{ items: AdminUser[] }>('/api/admin/users'),
    enabled: Boolean(isAdmin && online),
  });
  const subsonic = useQuery({
    queryKey: ['subsonic-key'],
    queryFn: () => api.get<{ apiKey: string | null }>('/api/auth/subsonic-key'),
    enabled: online,
  });
  const uploads = useQuery({
    queryKey: ['admin-uploads'],
    queryFn: () => api.get<{ items: UploadFileItem[] }>('/api/admin/uploads'),
    enabled: Boolean(isAdmin && online),
    refetchInterval: isAdmin ? 3000 : false,
  });
  const duplicates = useQuery({
    queryKey: ['admin-duplicates'],
    queryFn: () =>
      api.get<{
        groups: DuplicateGroup[];
        totalGroups: number;
        totalTracks: number;
        totalWastedBytes: number;
      }>('/api/admin/duplicates'),
    enabled: Boolean(isAdmin && online),
  });

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.length < 8) {
      toast(t('Password baru minimal 8 karakter'), 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast(t('Konfirmasi password tidak sama'), 'error');
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast(t('Password diperbarui'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mengganti password'), 'error');
    } finally {
      setPasswordBusy(false);
    }
  }

  async function updateLikedVisibility(value: Visibility) {
    setPrivacyBusy(true);
    try {
      const response = await api.patch<{ user: User }>('/api/auth/privacy', {
        likedVisibility: value,
      });
      setUser(response.user);
      await queryClient.invalidateQueries({ queryKey: ['public-liked'] });
      toast(
        value === 'public'
          ? t('Liked Songs sekarang publik')
          : t('Liked Songs sekarang privat'),
        'success',
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mengubah visibilitas'), 'error');
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function rotateSubsonicKey() {
    setSubsonicBusy(true);
    try {
      await api.post<{ apiKey: string }>('/api/auth/subsonic-key');
      await queryClient.invalidateQueries({ queryKey: ['subsonic-key'] });
      toast(t('API key dibuat'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat API key'), 'error');
    } finally {
      setSubsonicBusy(false);
    }
  }

  async function revokeSubsonicKey() {
    setSubsonicBusy(true);
    try {
      await api.delete('/api/auth/subsonic-key');
      await queryClient.invalidateQueries({ queryKey: ['subsonic-key'] });
      toast(t('API key dicabut'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mencabut API key'), 'error');
    } finally {
      setSubsonicBusy(false);
    }
  }

  function copySubsonicKey(apiKey: string) {
    void navigator.clipboard?.writeText(apiKey);
    toast(t('API key disalin'), 'success');
  }

  function sendUpload(
    file: File,
    onProgress: (loaded: number) => void,
    onSent: () => void,
  ): Promise<{ uploaded?: unknown[]; autoDeleted?: unknown[]; message?: string }> {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      form.append('files', file);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/uploads');
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable) return;
        onProgress(event.loaded);
      });
      xhr.upload.addEventListener('load', onSent);
      xhr.addEventListener('load', () => {
        let payload: { uploaded?: unknown[]; autoDeleted?: unknown[]; message?: string } | null =
          null;
        try {
          payload = JSON.parse(xhr.responseText) as {
            uploaded?: unknown[];
            autoDeleted?: unknown[];
            message?: string;
          };
        } catch {
          // response is not JSON
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload ?? {});
          return;
        }
        reject(new Error(payload?.message ?? t('Gagal mengunggah file')));
      });
      xhr.addEventListener('error', () => reject(new Error(t('Gagal mengunggah file'))));
      xhr.addEventListener('abort', () => reject(new Error(t('Upload dibatalkan'))));
      xhr.send(form);
    });
  }

  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    const totalBytes = list.reduce((sum, file) => sum + file.size, 0);
    let sentBytes = 0;
    let uploadedCount = 0;
    let autoDeletedCount = 0;
    const failures: string[] = [];
    setUploadBusy(true);
    setUploadProgress(0);
    try {
      for (let index = 0; index < list.length; index += 1) {
        const file = list[index]!;
        setUploadCurrent({
          index: index + 1,
          total: list.length,
          name: file.name,
          processing: false,
        });
        setUploadProgress(totalBytes > 0 ? Math.round((sentBytes / totalBytes) * 100) : 0);
        try {
          const payload = await sendUpload(
            file,
            (loaded) => {
              if (totalBytes <= 0) return;
              const overall = Math.min(
                100,
                Math.round(((sentBytes + Math.min(loaded, file.size)) / totalBytes) * 100),
              );
              setUploadProgress(overall);
            },
            () => {
              setUploadCurrent((current) =>
                current ? { ...current, processing: true } : current,
              );
            },
          );
          uploadedCount += payload.uploaded?.length ?? 0;
          autoDeletedCount += payload.autoDeleted?.length ?? 0;
          sentBytes += file.size;
        } catch (error) {
          failures.push(error instanceof Error ? error.message : t('Gagal mengunggah file'));
          sentBytes += file.size;
        }
        setUploadProgress(totalBytes > 0 ? Math.round((sentBytes / totalBytes) * 100) : 100);
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      if (uploadedCount > 0) {
        toast(t('{count} file diunggah', { count: uploadedCount }), 'success');
      }
      if (autoDeletedCount > 0) {
        toast(
          t('{count} file duplikat otomatis dihapus', { count: autoDeletedCount }),
          'info',
        );
      }
      if (failures.length > 0) {
        toast(
          t('{count} file gagal diunggah: {message}', {
            count: failures.length,
            message: failures[0],
          }),
          'error',
        );
      }
    } finally {
      setUploadBusy(false);
      setUploadProgress(null);
      setUploadCurrent(null);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  }

  async function deleteUpload(item: UploadFileItem) {
    if (!window.confirm(t('Hapus file upload {name}?', { name: item.title }))) return;
    try {
      await api.delete(`/api/admin/uploads/${item.id}`);
      await queryClient.invalidateQueries({ queryKey: ['admin-uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(t('File dihapus'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus file'), 'error');
    }
  }

  async function deleteDuplicate(track: DuplicateTrack) {
    if (
      !window.confirm(
        t('Hapus duplikat {name} dari album {album}? File akan dihapus permanen.', {
          name: track.title,
          album: track.albumTitle,
        }),
      )
    ) {
      return;
    }
    setDuplicateBusyId(track.id);
    try {
      await api.delete(`/api/admin/duplicates/tracks/${track.id}`);
      await queryClient.invalidateQueries({ queryKey: ['admin-duplicates'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(t('Duplikat dihapus'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus duplikat'), 'error');
    } finally {
      setDuplicateBusyId(null);
    }
  }

  async function triggerScan() {
    try {
      await api.post('/api/admin/scan');
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(t('Scan dimulai'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal memulai scan'), 'error');
    }
  }

  async function triggerEnrich() {
    try {
      await api.post('/api/admin/enrich');
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(t('Enrichment dimulai'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal memulai enrichment'), 'error');
    }
  }

  async function createUser(event: React.FormEvent) {
    event.preventDefault();
    if (!newUsername.trim() || newUserPassword.length < 8) {
      toast(t('Username wajib, password minimal 8 karakter'), 'error');
      return;
    }
    setUserBusy(true);
    try {
      await api.post('/api/admin/users', {
        username: newUsername.trim(),
        password: newUserPassword,
        role: newUserRole,
      });
      setNewUsername('');
      setNewUserPassword('');
      setNewUserRole('user');
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(t('User dibuat'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal membuat user'), 'error');
    } finally {
      setUserBusy(false);
    }
  }

  async function resetPassword(target: AdminUser) {
    if (!window.confirm(t('Reset password untuk {username}?', { username: target.username }))) return;
    try {
      const result = await api.post<{ password: string }>(
        `/api/admin/users/${target.id}/reset-password`,
      );
      setTempPassword({ username: target.username, password: result.password });
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal reset password'), 'error');
    }
  }

  async function deleteUser(target: AdminUser) {
    if (!window.confirm(t('Hapus user {username}?', { username: target.username }))) return;
    try {
      await api.delete(`/api/admin/users/${target.id}`);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast(t('User dihapus'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus user'), 'error');
    }
  }

  return (
    <div className="page page--settings">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('Pengaturan')}</p>
          <h1>{t('Akun & server')}</h1>
          <p className="muted">{t('Kelola profil, keamanan, dan library Nada.')}</p>
        </div>
        <button type="button" className="button button--ghost" onClick={() => void logout()}>
          <LogOut size={16} /> {t('Keluar')}
        </button>
      </header>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <Shield size={20} />
          </div>
          <div>
            <h2>{t('Profil')}</h2>
            <p className="muted">{t('Informasi akun yang sedang aktif.')}</p>
          </div>
        </div>
        <div className="profile-card">
          <div className="avatar avatar--large">{user?.username.slice(0, 1).toUpperCase()}</div>
          <div>
            <strong>{user?.username}</strong>
            <div className="muted">{user?.role === 'admin' ? t('Administrator') : t('User')}</div>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <Languages size={20} />
          </div>
          <div>
            <h2>{t('Bahasa')}</h2>
            <p className="muted">{t('Pilih bahasa tampilan Nada.')}</p>
          </div>
        </div>
        <div className="settings-form">
          <label>
            {t('Bahasa tampilan')}
            <select value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <h2>{t('Tema')}</h2>
            <p className="muted">{t('Pilih tema tampilan Nada.')}</p>
          </div>
        </div>
        <div className="settings-form">
          <label>
            {t('Tema tampilan')}
            <select
              value={theme}
              onChange={(event) => {
                const next = event.target.value as Theme;
                setTheme(next);
                saveTheme(next);
              }}
            >
              <option value="dark">{t('Gelap')}</option>
              <option value="light">{t('Terang')}</option>
              <option value="system">{t('Ikuti sistem')}</option>
            </select>
          </label>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <Lock size={20} />
          </div>
          <div>
            <h2>{t('Privasi')}</h2>
            <p className="muted">{t('Atur siapa yang bisa melihat Liked Songs kamu.')}</p>
          </div>
        </div>
        <div className="settings-form">
          <label>
            {t('Liked Songs')}
            <select
              value={user?.likedVisibility ?? 'private'}
              onChange={(event) => void updateLikedVisibility(event.target.value as Visibility)}
              disabled={privacyBusy}
            >
              <option value="private">{t('Private — hanya saya')}</option>
              <option value="public">{t('Public — semua user')}</option>
            </select>
          </label>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <KeyRound size={20} />
          </div>
          <div>
            <h2>{t('Subsonic API')}</h2>
            <p className="muted">
              {t('Gunakan API key ini sebagai password di client OpenSubsonic.')}
            </p>
          </div>
        </div>
        <div className="settings-form">
          {subsonic.data?.apiKey ? (
            <>
              <label>
                {t('API key')}
                <code className="api-key">{subsonic.data.apiKey}</code>
              </label>
              <div className="row-actions">
                <button
                  type="button"
                  className="button button--soft"
                  onClick={() => copySubsonicKey(subsonic.data!.apiKey!)}
                >
                  {t('Salin API key')}
                </button>
                <button
                  type="button"
                  className="button button--soft"
                  onClick={() => void rotateSubsonicKey()}
                  disabled={subsonicBusy}
                >
                  {t('Ganti API key')}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => void revokeSubsonicKey()}
                  disabled={subsonicBusy}
                >
                  {t('Cabut')}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">
                {t('Belum ada API key. Buat satu untuk menghubungkan client OpenSubsonic.')}
              </p>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void rotateSubsonicKey()}
                disabled={subsonicBusy}
              >
                {t('Buat API key')}
              </button>
            </>
          )}
          <p className="muted settings-hint">
            {t('URL server: {url}/rest', { url: window.location.origin })}
          </p>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <KeyRound size={20} />
          </div>
          <div>
            <h2>{t('Ganti password')}</h2>
            <p className="muted">{t('Minimal 8 karakter. Sesi lain akan keluar.')}</p>
          </div>
        </div>
        <form className="settings-form" onSubmit={submitPassword}>
          <label>
            {t('Password saat ini')}
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label>
            {t('Password baru')}
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            {t('Ulangi password baru')}
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <button type="submit" className="button button--primary" disabled={passwordBusy}>
            {passwordBusy ? t('Menyimpan…') : t('Simpan password')}
          </button>
        </form>
      </section>

      {isAdmin && (
        <>
          <section className="settings-section">
            <div className="settings-section__head">
              <div className="settings-icon">
                <Activity size={20} />
              </div>
              <div>
                <h2>{t('Status library')}</h2>
                <p className="muted">{t('Scan dan enrichment metadata.')}</p>
              </div>
            </div>
            {!online ? (
              <p className="muted">{t('Butuh koneksi internet.')}</p>
            ) : stats.isLoading ? (
              <p className="muted">{t('Memuat statistik…')}</p>
            ) : stats.data ? (
              <>
                <div className="stat-grid">
                  <StatCard label={t('Lagu')} value={String(stats.data.tracks)} icon={<Database size={18} />} />
                  <StatCard label={t('Album')} value={String(stats.data.albums)} icon={<Database size={18} />} />
                  <StatCard label={t('Artist')} value={String(stats.data.artists)} icon={<Users size={18} />} />
                  <StatCard label={t('Playlist')} value={String(stats.data.playlists)} icon={<Database size={18} />} />
                  <StatCard label={t('Database')} value={formatBytes(stats.data.dbBytes)} icon={<HardDrive size={18} />} />
                  <StatCard label={t('Cover')} value={formatBytes(stats.data.coversBytes)} icon={<HardDrive size={18} />} />
                </div>

                <div className="admin-actions">
                  <button type="button" className="button button--soft" onClick={() => void triggerScan()}>
                    <RefreshCw size={16} className={stats.data.scan.running ? 'spin' : ''} />
                    {stats.data.scan.running ? t('Scan berjalan…') : t('Scan library')}
                  </button>
                  <button type="button" className="button button--soft" onClick={() => void triggerEnrich()}>
                    <ScanSearch size={16} className={stats.data.enrichment.running ? 'spin' : ''} />
                    {stats.data.enrichment.running ? t('Enrichment berjalan…') : t('Enrich metadata')}
                  </button>
                </div>

                <div className="status-lines">
                  <span>
                    Scan: {stats.data.scan.phase}
                    {stats.data.scan.filesTotal
                      ? ` · ${stats.data.scan.filesSeen}/${stats.data.scan.filesTotal} file`
                      : ''}
                    {stats.data.scan.error ? ` · ${stats.data.scan.error}` : ''}
                  </span>
                  <span>
                    Enrichment: {stats.data.enrichment.running ? t('berjalan') : t('idle')} ·{' '}
                    {t('{updated} diperbarui / {failed} gagal', {
                      updated: stats.data.enrichment.updated,
                      failed: stats.data.enrichment.failed,
                    })}
                  </span>
                </div>
              </>
            ) : (
              <p className="muted">{t('Gagal memuat statistik.')}</p>
            )}
          </section>

          <section className="settings-section">
            <div className="settings-section__head">
              <div className="settings-icon">
                <UploadCloud size={20} />
              </div>
              <div>
                <h2>{t('Manage music')}</h2>
                <p className="muted">
                  {t('Hanya admin yang bisa mengunggah dan menghapus file.')}
                </p>
              </div>
            </div>
            <div className="settings-form">
              <label>
                {t('Unggah file audio')}
                <input
                  ref={uploadInputRef}
                  type="file"
                  multiple
                  accept=".mp3,.flac,.m4a,.aac,.ogg,.opus,.wav,.aiff,.aif,.wma,.alac,audio/*"
                  onChange={(event) => void uploadFiles(event.target.files)}
                  disabled={uploadBusy}
                />
              </label>
              {uploadBusy && (
                <div className="upload-progress">
                  <div
                    className="upload-progress__track"
                    role="progressbar"
                    aria-label={t('Progres upload')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={uploadProgress ?? 0}
                  >
                    <div
                      className="upload-progress__fill"
                      style={{ width: `${uploadProgress ?? 0}%` }}
                    />
                  </div>
                  <span className="upload-progress__label" title={uploadCurrent?.name}>
                    {uploadCurrent
                      ? uploadCurrent.processing
                        ? t('Memproses {current}/{total}…', {
                            current: uploadCurrent.index,
                            total: uploadCurrent.total,
                          })
                        : t('Mengunggah {current}/{total} · {percent}%', {
                            current: uploadCurrent.index,
                            total: uploadCurrent.total,
                            percent: uploadProgress ?? 0,
                          })
                      : t('Mengunggah…')}
                  </span>
                </div>
              )}
              <div className="upload-summary">
                <span>{t('{count} file upload', { count: uploads.data?.items.length ?? 0 })}</span>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => void uploads.refetch()}
                >
                  {t('Refresh')}
                </button>
              </div>
              {uploads.data?.items.length ? (
                <div className="upload-list">
                  {uploads.data.items.map((item) => (
                    <div className="upload-row" key={item.id}>
                      <div className="upload-row__meta">
                        <strong>{item.title || item.originalName}</strong>
                        <small>
                          {item.artistName ?? t('Belum discan')}
                          {item.albumTitle ? ` · ${item.albumTitle}` : ''} ·{' '}
                          {new Date(item.createdAt).toLocaleDateString()}
                        </small>
                      </div>
                      <span className="upload-row__size">{formatBytes(item.fileSize)}</span>
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => void deleteUpload(item)}
                      >
                        <Trash2 size={15} /> {t('Hapus')}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">{t('Belum ada file upload.')}</p>
              )}
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-section__head">
              <div className="settings-icon">
                <Files size={20} />
              </div>
              <div>
                <h2>{t('Duplicate tracks')}</h2>
                <p className="muted">
                  {t('Temukan lagu yang sama di beberapa album atau folder.')}
                </p>
              </div>
            </div>
            {duplicates.data ? (
              <>
                <div className="duplicate-summary">
                  <span>
                    {t('{groups} grup · {tracks} track · {size} bisa dihemat', {
                      groups: duplicates.data.totalGroups,
                      tracks: duplicates.data.totalTracks,
                      size: formatBytes(duplicates.data.totalWastedBytes),
                    })}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => void duplicates.refetch()}
                  >
                    {t('Refresh')}
                  </button>
                </div>
                {duplicates.data.groups.length ? (
                  <div className="duplicate-list">
                    {duplicates.data.groups.map((group) => (
                      <div
                        key={`${group.artist}-${group.title}`}
                        className="duplicate-group"
                      >
                        <div className="duplicate-group__head">
                          <strong>{group.title}</strong>
                          <span>
                            {group.artist} · {group.count} file ·{' '}
                            {formatBytes(group.wastedBytes)}
                          </span>
                        </div>
                        {group.tracks.map((track) => (
                          <div
                            key={track.id}
                            className={`duplicate-track ${
                              track.id === group.recommendedId ? 'is-recommended' : ''
                            }`}
                          >
                            <div className="duplicate-track__meta">
                              <strong>
                                {track.albumTitle}
                                {track.year ? ` (${track.year})` : ''}
                              </strong>
                              <small>
                                {track.filePath} ·{' '}
                                {track.bitrate
                                  ? `${Math.round(track.bitrate / 1000)} kbps · `
                                  : ''}
                                {formatBytes(track.fileSize)}
                              </small>
                            </div>
                            {track.id === group.recommendedId ? (
                              <span className="duplicate-badge">{t('Keep')}</span>
                            ) : (
                              <button
                                type="button"
                                className="button button--ghost button--small duplicate-track__delete"
                                disabled={duplicateBusyId === track.id}
                                onClick={() => void deleteDuplicate(track)}
                              >
                                <Trash2 size={15} />{' '}
                                {duplicateBusyId === track.id ? t('Menghapus…') : t('Hapus')}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">{t('Tidak ada duplikat ditemukan.')}</p>
                )}
              </>
            ) : duplicates.isLoading ? (
              <p className="muted">{t('Memuat…')}</p>
            ) : null}
          </section>

          <section className="settings-section">
            <div className="settings-section__head">
              <div className="settings-icon">
                <Users size={20} />
              </div>
              <div>
                <h2>{t('User')}</h2>
                <p className="muted">{t('Kelola akses ke Nada.')}</p>
              </div>
            </div>

            <form className="user-create-form" onSubmit={createUser}>
              <input
                value={newUsername}
                onChange={(event) => setNewUsername(event.target.value)}
                placeholder={t('Username baru')}
                autoComplete="off"
              />
              <input
                type="password"
                value={newUserPassword}
                onChange={(event) => setNewUserPassword(event.target.value)}
                placeholder={t('Password sementara')}
                autoComplete="new-password"
              />
              <select
                value={newUserRole}
                onChange={(event) => setNewUserRole(event.target.value as 'user' | 'admin')}
              >
                <option value="user">{t('User')}</option>
                <option value="admin">Admin</option>
              </select>
              <button type="submit" className="button button--primary" disabled={userBusy}>
                <UserPlus size={16} /> {t('Tambah')}
              </button>
            </form>

            <div className="user-table">
              {(users.data?.items ?? []).map((item) => (
                <div key={item.id} className="user-row">
                  <div className="user-row__identity">
                    <div className="avatar">{item.username.slice(0, 1).toUpperCase()}</div>
                    <div>
                      <strong>{item.username}</strong>
                      <span className="muted">
                        {item.role === 'admin' ? 'Admin' : t('User')}
                        {item.mustChangePassword ? ` · ${t('wajib ganti password')}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="user-row__actions">
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => void resetPassword(item)}
                    >
                      <KeyRound size={15} /> Reset
                    </button>
                    {item.id !== user?.id && (
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => void deleteUser(item)}
                        aria-label={t('Hapus {username}', { username: item.username })}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <section className="settings-section">
        <div className="settings-section__head">
          <div className="settings-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <h2>{t('Tentang Nada')}</h2>
            <p className="muted">{t('Music player self-hosted untuk library pribadi.')}</p>
          </div>
        </div>
        <p className="muted">
          {t('Nada membaca folder musik secara langsung, menyimpan metadata di SQLite, dan tidak mengubah file musikmu. Versi {version}.', { version: APP_VERSION })}
        </p>
      </section>

      <Modal open={Boolean(tempPassword)} onClose={() => setTempPassword(null)} title={t('Password sementara')}>
        {tempPassword && (
          <div className="stack">
            <p className="muted">
              {t('Berikan password ini ke {username}. User wajib menggantinya saat login.', {
                username: tempPassword.username,
              })}
            </p>
            <code className="temp-password">{tempPassword.password}</code>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                void navigator.clipboard?.writeText(tempPassword.password);
                toast(t('Password disalin'), 'success');
              }}
            >
              {t('Salin password')}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
