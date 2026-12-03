import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { useI18n } from '../i18n';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface MenuProps {
  items: MenuItem[];
  label?: string;
  className?: string;
  trigger?: ReactNode;
}

export function Menu({ items, label, className = '', trigger }: MenuProps) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t('Opsi lainnya');
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = 236;
    const height = items.length * 42 + 16;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top =
      rect.bottom + height + 8 < window.innerHeight
        ? rect.bottom + 6
        : Math.max(8, rect.top - height - 6);
    setPosition({ top, left });

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || button.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, items.length]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-button ${className}`}
        aria-label={resolvedLabel}
        title={resolvedLabel}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {trigger ?? <MoreHorizontal size={18} />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="menu-popover"
            style={{ top: position.top, left: position.left }}
            role="menu"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                className={`menu-item ${item.danger ? 'menu-item--danger' : ''}`}
                role="menuitem"
                disabled={item.disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.icon && <span className="menu-item__icon">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
