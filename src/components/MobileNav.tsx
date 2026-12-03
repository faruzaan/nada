import { NavLink } from 'react-router-dom';
import { Home, Library, Search } from 'lucide-react';
import { useI18n } from '../i18n';

function navClass({ isActive }: { isActive: boolean }): string {
  return `mobile-nav__link ${isActive ? 'is-active' : ''}`;
}

export function MobileNav() {
  const { t } = useI18n();
  return (
    <nav className="mobile-nav">
      <NavLink to="/" end className={navClass}>
        <Home size={22} />
        <span>{t('Beranda')}</span>
      </NavLink>
      <NavLink to="/search" className={navClass}>
        <Search size={22} />
        <span>{t('Cari')}</span>
      </NavLink>
      <NavLink to="/library" className={navClass}>
        <Library size={22} />
        <span>{t('Koleksi')}</span>
      </NavLink>
    </nav>
  );
}
