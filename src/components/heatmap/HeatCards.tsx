// The Värmekarta's two cards on the map page: what the colours mean (HeatLegend), and the place a
// tap picked (HeatPick): how many crimes for everyone, which crimes for Pro. In the website's
// look ('web') or as the iPhone app's map (native/MapChrome, 'app').
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, X } from 'lucide-react';
import { useProOffer } from '@/hooks/useProOffer';
import { useCanSeeReported } from '@/hooks/useReportedCrimes';
import { loadAreaNames } from '@/lib/crimeAreas';
import { heatColor, heatMonthLabel, heatPlace, heatStrength, stepLabel, type HeatCell, type HeatTier } from '@/lib/heatmap';
import { reportedRpc } from '@/lib/reportedCrimeRpc';
import { KOMMUN_CODES } from '../../../supabase/functions/_shared/data/kommunCodes';

type Variant = 'web' | 'app';

const card: Record<Variant, string> = {
  web: 'rounded-lg border border-[hsl(var(--ca-line))] bg-[hsl(var(--ca-base-2)/0.94)] text-[hsl(var(--ca-text))] shadow-[0_8px_30px_rgba(0,0,0,0.5)] backdrop-blur-md',
  app: 'rounded-2xl border border-white/[0.08] bg-[rgba(28,28,30,0.9)] text-white shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl backdrop-saturate-150',
};
const muted: Record<Variant, string> = { web: 'text-[hsl(var(--ca-text-3))]', app: 'text-[rgba(235,235,245,0.6)]' };

/** The scale, reddest first, as the zoom has it */
export function HeatLegend({ tier, month, loading, failed, variant }: { tier: HeatTier; month: string | null; loading: boolean; failed: boolean; variant: Variant }) {
  const zoomedOut = tier.level === 'Sverige' || tier.level === 'Län';
  return (
    <div className={`${card[variant]} w-[17.5rem] max-w-full px-3 py-2.5`} role="group" aria-label="Värmekartans färger">
      <div className="flex items-baseline justify-between gap-2">
        <p className={variant === 'web' ? 'ca-mono text-[9px] uppercase tracking-[0.18em] text-[hsl(var(--ca-text-2))]' : 'text-[13px] font-semibold'}>Anmälda brott</p>
        <p className={`${muted[variant]} ${variant === 'web' ? 'ca-mono text-[9px] uppercase tracking-[0.14em]' : 'text-[12px]'} truncate`}>
          {failed ? 'Kunde inte hämtas' : loading || !month ? 'Hämtar…' : heatMonthLabel(month)}
        </p>
      </div>
      <div className="mt-2 h-1.5 rounded-full" style={{ background: `linear-gradient(90deg, ${[0.12, 0.3, 0.5, 0.7, 0.85, 1].map((s) => heatColor(s)).join(', ')})` }} aria-hidden />
      <ol className="mt-1.5 flex justify-between gap-1">
        {[...tier.steps].reverse().map((n, i, all) => (
          <li key={n} className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: heatColor(heatStrength(n, tier)) }} aria-hidden />
            <span className={`${variant === 'web' ? 'ca-mono text-[9.5px]' : 'text-[11.5px] font-medium tabular-nums'} ${i === all.length - 1 ? '' : muted[variant]}`}>{stepLabel(n, i === all.length - 1)}</span>
          </li>
        ))}
      </ol>
      <p className={`mt-1.5 ${muted[variant]} ${variant === 'web' ? 'text-[10.5px]' : 'text-[12px]'} leading-snug`}>
        {zoomedOut ? 'Brott per område under en månad. Zooma in för att se enskilda områden.' : 'Tryck på en fläck för att se området.'}
      </p>
    </div>
  );
}

interface Group { category: string; reports: number }

/** The place a tap picked: its name and how many crimes, and for Pro which they were */
export function HeatPick({ cell, month, reports, onClose, variant }: { cell: HeatCell; month: string; reports: Record<string, number>; onClose: () => void; variant: Variant }) {
  const canSee = useCanSeeReported();
  const offer = useProOffer();
  const [place, setPlace] = useState<string | null>(null);
  const [groups, setGroups] = useState<{ key: string; rows: Group[] | null; failed: boolean } | null>(null);
  const key = `${month}:${cell.desos.join(',')}`;

  useEffect(() => {
    let live = true;
    const name = (names: ((d: string) => { name: string } | null) | null) =>
      heatPlace(cell.desos, (d) => reports[d] ?? 0, (d) => names?.(d)?.name ?? null, KOMMUN_CODES);
    setPlace(name(null));
    loadAreaNames().then((names) => { if (live) setPlace(name(names)); }).catch(() => {});
    return () => { live = false; };
  }, [cell, reports]);

  useEffect(() => {
    if (!canSee) return;
    let live = true;
    setGroups({ key, rows: null, failed: false });
    reportedRpc<Group[]>('heatmap_areas', { _desos: cell.desos.slice(0, 400), _month: month }).then(({ data, error }) => {
      if (live) setGroups({ key, rows: data ?? null, failed: Boolean(error) || !data });
    });
    return () => { live = false; };
  }, [canSee, key, cell.desos, month]);

  const shown = groups?.key === key ? groups : null;
  const top = shown?.rows?.slice(0, 6) ?? [];
  const rest = (shown?.rows ?? []).slice(6).reduce((sum, g) => sum + g.reports, 0);
  const app = variant === 'app';

  return (
    <section className={`${card[variant]} w-[min(22rem,calc(100vw-1.5rem))] px-4 pb-4 pt-3`} aria-label="Valt område" aria-live="polite">
      <div className="flex items-start gap-2">
        <h2 className={`min-w-0 flex-1 truncate ${app ? 'text-[17px] font-semibold' : 'text-[15px] font-semibold'}`}>{place}</h2>
        <button type="button" onClick={onClose} aria-label="Stäng" className={`-mr-1.5 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${app ? 'bg-white/10 text-white/80' : 'text-[hsl(var(--ca-text-3))] hover:bg-white/5 hover:text-[hsl(var(--ca-text))]'}`}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-[30px] font-bold leading-none tabular-nums" style={{ color: heatColor(0.75) }}>{cell.reports.toLocaleString('sv-SE')}</span>
        <span className={app ? 'text-[15px]' : 'text-[14px]'}>anmälda brott</span>
      </p>
      <p className={`mt-1 ${muted[variant]} ${app ? 'text-[13px]' : 'text-[12px]'}`}>
        Anmälda till Polisen under {heatMonthLabel(month)}{cell.desos.length > 1 ? `, i ${cell.desos.length} områden` : ''}.
      </p>

      {canSee ? (
        <div className="mt-3">
          {!shown || (!shown.rows && !shown.failed) ? (
            <p className={`${muted[variant]} text-[13px]`}>Hämtar vilka brott det är…</p>
          ) : shown.failed ? (
            <p className={`${muted[variant]} text-[13px]`}>Kunde inte hämta vilka brott det är just nu.</p>
          ) : (
            <ul className={`divide-y ${app ? 'divide-white/[0.08]' : 'divide-[hsl(var(--ca-line))]'}`}>
              {top.map((g) => (
                <li key={g.category} className="flex items-center justify-between gap-3 py-1.5 text-[14px]">
                  <span className="min-w-0 truncate">{g.category}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{g.reports.toLocaleString('sv-SE')}</span>
                </li>
              ))}
              {rest > 0 && (
                <li className={`flex items-center justify-between gap-3 py-1.5 text-[14px] ${muted[variant]}`}>
                  <span>Övriga</span>
                  <span className="shrink-0 tabular-nums">{rest.toLocaleString('sv-SE')}</span>
                </li>
              )}
            </ul>
          )}
        </div>
      ) : (
        <div className={`mt-3 rounded-xl px-3 py-2.5 ${app ? 'bg-white/[0.06]' : 'bg-white/[0.04]'}`}>
          <p className="flex items-center gap-1.5 text-[14px] font-medium"><Lock className="h-3.5 w-3.5 text-primary" aria-hidden /> Vilka brott det är ingår i Pro</p>
          <p className={`mt-0.5 ${muted[variant]} text-[12.5px] leading-snug`}>Se om det är våld, inbrott, stöld eller annat, område för område.</p>
          {offer.canBuy && (
            <Link to="/prisplan" className="mt-2.5 flex h-10 items-center justify-center rounded-lg bg-primary text-[14px] font-semibold text-primary-foreground transition hover:bg-primary/90">
              {offer.cta}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
