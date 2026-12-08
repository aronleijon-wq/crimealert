import { Link } from 'react-router-dom';
import { Check, Sparkles } from 'lucide-react';
import { usePremiumInterest } from '@/hooks/usePremiumInterest';
import { signupUrl } from '@/lib/afterSignIn';
import { PREMIUM_FEATURE_TEXTS, PREMIUM_MONTHLY_KR, PREMIUM_TRIAL_DAYS } from '../../../supabase/functions/_shared/planFacts';

/**
 * "Premium kommer snart": what Premium will add to Pro, and "Anmäl intresse" to hear when it
 * opens (premium_interest). Nothing is sold here; it measures interest before Premium is built.
 * `tone` app: the app's Pro page (black, iOS look); web: the pricing page.
 */
const PremiumTeaser = ({ tone = 'web' }: { tone?: 'web' | 'app' }) => {
  const { signedIn, joined, join, busy, error } = usePremiumInterest();
  const app = tone === 'app';
  return (
    <section
      aria-labelledby="premium-kommer"
      className={app
        ? 'mt-7 rounded-2xl border border-white/10 bg-[#1c1c1e] p-5 text-left text-white'
        : 'rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-5 md:p-6'}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#bf5af2]/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#d8a6ff]">
            <Sparkles className="h-3 w-3" aria-hidden /> Kommer snart
          </span>
          <h2 id="premium-kommer" className={`mt-2 text-[22px] font-bold tracking-tight ${app ? '' : 'text-foreground'}`}>Premium</h2>
          <p className={`mt-0.5 text-[14px] ${app ? 'text-white/60' : 'text-muted-foreground'}`}>Allt i Pro, och analys runt din adress. Cirka {PREMIUM_MONTHLY_KR} kr i månaden, de första {PREMIUM_TRIAL_DAYS} dagarna gratis.</p>
        </div>
      </div>

      <ul className="mt-4 space-y-2.5">
        {PREMIUM_FEATURE_TEXTS.map((text, i) => (
          <li key={text} className={`flex items-start gap-2.5 text-[15px] leading-snug ${app ? '' : 'text-foreground'}`}>
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#bf5af2]" aria-hidden />
            <span className={i === 0 ? 'font-semibold' : ''}>{text}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5">
        {!signedIn ? (
          <Link to={signupUrl('/prisplan#premium-kommer')} className="inline-flex h-11 items-center rounded-full bg-[#bf5af2] px-5 text-[15px] font-semibold text-white transition active:scale-[0.98]">
            Skapa konto och anmäl intresse
          </Link>
        ) : joined ? (
          <p className="inline-flex h-11 items-center gap-2 rounded-full bg-[#30d158]/15 px-5 text-[15px] font-semibold text-[#30d158]" role="status">
            <Check className="h-4 w-4" aria-hidden /> Du står på listan. Vi hör av oss när Premium öppnar.
          </p>
        ) : (
          <button
            type="button"
            onClick={join}
            disabled={busy || joined === null}
            className="inline-flex h-11 items-center rounded-full bg-[#bf5af2] px-5 text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? 'Sparar…' : 'Anmäl intresse'}
          </button>
        )}
        {error && <p role="alert" className="mt-2 text-[13px] text-[#ff453a]">{error}</p>}
        <p className={`mt-3 text-[12px] ${app ? 'text-white/45' : 'text-muted-foreground'}`}>Du binder dig inte till något. Vi mejlar när Premium finns att köpa.</p>
      </div>
    </section>
  );
};

export default PremiumTeaser;
