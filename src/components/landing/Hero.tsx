import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useTrialOffer } from '@/hooks/useTrialOffer';
import { BLACK_WEEK, TRIAL_DAYS } from '@/components/account/plans';
import AppStoreBadge from './AppStoreBadge';
import KommunSearch from './KommunSearch';
import LatestEvents from './LatestEvents';
import { isNativeApp } from '@/lib/native';
import type { LandingLive } from './useLandingLive';

const PROMISES = ['Uppgifter från Polisen', 'Gratis att börja', 'Ingen bindningstid'];

/**
 * The first screen, written for everyone: what CrimeAlert does in one sentence, the visitor's own
 * kommun one search away, and the latest events to show it is live.
 */
const Hero = ({ live }: { live: LandingLive }) => {
  // Same rule as the checkout: signed out, or an account that never had Pro
  const offerTrial = useTrialOffer();
  return (
    <section className="relative overflow-hidden px-5 pb-16 pt-[calc(6.5rem+var(--ca-banner-h,0px))] md:px-10 md:pb-24 md:pt-[calc(9rem+var(--ca-banner-h,0px))]">
      <div
        className="pointer-events-none absolute -top-64 left-1/2 h-[640px] w-[1100px] -translate-x-1/2 rounded-full opacity-60"
        style={{ background: 'radial-gradient(circle, hsla(0,68%,52%,0.28) 0%, transparent 65%)' }}
        aria-hidden
      />

      <div className="relative mx-auto grid max-w-[1200px] items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
        <div>
          {offerTrial && !BLACK_WEEK && (
            <Link
              to="/prisplan"
              className="group mb-7 inline-flex items-center gap-2 rounded-full border border-[hsl(var(--ca-red)/0.45)] bg-[hsl(var(--ca-red)/0.08)] px-4 py-2 text-[15px] text-[hsl(var(--ca-text))] transition hover:border-[hsl(var(--ca-red)/0.8)] hover:bg-[hsl(var(--ca-red)/0.14)]"
            >
              Prova Pro gratis i {TRIAL_DAYS} dagar
              <ArrowRight className="h-4 w-4 text-[hsl(var(--ca-text-2))] transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          )}

          <h1 className="ca-title max-w-[14ch] text-[clamp(2.5rem,5.2vw,4.25rem)]">
            Se vad som händer där du bor
          </h1>
          <p className="mt-6 max-w-[34rem] text-[18px] leading-relaxed text-[hsl(var(--ca-text-2))] md:text-[20px]">
            Inbrott, bränder och olyckor nära ditt hem, samlade på en karta. Få en notis i mobilen när något händer i ditt område.
          </p>

          <div className="mt-9">
            <KommunSearch />
          </div>
          <Link
            to="/karta"
            className="group mt-5 inline-flex items-center gap-1.5 text-[16px] font-medium text-[hsl(var(--ca-text))] underline decoration-[hsl(var(--ca-red)/0.6)] underline-offset-4 transition hover:decoration-[hsl(var(--ca-red))]"
          >
            Eller se kartan över hela Sverige
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>

          <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2.5">
            {PROMISES.map((p) => (
              <li key={p} className="flex items-center gap-2 text-[16px] text-[hsl(var(--ca-text-2))]">
                <Check className="h-4 w-4 text-[hsl(var(--ca-red))]" strokeWidth={3} aria-hidden />
                {p}
              </li>
            ))}
          </ul>

          {!isNativeApp() && (
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <AppStoreBadge />
              <p className="max-w-[16rem] text-[15px] leading-snug text-[hsl(var(--ca-text-2))]">
                Appen för iPhone ger dig notiser direkt i telefonen.
              </p>
            </div>
          )}
        </div>

        <LatestEvents live={live} />
      </div>
    </section>
  );
};

export default Hero;
