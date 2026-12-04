import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { toast } from '../ui/toast';

interface ShareButtonProps {
  path: string;
  label?: string;
  className?: string;
}

export function ShareButton({ path, label, className = 'button button--soft' }: ShareButtonProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  async function share() {
    const url = new URL(path, window.location.origin).href;
    setBusy(true);
    try {
      if (navigator.share) {
        await navigator.share({ url });
      } else {
        await navigator.clipboard.writeText(url);
        toast(t('Link disalin'), 'success');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        toast(t('Link disalin'), 'success');
      } catch {
        toast(t('Gagal membagikan link'), 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={className}
      onClick={() => void share()}
      disabled={busy}
      title={label ?? t('Bagikan')}
    >
      <Share2 size={16} /> {label ?? t('Bagikan')}
    </button>
  );
}
