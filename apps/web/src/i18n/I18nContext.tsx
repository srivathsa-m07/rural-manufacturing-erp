import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Locale = 'en' | 'ta';

const TRANSLATIONS: Record<Locale, Record<string, string>> = {
  en: {
    'nav.dashboard': 'Dashboard',
    'nav.orders': 'Orders & Sales',
    'nav.procurement': 'Procurement & Inventory',
    'nav.production': 'Production',
    'nav.bom': 'BOM & Costing',
    'nav.quality': 'Quality & CAPA',
    'nav.artisans': 'Artisans & Payouts',
    'nav.org': 'Organization',
    'nav.assistant': 'Kottravai AI',
    'common.search': 'Search...',
    'common.commandHint': 'Ctrl+K',
    'common.signOut': 'Sign Out',
    'common.darkMode': 'Dark Mode',
    'common.lightMode': 'Light Mode',
  },
  ta: {
    'nav.dashboard': 'முகப்புப் பலகை',
    'nav.orders': 'ஆர்டர்கள் & விற்பனை',
    'nav.procurement': 'கொள்முதல் & இருப்பு',
    'nav.production': 'உற்பத்தி',
    'nav.bom': 'பொருள் பட்டியல் & செலவு',
    'nav.quality': 'தரம் & CAPA',
    'nav.artisans': 'கைவினைஞர்கள் & ஊதியம்',
    'nav.org': 'நிறுவனம்',
    'nav.assistant': 'கொற்றவை AI',
    'common.search': 'தேடுக...',
    'common.commandHint': 'Ctrl+K',
    'common.signOut': 'வெளியேறு',
    'common.darkMode': 'இருள் பயன்முறை',
    'common.lightMode': 'ஒளி பயன்முறை',
  },
};

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: (key: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const STORAGE_KEY = 'kottravai_locale';

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'ta') return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const setLocale = (next: Locale) => setLocaleState(next);
  const toggleLocale = () => setLocaleState((prev) => (prev === 'en' ? 'ta' : 'en'));
  const t = (key: string, fallback?: string) => TRANSLATIONS[locale][key] ?? fallback ?? key;

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
