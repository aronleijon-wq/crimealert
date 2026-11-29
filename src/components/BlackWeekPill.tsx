import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useBlackWeekBanner } from '@/hooks/useBlackWeekBanner';
import { offerCode, offerCodeUrl } from '@/lib/appStoreLink';
import { offerName } from '../../supabase/functions/_shared/planFacts';
import { useTimeLeft } from '@/components/OfferCountdown';

/**
 * Black Week on the app's map, which has no title bar for the strip: a black pill under the
 * search, with the offer, a ticking clock in the last 48 hours, and a ×. Closing it closes the
 * strip too, for good on this device.
 */
const BlackWeekPill = () => {
  const banner = useBlackWeekBanner();
  const left = useTimeLeft(banner.now);
  if (!banner.visible) return null;
  const code = banner.offer === 'code';
  const inner = (
    <>
      <span className="ca-bw-mark shrink-0 text-[11px] uppercase">{offerName()}</span>
      <span className="h-3 w-px shrink-0 bg-white/25" aria-hidden />
      {/* In the last 48 hours the clock takes the place of the length, so the pill fits a phone */}
      {left.clock ? (
        <span className="shrink-0 font-semibold tabular-nums" role="timer">{left.text}</span>
      ) : (
        <span className="truncate">{`${banner.trialLength} Pro gratis`}</span>
      )}
      <span className="shrink-0 font-semibold underline decoration-white/40 underline-offset-2">{code ? 'Lös in' : 'Prova'}</span>
    </>
  );
  const linkClass = 'flex min-w-0 items-center gap-2 py-1.5 pl-3.5 pr-1 text-[13px]';
  return (
    <div className="ca-bw-strip mx-auto mt-2 flex w-fit max-w-full items-center rounded-full border border-white/15 bg-black/90 text-white shadow-[0_4px_20px_rgba(0,0,0,0.5)] backdrop-blur-xl" role="region" aria-label={`${offerName()}-erbjudande`}>
      {code ? (
        <a href={offerCodeUrl(offerCode())} className={linkClass}>{inner}</a>
      ) : (
        <Link to="/prisplan" className={linkClass}>{inner}</Link>
      )}
      <button type="button" onClick={banner.dismiss} aria-label="Stäng erbjudandet" className="grid h-8 w-8 shrink-0 place-items-center text-white/50">
        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
};

export default BlackWeekPill;
