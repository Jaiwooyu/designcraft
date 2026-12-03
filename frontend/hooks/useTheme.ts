import { useEffect, useState } from 'react';

import type { Theme } from '@/types/theme';
const storageKey = 'designcraft-theme';

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function useTheme() {
  const [preference, setPreference] = useState<Theme | null>(savedTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const theme: Theme = preference ?? (systemDark ? 'dark' : 'light');

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const changed = () => setSystemDark(media.matches);
    media.addEventListener('change', changed);
    const synchronized = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setPreference(savedTheme());
    };
    window.addEventListener('storage', synchronized);
    return () => {
      media.removeEventListener('change', changed);
      window.removeEventListener('storage', synchronized);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#101013' : '#f4f5f8');
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // The selected mode still works when browser storage is unavailable.
    }
  };
  return { theme, toggleTheme };
}
