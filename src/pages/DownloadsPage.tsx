import { t } from '../i18n';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, HardDrive, Loader2, Trash2, WifiOff, X } from 'lucide-react';
import { useAuth } from '../auth';
import { EmptyState } from '../components/EmptyState';
import { formatBytes } from '../../shared/format';
import { useOnline } from '../lib/useOnline';
import { clearOfflineData, getOfflineCollections, type OfflineCollection } from '../offline/db';
import { removeDownload, useDownloads } from '../offline/downloads';
import { toast } from '../ui/toast';

function OfflineCover({ collection }: { collection: OfflineCollection }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!collection.coverBlob) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(collection.coverBlob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [collection.coverBlob]);

  if (url) return <img className="offline-cover" src={url} alt="" />;
  return (
    <div
      className="offline-cover offline-cover--fallback"
      style={{
        background: collection.color
          ? `linear-gradient(145deg, ${collection.color}, #15151f)`
          : undefined,
      }}
    >
      {collection.name.slice(0, 2).toUpperCase()}
    </div>
  );
}

export function DownloadsPage() {
  const { user } = useAuth();
  const online = useOnline();
  const collections = useLiveQuery(
    () => (user ? getOfflineCollections(user.id) : Promise.resolve([])),
    [user?.id],
  );
  const jobs = useDownloads((state) => state.jobs);
  const cancel = useDownloads((state) => state.cancel);
  const dismiss = useDownloads((state) => state.dismiss);
  const start = useDownloads((state) => state.start);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    if (!navigator.storage?.estimate) return;
    void navigator.storage.estimate().then((result) => {
      setEstimate({ usage: result.usage ?? 0, quota: result.quota ?? 0 });
    });
    if (navigator.storage.persisted) {
      void navigator.storage.persisted().then(setPersisted);
    }
  }, [collections?.length]);

  const activeJobs = Object.values(jobs).filter(
    (job) => job.status === 'queued' || job.status === 'downloading' || job.status === 'error' || job.status === 'cancelled',
  );
  const totalDownloaded = (collections ?? []).reduce((total, collection) => total + collection.size, 0);
  const percent =
    estimate && estimate.quota > 0 ? Math.min(100, (estimate.usage / estimate.quota) * 100) : 0;

  async function requestPersist() {
    try {
      const result = await navigator.storage.persist();
      setPersisted(result);
      toast(result ? t('Penyimpanan dilindungi dari pembersihan otomatis') : t('Browser menolak permintaan'), result ? 'success' : 'info');
    } catch {
      toast(t('Tidak didukung browser ini'), 'error');
    }
  }

  async function deleteCollection(collection: OfflineCollection) {
    if (!user) return;
    if (!window.confirm(t('Hapus unduhan “{name}”?', { name: collection.name }))) return;
    await removeDownload(user.id, collection.type, collection.id);
    toast(t('Unduhan dihapus'), 'success');
  }

  async function clearAll() {
    if (!user) return;
    if (!window.confirm(t('Hapus semua unduhan offline? Tindakan ini tidak bisa dibatalkan.'))) return;
    await clearOfflineData(user.id);
    Object.keys(jobs).forEach((key) => dismiss(key));
    toast(t('Semua unduhan dihapus'), 'success');
  }

  return (
    <div className="page page--downloads">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('Offline')}</p>
          <h1>{t('Downloads')}</h1>
          <p className="muted">
            {online
              ? t('Unduh album dan playlist untuk diputar tanpa internet.')
              : t('Kamu sedang offline. Koleksi di bawah bisa diputar.')}
          </p>
        </div>
        {(collections?.length ?? 0) > 0 && (
          <button type="button" className="button button--ghost" onClick={() => void clearAll()}>
            <Trash2 size={16} /> {t('Hapus semua')}
          </button>
        )}
      </header>

      <section className="storage-card">
        <div className="storage-card__icon">
          <HardDrive size={22} />
        </div>
        <div className="storage-card__body">
          <div className="storage-card__row">
            <strong>{formatBytes(totalDownloaded)}</strong>
            <span className="muted">
              {estimate
                ? t('dari {size} kuota browser', { size: formatBytes(estimate.quota) })
                : t('menghitung penyimpanan…')}
            </span>
          </div>
          <div className="storage-bar">
            <span style={{ width: `${percent}%` }} />
          </div>
          <div className="storage-card__meta">
            <span>
              {t('{count} koleksi · {size} dipakai', {
                count: collections?.length ?? 0,
                size: estimate ? formatBytes(estimate.usage) : '—',
              })}
            </span>
            {persisted === false && (
              <button type="button" className="text-link" onClick={() => void requestPersist()}>
                {t('Lindungi penyimpanan')}
              </button>
            )}
            {persisted && <span className="muted">{t('Penyimpanan dilindungi')}</span>}
          </div>
        </div>
      </section>

      {!online && (
        <div className="offline-banner">
          <WifiOff size={18} />
          <span>{t('Mode offline — hanya track yang sudah diunduh yang bisa diputar.')}</span>
        </div>
      )}

      {activeJobs.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Unduhan aktif')}</h2>
          </div>
          <div className="download-jobs">
            {activeJobs.map((job) => {
              const progress = job.total > 0 ? Math.round((job.completed / job.total) * 100) : 0;
              return (
                <div key={job.key} className="download-job">
                  <div className="download-job__main">
                    <div className="download-job__title">
                      {job.status === 'downloading' || job.status === 'queued' ? (
                        <Loader2 size={17} className="spin" />
                      ) : (
                        <Download size={17} />
                      )}
                      <strong>{job.name}</strong>
                      <span className="muted">
                        {job.status === 'downloading'
                          ? `${job.completed}/${job.total} · ${formatBytes(job.bytes)}`
                          : job.status === 'queued'
                            ? t('Menyiapkan…')
                            : job.error ?? t('Dibatalkan')}
                      </span>
                    </div>
                    <div className="download-job__bar">
                      <span style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                  <div className="download-job__actions">
                    {(job.status === 'error' || job.status === 'cancelled') && user && (
                      <button
                        type="button"
                        className="button button--soft button--small"
                        onClick={() => void start(user.id, job.type, job.id)}
                      >
                        {t('Coba lagi')}
                      </button>
                    )}
                    {(job.status === 'downloading' || job.status === 'queued') && (
                      <button type="button" className="icon-button" onClick={() => cancel(job.key)} aria-label={t('Batalkan')}>
                        <X size={17} />
                      </button>
                    )}
                    {job.status !== 'downloading' && job.status !== 'queued' && (
                      <button type="button" className="icon-button" onClick={() => dismiss(job.key)} aria-label={t('Tutup')}>
                        <X size={17} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section__header">
          <h2>{t('Koleksi offline')}</h2>
        </div>
        {collections?.length ? (
          <div className="card-grid">
            {collections.map((collection) => (
              <article key={collection.key} className="offline-collection">
                <Link
                  to={
                    collection.type === 'album'
                      ? `/album/${collection.id}`
                      : `/playlist/${collection.id}`
                  }
                  className="offline-collection__link"
                >
                  <OfflineCover collection={collection} />
                  <div className="media-card__title">{collection.name}</div>
                  <div className="media-card__sub">
                    {collection.type === 'album' ? t('Album (singular)') : t('Playlist (singular)')} ·{' '}
                    {t('{count} lagu', { count: collection.trackIds.length })} · {formatBytes(collection.size)}
                  </div>
                </Link>
                <button
                  type="button"
                  className="icon-button offline-collection__delete"
                  onClick={() => void deleteCollection(collection)}
                  aria-label={t('Hapus unduhan {name}', { name: collection.name })}
                >
                  <Trash2 size={16} />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Download size={30} />}
            title={t('Belum ada koleksi offline')}
            message={t('Buka album atau playlist, lalu tekan tombol Unduh.')}
            action={
              <Link to="/library?tab=albums" className="button button--primary">
                {t('Jelajahi library')}
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
