import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useSEO } from '@/hooks/useSEO';
import { APP_STORE_REVIEW_URL, APP_STORE_URL } from '@/lib/appStoreLink';

/**
 * crimealert.se/app and /app/betyg: the e-mails link here, so every address in them is the sending
 * domain's, and this page sends the visitor on to the App Store (or straight to writing a review).
 */
export const appLinkTarget = (pathname: string) => (pathname.replace(/\/+$/, '') === '/app/betyg' ? APP_STORE_REVIEW_URL : APP_STORE_URL);

const AppLink = () => {
  const { pathname } = useLocation();
  useSEO({ title: 'CrimeAlert för iPhone | CrimeAlert', description: 'CrimeAlert i App Store.', noindex: true });
  const target = appLinkTarget(pathname);

  useEffect(() => { window.location.replace(target); }, [target]);

  return (
    <div className="ca-dark flex h-[100dvh] items-center justify-center bg-background text-muted-foreground">
      <a href={target} className="flex items-center gap-2 text-[15px] underline-offset-4 hover:underline">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Öppnar App Store
      </a>
    </div>
  );
};

export default AppLink;
