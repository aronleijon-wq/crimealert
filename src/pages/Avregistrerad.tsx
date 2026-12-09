import { Link, useSearchParams } from 'react-router-dom';
import { MailX } from 'lucide-react';
import Header from '@/components/Header';
import { useSEO } from '@/hooks/useSEO';

const primaryButton = 'inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-8px_hsl(var(--ca-red))] transition hover:bg-primary/90';

/**
 * Where "Avregistrera dig" in the e-mails ends up: lifecycle-emails records the no and sends the
 * browser here (Supabase shows no web pages of its own). ?fel=1 when the link was not valid.
 */
const Avregistrerad = () => {
  const [params] = useSearchParams();
  const failed = params.has('fel');
  useSEO({ title: 'Avregistrering | CrimeAlert', description: 'Avregistrering från CrimeAlerts mejl.', noindex: true });

  return (
    <div className="ca-dark flex h-[100dvh] flex-col bg-background">
      <Header />
      <main className="flex flex-1 items-center justify-center px-4">
        <div className="max-w-md text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[hsl(var(--ca-panel-3))]" aria-hidden>
            <MailX className="h-6 w-6 text-primary" />
          </span>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-foreground">
            {failed ? 'Länken fungerar inte' : 'Du är avregistrerad'}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            {failed
              ? 'Den här länken är ogiltig. Skriv till kontakt@crimealert.se så hjälper vi dig.'
              : 'Du får inga fler mejl av det här slaget från CrimeAlert. Ditt konto och dina notiser fungerar som vanligt.'}
          </p>
          <div className="mt-7 flex justify-center">
            <Link to="/karta" className={primaryButton}>Till CrimeAlert</Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Avregistrerad;
