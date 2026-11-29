// Marks the page for the very-wide-screen zoom (lib/wideScreen, index.css), except on map pages
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { wideZoomAllowed } from '@/lib/wideScreen';

const WideScreen = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const root = document.documentElement;
    if (wideZoomAllowed(pathname)) root.dataset.wide = '';
    else delete root.dataset.wide;
  }, [pathname]);
  return null;
};

export default WideScreen;
