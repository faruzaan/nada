import { useEffect, useState } from 'react';
import { Check, Plus, Share } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../i18n';
import { BrandMark } from './BrandMark';
import { Modal } from './Modal';

const DISMISS_KEY = 'nada.iosInstallDismissedAt';
const DISMISS_FOR_MS = 14 * 24 * 60 * 60 * 1000;

function isIos(): boolean {
  const ua = navigator.userAgent;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isSafari(): boolean {
  const ua = navigator.userAgent;
  return (
    /Safari/.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android|FBAN|FBAV|Instagram|Line/.test(ua)
  );
}

function isStandalone(): boolean {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return (
    navigatorWithStandalone.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function IosInstallPrompt() {
  const { t } = useI18n();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isIos() || !isSafari() || isStandalone()) return;
    if (location.pathname === '/car' || location.pathname === '/tv') return;

    let dismissedAt = 0;
    try {
      dismissedAt = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    } catch {
      // ignore storage errors
    }
    if (dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_FOR_MS) return;

    const timer = window.setTimeout(() => setOpen(true), 1400);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }

  return (
    <Modal open={open} onClose={close} title={t('Install Nada')}>
      <div className="ios-install">
        <div className="ios-install__hero">
          <BrandMark large />
          <div>
            <strong>Nada</strong>
            <span>{t('Web App untuk iPhone')}</span>
          </div>
        </div>

        <p className="ios-install__lede">
          {t('Tambahkan Nada ke Home Screen supaya terbuka seperti aplikasi, tanpa address bar Safari.')}
        </p>

        <ol className="ios-install__steps">
          <li>
            <span className="ios-install__number">01</span>
            <div>
              <strong>{t('Tap tombol Share di Safari')}</strong>
              <small>{t('Ikon kotak dengan panah ke atas.')}</small>
            </div>
            <Share size={19} />
          </li>
          <li>
            <span className="ios-install__number">02</span>
            <div>
              <strong>{t('Pilih Add to Home Screen')}</strong>
              <small>{t('Jangan pilih Add Bookmark.')}</small>
            </div>
            <Plus size={19} />
          </li>
          <li>
            <span className="ios-install__number">03</span>
            <div>
              <strong>{t('Tap Add')}</strong>
              <small>{t('Ikon Nada akan muncul di Home Screen.')}</small>
            </div>
            <Check size={19} />
          </li>
        </ol>

        <p className="ios-install__note">
          {t('Kalau opsi Add to Home Screen tidak muncul, buka halaman ini di Safari normal—bukan dari browser dalam aplikasi lain.')}
        </p>

        <button type="button" className="button button--primary button--wide" onClick={close}>
          {t('Mengerti')}
        </button>
      </div>
    </Modal>
  );
}
