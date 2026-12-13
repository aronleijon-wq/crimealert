import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useSEO } from '@/hooks/useSEO';

/**
 * "Avregistrera dig" in the e-mails lands here, so the e-mails only link to crimealert.se. The
 * token goes on to lifecycle-emails, which records the no and sends the browser to /avregistrerad.
 */
const Avregistrera = () => {
  const [params] = useSearchParams();
  const token = params.get('optout');
  useSEO({ title: 'Avregistrering | CrimeAlert', description: 'Avregistrering från CrimeAlerts mejl.', noindex: true });

  useEffect(() => {
    if (!token) return;
    window.location.replace(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lifecycle-emails?optout=${encodeURIComponent(token)}`);
  }, [token]);

  if (!token) return <Navigate to="/avregistrerad?fel=1" replace />;
  return (
    <div className="ca-dark flex h-[100dvh] items-center justify-center bg-background text-muted-foreground">
      <p className="flex items-center gap-2 text-[15px]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Avregistrerar dig
      </p>
    </div>
  );
};

export default Avregistrera;
