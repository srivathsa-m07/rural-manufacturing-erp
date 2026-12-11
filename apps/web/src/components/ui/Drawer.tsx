import { useEffect, type ReactNode } from 'react';
import { IconX } from './Icons.tsx';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string | undefined;
  icon?: ReactNode | undefined;
  size?: 'md' | 'lg' | 'xl';
  footer?: ReactNode | undefined;
  children: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = 'lg',
  footer,
  children,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className={`drawer-panel drawer-${size}`}>
        <header className="drawer-header">
          <div className="drawer-title-group">
            {icon && <div className="drawer-icon">{icon}</div>}
            <div>
              <h3>{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label={`Close ${title}`}
          >
            <IconX size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-footer">{footer}</footer>}
      </aside>
    </div>
  );
}
