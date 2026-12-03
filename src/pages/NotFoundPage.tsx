import { t } from '../i18n';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass size={32} />}
      title={t('Halaman tidak ditemukan')}
      message={t('Tautan ini mungkin sudah tidak ada.')}
      action={
        <Link to="/" className="button button--primary">
          {t('Kembali ke beranda')}
        </Link>
      }
    />
  );
}
