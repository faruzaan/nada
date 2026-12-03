import { t } from '../i18n';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Headphones, ListMusic, Radio, WifiOff } from 'lucide-react';
import { APP_VERSION } from '../../shared/version';
import { useAuth } from '../auth';
import { BrandMark } from '../components/BrandMark';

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
      setError(err instanceof Error ? err.message : t('Gagal masuk'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen auth-screen--login">
      <div className="login-hero">
        <div className="login-hero__badge">
          <Headphones size={18} />
          <span>{t('Music player pribadi')}</span>
        </div>
        <h1>
          {t('Semua musikmu,')}
          <br />
          {t('di satu tempat.')}
        </h1>
        <p>
          {t('Nada memutar library pribadimu di desktop, HP, dan head unit mobil. Playlist, lirik, dan unduhan offline tetap dalam kendalimu.')}
        </p>
        <div className="login-hero__features">
          <span>
            <Radio size={15} />
            <small>01</small> {t('Radio pintar')}
          </span>
          <span>
            <WifiOff size={15} />
            <small>02</small> {t('Offline & PWA')}
          </span>
          <span>
            <ListMusic size={15} />
            <small>03</small> {t('Playlist & antrean')}
          </span>
        </div>
        <div className="login-hero__footer">
          <span>Nada {APP_VERSION}</span>
          <a href="https://github.com/faruzaan/nada" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href="https://media.faruzaan.web.id" target="_blank" rel="noreferrer">
            Live
          </a>
        </div>
      </div>

      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <BrandMark large />
          <span>{t('Nada')}</span>
        </div>
        <h2>{t('Masuk')}</h2>
        <p className="muted">{t('Gunakan akun Nada kamu.')}</p>
        <label>
          {t('Username')}
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </label>
        <label>
          {t('Password')}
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
          {busy ? t('Masuk…') : t('Masuk')}
        </button>
        <p className="auth-note">
          {t('Akun dibuat oleh admin. Hubungi admin kalau lupa password.')}
        </p>
      </form>
    </div>
  );
}
