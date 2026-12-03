import { Check, Download, Loader2, WifiOff } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useOnline } from '../lib/useOnline';
import { collectionKey, getOfflineCollection } from '../offline/db';
import { useDownloads } from '../offline/downloads';
import { toast } from '../ui/toast';

interface DownloadButtonProps {
  type: 'album' | 'playlist';
  id: number;
  label?: boolean;
  className?: string;
}

export function DownloadButton({ type, id, label = true, className = '' }: DownloadButtonProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const online = useOnline();
  const jobKey = user ? collectionKey(user.id, type, id) : '';
  const job = useDownloads((state) => (jobKey ? state.jobs[jobKey] : undefined));
  const start = useDownloads((state) => state.start);
  const cancel = useDownloads((state) => state.cancel);
  const collection = useLiveQuery(
    () => (user ? getOfflineCollection(user.id, type, id) : Promise.resolve(undefined)),
    [user?.id, type, id],
  );

  const downloaded = Boolean(collection);
  const active = job?.status === 'downloading' || job?.status === 'queued';
  const progress = job && job.total > 0 ? Math.round((job.completed / job.total) * 100) : 0;

  function handleClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (!user) return;
    if (active && job) {
      cancel(job.key);
      toast(t('Unduhan dibatalkan'), 'info');
      return;
    }
    if (downloaded) {
      toast(t('Sudah terunduh. Kelola di halaman Downloads.'), 'info');
      return;
    }
    if (!online) {
      toast(t('Butuh koneksi untuk mengunduh'), 'error');
      return;
    }
    void start(user.id, type, id);
  }

  let content: React.ReactNode;
  if (active && job) {
    content = (
      <>
        <Loader2 size={17} className="spin" />
        {label && <span>{job.total ? `${job.completed}/${job.total}` : t('Menyiapkan…')}</span>}
        {label && job.total > 0 && <span className="download-percent">{progress}%</span>}
      </>
    );
  } else if (downloaded) {
    content = (
      <>
        <Check size={17} />
        {label && <span>{t('Terunduh')}</span>}
      </>
    );
  } else if (!online) {
    content = (
      <>
        <WifiOff size={17} />
        {label && <span>{t('Offline')}</span>}
      </>
    );
  } else {
    content = (
      <>
        <Download size={17} />
        {label && <span>{job?.status === 'error' ? t('Coba lagi') : t('Unduh')}</span>}
      </>
    );
  }

  return (
    <button
      type="button"
      className={`button button--soft download-button ${active ? 'is-active' : ''} ${
        downloaded ? 'is-done' : ''
      } ${className}`}
      onClick={handleClick}
      disabled={!online && !downloaded && !active}
      title={
        active
          ? t('Batalkan unduhan')
          : downloaded
            ? t('Tersedia offline')
            : t('Unduh untuk diputar offline')
      }
    >
      {content}
    </button>
  );
}
