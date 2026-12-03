import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Headphones, ListMusic, WifiOff } from 'lucide-react';
import { useAuth } from '../auth';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen auth-screen--login">
      <div className="login-hero">
        <div className="login-hero__badge">
          <Headphones size={18} />
          <span>Music player pribadi</span>
        </div>
        <h1>
          Semua musikmu,
          <br />
          di satu tempat.
        </h1>
        <p>
          Nada memutar library pribadimu di desktop, HP, dan head unit mobil. Playlist,
          lirik, dan unduhan offline tetap dalam kendalimu.
        </p>
        <div className="login-hero__features">
          <span>
            <ListMusic size={16} /> Playlist & antrean
          </span>
          <span>
            <WifiOff size={16} /> Offline
          </span>
        </div>
      </div>

      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <span className="brand-mark brand-mark--large">N</span>
          <span>Nada</span>
        </div>
        <h2>Masuk</h2>
        <p className="muted">Gunakan akun Nada kamu.</p>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <button type="submit" className="button button--primary button--wide" disabled={busy}>
          {busy ? 'Masuk…' : 'Masuk'}
        </button>
        <p className="auth-note">
          Akun dibuat oleh admin. Hubungi admin kalau lupa password.
        </p>
      </form>
    </div>
  );
}
