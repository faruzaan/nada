import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, FileText, Upload } from 'lucide-react';
import type { PlaylistImportPreview, PlaylistSummary, Visibility } from '../../shared/types';
import { api } from '../api';
import { useI18n } from '../i18n';
import { toast } from '../ui/toast';
import { Modal } from './Modal';

export function ImportPlaylistModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<PlaylistImportPreview | null>(null);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setPreview(null);
    setName('');
    setVisibility('private');
    setBusy(false);
    setImporting(false);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  function resetFile() {
    setPreview(null);
    setFileName('');
    setName('');
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function chooseFile(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const response = await fetch('/api/playlists/import/csv/preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'text/csv' },
        body: text,
      });
      const payload = (await response.json().catch(() => null)) as
        | (PlaylistImportPreview & { message?: string })
        | null;
      if (!response.ok || !payload) {
        throw new Error(payload?.message ?? t('Gagal membaca file CSV'));
      }
      setPreview(payload);
      setName(
        (file.name.replace(/\.csv$/i, '').trim() || t('Playlist dari Spotify')).slice(0, 120),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gagal membaca file CSV'));
    } finally {
      setBusy(false);
    }
  }

  const matchedRows = preview?.rows.filter((row) => row.match) ?? [];

  async function commit() {
    if (!preview || !name.trim() || matchedRows.length === 0) return;
    setImporting(true);
    try {
      const playlist = await api.post<PlaylistSummary>('/api/playlists/import/csv', {
        name: name.trim(),
        description: t('Diimpor dari Spotify CSV'),
        visibility,
        trackIds: matchedRows.map((row) => row.match!.trackId),
      });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(
        t('{count} lagu berhasil diimpor', { count: new Set(matchedRows.map((row) => row.match!.trackId)).size }),
        'success',
      );
      onClose();
      navigate(`/playlist/${playlist.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : t('Gagal mengimpor playlist'), 'error');
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Import playlist dari Spotify')}
      className="modal--import"
    >
      <div className="import-playlist">
        <p className="muted">
          {t(
            'Export playlist Spotify ke CSV (misalnya lewat Exportify), lalu unggah file-nya. Nada hanya mencocokkan metadata ke file lokal—tidak mengunduh audio Spotify.',
          )}
        </p>

        {!preview ? (
          <label className={`import-file ${busy ? 'is-busy' : ''}`}>
            <span className="import-file__icon">
              {busy ? <span className="splash-pulse" /> : <Upload size={26} />}
            </span>
            <strong>{busy ? t('Membaca CSV…') : fileName || t('Pilih file CSV')}</strong>
            <span>
              {t('Format Exportify: Track Name, Artist Name(s), Album Name, Duration (ms)')}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              disabled={busy}
              onChange={(event) => void chooseFile(event.target.files?.[0] ?? null)}
            />
          </label>
        ) : (
          <>
            <div className="import-summary">
              <div>
                <strong>{preview.matched}</strong>
                <span>{t('cocok')}</span>
              </div>
              <div>
                <strong>{preview.unmatched}</strong>
                <span>{t('tidak cocok')}</span>
              </div>
              <div>
                <strong>{preview.ambiguous}</strong>
                <span>{t('mirip')}</span>
              </div>
            </div>

            <div className="import-playlist__fields">
              <label>
                {t('Nama playlist')}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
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
            </div>

            <div className="import-rows">
              {preview.rows.slice(0, 300).map((row) => (
                <div
                  className={`import-row ${row.match ? 'is-matched' : 'is-unmatched'}`}
                  key={`${row.line}-${row.title}-${row.artists}`}
                >
                  <span className="import-row__status">
                    {row.match ? <Check size={14} /> : <AlertTriangle size={14} />}
                  </span>
                  <div className="import-row__meta">
                    <strong>{row.match?.title ?? row.title}</strong>
                    <small>
                      {row.artists}
                      {row.match ? ` · ${row.match.albumTitle}` : ''}
                    </small>
                  </div>
                  <span className="import-row__label">
                    {row.match ? (row.ambiguous ? t('Mirip') : t('Cocok')) : t('Tidak cocok')}
                  </span>
                </div>
              ))}
              {preview.rows.length > 300 && (
                <p className="muted import-rows__more">
                  {t('Menampilkan 300 dari {count} baris.', { count: preview.total })}
                </p>
              )}
            </div>

            {error && <div className="form-error">{error}</div>}

            <div className="import-actions">
              <button type="button" className="button button--ghost" onClick={resetFile}>
                <FileText size={15} /> {t('Ganti file')}
              </button>
              <span className="import-actions__spacer" />
              <button
                type="button"
                className="button button--primary"
                disabled={importing || matchedRows.length === 0 || !name.trim()}
                onClick={() => void commit()}
              >
                {importing
                  ? t('Mengimpor…')
                  : t('Import {count} lagu', {
                      count: new Set(matchedRows.map((row) => row.match!.trackId)).size,
                    })}
              </button>
            </div>
          </>
        )}

        {error && !preview && <div className="form-error">{error}</div>}
      </div>
    </Modal>
  );
}
