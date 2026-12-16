import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { isNativeApp } from '@/lib/native';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({ theme: 'dark', setTheme: () => {} });

export const useTheme = () => useContext(ThemeContext);

/** Light mode on the website: the app's screens there switch from their dark colours (src/iosLight.css). The app itself stays dark. */
export const useLightWeb = () => useTheme().theme === 'light' && !isNativeApp();

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = localStorage.getItem('crimeradar-theme') as Theme | null;
    return stored || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('crimeradar-theme', theme);
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
