// Phase 9 — i18n provider (reference solution)
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const I18nContext = createContext(null);

function interpolate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
}

export function I18nProvider({ messages, locale: initialLocale = 'en', fallbackLocale = 'en', children }) {
  const [locale, setLocale] = useState(initialLocale);

  const t = useCallback((key, vars = {}) => {
    const lookup = (loc) => {
      const table = messages[loc];
      if (!table) return undefined;
      if (typeof vars.count === 'number') {
        const category = new Intl.PluralRules(loc).select(vars.count);
        return table[`${key}.${category}`] ?? table[`${key}.other`] ?? table[key];
      }
      return table[key];
    };
    const found = lookup(locale) ?? (fallbackLocale !== locale ? lookup(fallbackLocale) : undefined);
    return found === undefined ? key : interpolate(found, vars);
  }, [messages, locale, fallbackLocale]);

  const value = useMemo(() => ({
    locale,
    setLocale,
    t,
    formatNumber: (n, options) => new Intl.NumberFormat(locale, options).format(n),
    formatDate: (date, options) => new Intl.DateTimeFormat(locale, options).format(date),
  }), [locale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
