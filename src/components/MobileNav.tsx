import { NavLink } from 'react-router-dom';
import { Home, Library, Search } from 'lucide-react';

function navClass({ isActive }: { isActive: boolean }): string {
  return `mobile-nav__link ${isActive ? 'is-active' : ''}`;
}

export function MobileNav() {
  return (
    <nav className="mobile-nav">
      <NavLink to="/" end className={navClass}>
        <Home size={22} />
        <span>Beranda</span>
      </NavLink>
      <NavLink to="/search" className={navClass}>
        <Search size={22} />
        <span>Cari</span>
      </NavLink>
      <NavLink to="/library" className={navClass}>
        <Library size={22} />
        <span>Koleksi</span>
      </NavLink>
    </nav>
  );
}
