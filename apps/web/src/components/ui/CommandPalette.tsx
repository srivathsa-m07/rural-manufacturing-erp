import { useEffect, useMemo, useRef, useState } from 'react';
import { NAV_ITEMS, type NavSection } from '../layout/navConfig.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { IconSearch, IconSparkles, IconX } from './Icons.tsx';

interface CommandAction {
  id: string;
  label: string;
  group: string;
  keywords: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { theme, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();

  const actions = useMemo<CommandAction[]>(() => {
    const navActions: CommandAction[] = NAV_ITEMS.map((item) => ({
      id: `nav-${item.id}`,
      label: t(`nav.${item.id}`, item.label),
      group: 'Navigation',
      keywords: `${item.label} ${item.id} ${item.group}`,
      onSelect: () => {
        onNavigate(item.id);
        onClose();
      },
    }));

    return [
      ...navActions,
      {
        id: 'action-theme',
        label: theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
        group: 'Preferences',
        keywords: 'theme dark light mode appearance',
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: 'action-locale',
        label: locale === 'en' ? 'Switch Language to தமிழ் (Tamil)' : 'Switch Language to English',
        group: 'Preferences',
        keywords: 'language tamil english i18n locale',
        onSelect: () => {
          toggleLocale();
          onClose();
        },
      },
    ];
  }, [locale, onClose, onNavigate, t, theme, toggleLocale, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.keywords.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={onClose}
    >
      <div className="cmdk-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-input-row">
          <IconSearch size={17} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder="Type a module or command (e.g., Orders, Quality, Dark Mode)..."
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                filtered[activeIndex].onSelect();
              }
            }}
          />
          <button type="button" className="cmdk-close" aria-label="Close" onClick={onClose}>
            <IconX size={15} />
          </button>
        </div>

        <div className="cmdk-list" role="listbox">
          {filtered.length === 0 ? (
            <div className="cmdk-empty">No matching commands found.</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`cmdk-item ${idx === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={item.onSelect}
              >
                <span className="cmdk-item-label">
                  <IconSparkles size={14} />
                  {item.label}
                </span>
                <span className="cmdk-item-group">{item.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
