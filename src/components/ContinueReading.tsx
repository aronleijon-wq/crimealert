import { Link } from 'react-router-dom';
import { Gift, Lock } from 'lucide-react';
import { INVITE_DAYS } from '@/lib/invite';
import { useProOffer } from '@/hooks/useProOffer';

// Under a police description cut for a visitor without Pro (police-events, _shared/descriptionPreview):
// a couple of blurred lines that fade out, so the text plainly goes on, what the rest tells
// (lib/descriptionTeaser), and a clear button to read on. The blurred lines are a fixed filler,
// never Polisen's words: the rest of the text never reaches the visitor.

const FILLER = 'Fortsättningen av Polisens beskrivning läser du med Pro. Där står vad som hände sedan och hur det gick. Fortsättningen av Polisens beskrivning läser du med Pro.';

interface Props {
  teaser: string | null;
  /** page: the event page; card: the feed and the side panel */
  size?: 'page' | 'card';
  /** The card is a link itself: the button then only needs to stop the card's own click */
  stopPropagation?: boolean;
}

export default function ContinueReading({ teaser, size = 'card', stopPropagation }: Props) {
  const offer = useProOffer();
  const page = size === 'page';
  return (
    <div onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}>
      <div aria-hidden className="relative select-none overflow-hidden" style={{ maxHeight: page ? '3.2em' : '2.6em' }}>
        <p className={`${page ? 'text-[15px]' : 'text-sm'} leading-relaxed text-[hsl(var(--ca-text-2))] blur-[5px]`}>{FILLER}</p>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-card" />
      </div>
      {teaser && <p className={`${page ? 'mt-2 text-[15px]' : 'mt-1.5 text-[13px]'} font-medium leading-snug text-foreground`}>{teaser}</p>}
      {!offer.canBuy ? (
        // An app that cannot sell Pro (an old version) only says where the rest is
        <p className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary"><Lock className="h-3.5 w-3.5" aria-hidden /> Fortsättningen ingår i Pro</p>
      ) : (<>
      <Link
        to="/prisplan"
        className={`${page ? 'mt-4 h-11 px-5 text-sm' : 'mt-3 h-9 px-4 text-[13px]'} inline-flex items-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground shadow-[0_0_24px_-8px_hsl(var(--ca-red))] transition hover:bg-primary/90`}
      >
        <Lock className={page ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden /> Fortsätt läsa
      </Link>
      <p className={`mt-1.5 ${page ? 'text-xs' : 'text-[11px]'} text-muted-foreground`}>
        {offer.trial ? `${offer.cta}. ${offer.note}` : `Hela texten ingår i Pro. ${offer.note}`}
      </p>
      </>)}
      {/* The way to Pro without paying: an invite gives both the friend and you a week (pages/Inbjudan) */}
      <Link to="/bjud-in" className={`mt-2 inline-flex items-center gap-1.5 ${page ? 'text-sm' : 'text-[13px]'} font-medium text-primary hover:underline`}>
        <Gift className={page ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden /> Eller bjud in en vän, så får ni {INVITE_DAYS} dagar Pro var
      </Link>
    </div>
  );
}
