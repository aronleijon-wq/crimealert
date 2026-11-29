import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { useBlackWeekBanner } from '@/hooks/useBlackWeekBanner';
import { offerCode, offerCodeUrl } from '@/lib/appStoreLink';
import { offerName } from '../../supabase/functions/_shared/planFacts';
import { useTimeLeft } from '@/components/OfferCountdown';

/** Height of the strip, as the invite strip's (components/InviteBanner), so the page below makes the same room */
export const BLACK_WEEK_BANNER_HEIGHT = 44;

type Banner = ReturnType<typeof useBlackWeekBanner>;

/**
 * Black Week across the top of the page, in black and white: the offer, the days left (a ticking
 * clock in the last 48 hours) and one link. It slides down when the page opens; one tap on its × closes it for good on this device.
 */
const BlackWeekBanner = ({ banner, safeTop = false }: { banner: Banner; safeTop?: boolean }) => {
  const code = banner.offer === 'code';
  const left = useTimeLeft(banner.now);
  return (
    <div
      className="ca-bw-strip relative flex shrink-0 items-center justify-center bg-black text-white"
      style={
        safeTop
          ? { paddingTop: 'env(safe-area-inset-top, 0px)', height: `calc(${BLACK_WEEK_BANNER_HEIGHT}px + env(safe-area-inset-top, 0px))` }
          : { height: BLACK_WEEK_BANNER_HEIGHT }
      }
      role="region"
      aria-label={`${offerName()}-erbjudande`}
    >
      <div className="flex h-full w-full max-w-[1400px] items-center gap-2.5 pl-4 pr-11 md:justify-center md:gap-5 md:pl-10">
        <span className="ca-bw-mark shrink-0 text-[12px] uppercase sm:text-[13px]">{offerName()}</span>
        <span className="hidden h-3.5 w-px shrink-0 bg-white/25 sm:block" aria-hidden />
        <p className="flex min-w-0 flex-1 items-baseline whitespace-nowrap text-[13px] text-white md:flex-none">
          {/* On a phone the clock takes the room of the length ("Gratis · 09:37:46"), on the
              narrowest ones all of it */}
          <span className={`min-w-0 truncate ${left.clock ? 'hidden sm:inline' : ''}`}>{banner.trialLength}<span className="hidden sm:inline"> Pro</span> gratis</span>
          {left.clock ? (
            <>
              <span className="shrink-0 max-[389px]:hidden sm:hidden">Gratis</span>
              <span className="shrink-0 text-white/60 max-[389px]:hidden">&nbsp;·&nbsp;</span>
              <span className="hidden shrink-0 text-white/60 sm:inline">Slutar om&nbsp;</span>
              <span className="shrink-0 font-semibold tabular-nums" role="timer">{left.text}</span>
            </>
          ) : (
            <span className="hidden shrink-0 text-white/45 sm:inline">&nbsp;· {left.text}</span>
          )}
        </p>
        {code ? (
          <a
            href={offerCodeUrl(offerCode())}
            className="shrink-0 text-[12px] font-semibold uppercase tracking-[0.12em] text-white underline decoration-white/40 underline-offset-4"
          >
            Lös in
          </a>
        ) : (
          <Link
            to="/prisplan"
            className="shrink-0 text-[12px] font-semibold uppercase tracking-[0.12em] text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-white"
          >
            <span className="sm:hidden">Prova</span><span className="hidden sm:inline">Prova gratis</span>
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={banner.dismiss}
        aria-label="Stäng erbjudandet"
        className="absolute bottom-1.5 right-1.5 grid h-8 w-8 place-items-center text-white/50 transition hover:text-white"
      >
        <X className="h-4 w-4" strokeWidth={1.5} />
      </button>
    </div>
  );
};

export default BlackWeekBanner;
