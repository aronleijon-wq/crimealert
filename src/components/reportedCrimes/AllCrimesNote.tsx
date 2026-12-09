import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Info, X } from 'lucide-react';
import { useIsPremium } from '@/hooks/useIsPremium';
import { isNativeApp } from '@/lib/native';

const KEY = 'ca-all-crimes-note-closed';
/** Closed, it stays away this long */
const AWAY_DAYS = 30;

const closedRecently = () => {
  try {
    const at = Number(localStorage.getItem(KEY));
    return at > 0 && Date.now() - at < AWAY_DAYS * 86_400_000;
  } catch {
    return false;
  }
};

/**
 * On Analys and Brottsatlas, which count the events Polisen publishes: a quiet note that those
 * are only some of the crimes, with the way to all reported crimes in Djupanalys. Not in the app,
 * where Djupanalys is the Analys tab itself. Closed with the cross, it is away for 30 days.
 */
const AllCrimesNote = ({ className = '' }: { className?: string }) => {
  const { isPremium } = useIsPremium();
  const [closed, setClosed] = useState(closedRecently);
  if (isNativeApp() || closed) return null;
  const close = () => {
    setClosed(true);
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* the note just comes back */ }
  };
  return (
    <aside className={`relative rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-4 pr-11 ${className}`} aria-label="Om statistiken">
      <button type="button" onClick={close} aria-label="Stäng" className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted">
        <X className="h-4 w-4" aria-hidden />
      </button>
      <p className="flex items-start gap-2.5 text-[15px] font-semibold leading-snug text-foreground">
        <Info className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#0a84ff]" aria-hidden />
        Det här är bara en del av brotten
      </p>
      <p className="mt-1 pl-[28px] text-sm leading-snug text-muted-foreground">
        Statistiken bygger på händelser som Polisen publicerar. {isPremium
          ? 'I Djupanalys ser du alla anmälda brott, kommun för kommun och område för område.'
          : 'Med Pro ser du alla anmälda brott i din kommun, område för område.'}
      </p>
      <Link to="/djupanalys" className="mt-2 inline-flex items-center gap-1 pl-[28px] text-sm font-semibold text-[#0a84ff] hover:underline">
        {isPremium ? 'Öppna Djupanalys' : 'Se alla anmälda brott'}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </aside>
  );
};

export default AllCrimesNote;
