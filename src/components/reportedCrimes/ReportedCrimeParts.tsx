import { Link } from 'react-router-dom';
import { Check, Lock, Sparkles } from 'lucide-react';
import { usePremiumInterest } from '@/hooks/usePremiumInterest';
import { signupUrl } from '@/lib/afterSignIn';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import type { CategoryCount, CategoryDetail } from '@/lib/reportedCrimeSummary';

const nf = new Intl.NumberFormat('sv-SE');
export const formatCount = (n: number) => nf.format(n);
const color = (category: string) => CATEGORY_COLORS[category] ?? CATEGORY_COLORS.Övrigt;

/** One bar per group of crimes, the largest full width */
export const CategoryBars = ({ categories }: { categories: CategoryCount[] }) => {
  const max = categories[0]?.reports || 1;
  return (
    <ul className="space-y-2">
      {categories.map(({ category, reports }) => (
        <li key={category} className="flex items-center gap-3 text-[13px]">
          <span className="w-32 shrink-0 truncate text-muted-foreground">{category}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full" style={{ width: `${(reports / max) * 100}%`, background: color(category) }} />
          </span>
          <span className="w-12 shrink-0 text-right font-mono tabular-nums text-foreground">{formatCount(reports)}</span>
        </li>
      ))}
    </ul>
  );
};

/** Every group, opened to show Polisen's crime codes in it */
export const CategoryDetailList = ({ details }: { details: CategoryDetail[] }) => (
  <ul className="divide-y divide-border rounded-xl border border-border">
    {details.map(({ category, reports, crimes }) => (
      <li key={category}>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color(category) }} aria-hidden />
            <span className="flex-1 font-medium text-foreground">{category}</span>
            <span className="font-mono tabular-nums text-foreground">{formatCount(reports)}</span>
            <span className="text-xs text-muted-foreground transition group-open:rotate-90" aria-hidden>›</span>
          </summary>
          <ul className="space-y-1 px-3 pb-3 pl-8">
            {crimes.map(({ crime, reports: n }) => (
              <li key={crime} className="flex gap-3 text-[13px] leading-snug">
                <span className="flex-1 text-muted-foreground">{crime}</span>
                <span className="font-mono tabular-nums text-foreground">{formatCount(n)}</span>
              </li>
            ))}
          </ul>
        </details>
      </li>
    ))}
  </ul>
);

/** Reports week by week, as columns */
export const WeekTrend = ({ weeks }: { weeks: { week: string; reports: number }[] }) => {
  const max = Math.max(1, ...weeks.map((w) => w.reports));
  const label = (week: string) => `v. ${isoWeek(week)}`;
  return (
    <div role="img" aria-label={`Anmälningar per vecka: ${weeks.map((w) => `${label(w.week)} ${w.reports}`).join(', ')}`}>
      <div className="flex h-28 items-end gap-1.5">
        {weeks.map((w) => (
          <span key={w.week} className="flex h-full flex-1 flex-col justify-end" title={`${label(w.week)}: ${w.reports}`}>
            <span className="text-center font-mono text-[10px] tabular-nums text-muted-foreground">{w.reports}</span>
            <span className="mt-0.5 block rounded-sm bg-primary/70" style={{ height: `${Math.max(3, (w.reports / max) * 80)}%` }} />
          </span>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {weeks.map((w) => <span key={w.week} className="flex-1 text-center text-[10px] text-muted-foreground">{label(w.week)}</span>)}
      </div>
    </div>
  );
};

/** ISO week number of a Monday (YYYY-MM-DD) */
export function isoWeek(monday: string): number {
  const d = new Date(`${monday.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

export const decimal = (n: number | null) => (n === null ? '–' : n.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const signed = (n: number | null) => (n === null ? '–' : `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)} %`);

export const Box = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="rounded-xl border border-[hsl(var(--ca-line-strong))] bg-card px-3 py-2.5">
    <p className="ca-meta !text-[9px]">{label}</p>
    <p className="mt-1 truncate font-['Archivo',Inter,sans-serif] text-xl font-extrabold tabular-nums text-foreground">{value}</p>
    {note && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{note}</p>}
  </div>
);

/** Premium is not sold yet: what it will show here, and "Anmäl intresse" */
export const PremiumLock = ({ types }: { types: number }) => {
  const { signedIn, joined, join, busy, error } = usePremiumInterest();
  return (
    <div className="mt-4 rounded-2xl border border-[#bf5af2]/30 bg-[#bf5af2]/[0.06] p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#d8a6ff]">
        <Lock className="h-3 w-3" aria-hidden /> Premium, kommer snart
      </p>
      <p className="mt-2 text-sm leading-relaxed text-foreground">
        Se {types > 3 ? `alla ${types} typer av brott` : 'alla typer av brott'}, Polisens egna brottskoder (till exempel inbrott i villa eller i källare) och hur det
        utvecklas vecka för vecka.
      </p>
      <div className="mt-3">
        {!signedIn ? (
          <Link to={signupUrl('/prisplan#premium-kommer')} className="inline-flex h-10 items-center rounded-full bg-[#bf5af2] px-4 text-sm font-semibold text-white">
            Skapa konto och anmäl intresse
          </Link>
        ) : joined ? (
          <p className="inline-flex h-10 items-center gap-2 text-sm font-semibold text-[#30d158]" role="status">
            <Check className="h-4 w-4" aria-hidden /> Du står på listan. Vi hör av oss när Premium öppnar.
          </p>
        ) : (
          <button type="button" onClick={join} disabled={busy || joined === null}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#bf5af2] px-4 text-sm font-semibold text-white disabled:opacity-60">
            <Sparkles className="h-4 w-4" aria-hidden /> {busy ? 'Sparar…' : 'Anmäl intresse'}
          </button>
        )}
        {error && <p role="alert" className="mt-2 text-[13px] text-[#ff453a]">{error}</p>}
      </div>
    </div>
  );
};
