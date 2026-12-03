import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass size={32} />}
      title="Halaman tidak ditemukan"
      message="Tautan ini mungkin sudah tidak ada."
      action={
        <Link to="/" className="button button--primary">
          Kembali ke beranda
        </Link>
      }
    />
  );
}
