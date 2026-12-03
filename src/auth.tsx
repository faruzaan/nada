import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Navigate } from 'react-router-dom';
import type { AuthResponse, User } from '../shared/types';
import { api } from './api';
import { usePlayer } from './player/store';

const CACHE_KEY = 'nada.user';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null): void {
  try {
    if (user) localStorage.setItem(CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(() => readCachedUser());
  const [loading, setLoading] = useState(true);

  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    writeCachedUser(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const response = await api.get<AuthResponse>('/api/auth/me');
      setUser(response.user);
    } catch (error) {
      if (error instanceof Error && 'status' in error && (error as { status: number }).status === 401) {
        setUser(null);
      } else if (!navigator.onLine) {
        setUser(readCachedUser());
      }
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    if (!navigator.onLine) {
      setUser(readCachedUser());
      setLoading(false);
      return;
    }
    void refresh();
  }, [refresh, setUser]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    const onOnline = () => void refresh();
    window.addEventListener('nada:unauthorized', onUnauthorized);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('nada:unauthorized', onUnauthorized);
      window.removeEventListener('online', onOnline);
    };
  }, [refresh, setUser]);

  const login = useCallback(
    async (username: string, password: string) => {
      const response = await api.post<AuthResponse>('/api/auth/login', { username, password });
      setUser(response.user);
      return response.user;
    },
    [setUser],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // clear locally even if the network is down
    }
    usePlayer.getState().clearQueue();
    usePlayer.getState().closeNowPlaying();
    if ('caches' in window) {
      void caches.delete('nada-covers');
    }
    setUser(null);
  }, [setUser]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await api.post('/api/auth/change-password', { currentPassword, newPassword });
      await refresh();
    },
    [refresh],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, logout, refresh, changePassword, setUser }),
    [user, loading, login, logout, refresh, changePassword, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return context;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="splash-screen">
        <div className="brand-mark brand-mark--large">N</div>
        <div className="splash-pulse" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <ForcePasswordChange />;
  return <>{children}</>;
}

export function ForcePasswordChange() {
  const { changePassword, user, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (next.length < 8) {
      setError('Password baru minimal 8 karakter');
      return;
    }
    if (next !== confirm) {
      setError('Konfirmasi password tidak sama');
      return;
    }
    setBusy(true);
    try {
      await changePassword(current, next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti password');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <span className="brand-mark">N</span>
          <span>Nada</span>
        </div>
        <h1>Ganti password</h1>
        <p className="muted">
          Halo {user?.username}, password sementara wajib diganti sebelum melanjutkan.
        </p>
        <label>
          Password saat ini
          <input
            type="password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          Password baru
          <input
            type="password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        <label>
          Ulangi password baru
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <button className="button button--primary" disabled={busy} type="submit">
          {busy ? 'Menyimpan…' : 'Simpan password'}
        </button>
        <button className="button button--ghost" type="button" onClick={() => void logout()}>
          Keluar
        </button>
      </form>
    </div>
  );
}
