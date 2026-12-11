import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, ChevronDown, Lock, Zap } from 'lucide-react';
import { useProOffer } from '@/hooks/useProOffer';
import type { AreaGroup, AreaProfile, AreaSummary } from '@/lib/crimeAreas';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { allHeadings, monthBounds, UNCLEAR, type CategoryCount, type CategoryDetail, type CrimeHeading, type GroupVsRiket } from '@/lib/reportedCrimeSummary';
import { reportedRpcAll } from '@/lib/reportedCrimeRpc';
import { groupWord, type Insight } from '@/lib/reportedInsights';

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
    <p className={`mt-1 truncate font-['Archivo',Inter,sans-serif] font-extrabold tabular-nums text-foreground ${value.length > 6 ? 'text-[17px] leading-7' : 'text-xl'}`}>{value}</p>
    {note && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{note}</p>}
  </div>
);

/** Without Pro: that the municipality's reported crimes exist, with no numbers, and the way to Pro */
export const ProLock = ({ kommun, updated }: { kommun: string; updated?: string }) => {
  const offer = useProOffer();
  return (
    <div className="relative mt-3 overflow-hidden rounded-2xl border border-primary/30 bg-primary/[0.06] p-5">
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[hsl(var(--ca-red)/0.16)] blur-3xl" aria-hidden />
      <p className="relative flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
        <Lock className="h-3 w-3" aria-hidden /> Ingår i Pro
      </p>
      <p className="relative mt-2.5 font-['Archivo',Inter,sans-serif] text-xl font-extrabold leading-tight tracking-[-0.01em] text-foreground">
        Alla anmälda brott i {kommun}. Varenda en.
      </p>
      <p className="relative mt-2 text-sm leading-relaxed text-muted-foreground">
        Polisen berättar om en bråkdel. Här ser du allt som anmäls: vilka brott, var i {kommun} och hur kommunen står sig mot resten av Sverige.
      </p>
      {updated && <p className="relative mt-1.5 text-xs text-muted-foreground">Uppdateras varje månad. Senast med {updated}.</p>}
      <div className="relative mt-4">
        {offer.canBuy ? (
          <>
            <Link to="/prisplan" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_hsl(var(--ca-red)/0.7)] transition hover:bg-primary/90">
              <Zap className="h-4 w-4" aria-hidden /> {offer.cta}
            </Link>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">{offer.note}</p>
          </>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Zap className="h-4 w-4" aria-hidden /> Ingår i CrimeAlert Pro</p>
        )}
      </div>
    </div>
  );
};

/** "25 % mer", "som snittet", or for twice as much or more "3,1 gånger" */
export function diffText(diff: number): string {
  if (Math.abs(diff) < 0.1) return 'som snittet';
  if (diff >= 1) return `${(diff + 1).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} gånger snittet`;
  return `${Math.round(Math.abs(diff) * 100)} % ${diff > 0 ? 'mer' : 'mindre'}`;
}
const diffColor = (diff: number) => (Math.abs(diff) < 0.1 ? 'text-muted-foreground' : diff > 0 ? 'text-[#ff453a]' : 'text-[#30d158]');

/** Each group in a municipality, with its rate against the whole country */
/** Polisen's headings in one group, the largest first; "Otydligt" where the list does not say */
const HEADINGS_SHOWN = 8;
const CrimeHeadings = ({ category, headings, failed }: { category: string; headings: CrimeHeading[] | null; failed: boolean }) => {
  const [all, setAll] = useState(false);
  if (failed) return <p className="mt-2 text-[13px] text-muted-foreground">Rubrikerna gick inte att hämta just nu.</p>;
  if (!headings) return <div className="mt-2 h-16 animate-pulse rounded-xl bg-muted" aria-hidden />;
  if (!headings.length || headings.every((h) => h.crime === UNCLEAR)) {
    return <p className="mt-2 text-[13px] text-muted-foreground">Otydligt. Polisens lista säger inte vad det är för brott.</p>;
  }
  const shown = all ? headings : headings.slice(0, HEADINGS_SHOWN);
  return (
    <div className="mt-2 rounded-xl bg-muted/60 px-3 py-2.5">
      <p className="text-[12px] leading-snug text-muted-foreground">
        {category === 'Övrigt' ? 'Brott som inte hör till någon av de andra grupperna. Så här står de i Polisens lista:' : 'Så här står de i Polisens lista:'}
      </p>
      <ul className="mt-1.5 space-y-1">
        {shown.map((h) => (
          <li key={h.crime} className="flex gap-3 text-[13px] leading-snug">
            <span className={`flex-1 ${h.crime === UNCLEAR ? 'italic text-muted-foreground' : 'text-foreground'}`}>{h.crime}</span>
            <span className="font-mono tabular-nums text-foreground">{formatCount(h.reports)}</span>
          </li>
        ))}
      </ul>
      {headings.length > HEADINGS_SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[13px] font-semibold text-[#0a84ff] active:opacity-60">
          {all ? 'Visa färre' : `Visa alla ${headings.length} rubriker`}
        </button>
      )}
    </div>
  );
};

/** Polisen's headings for the groups, fetched the first time a group is opened */
export interface GroupHeadings { onOpen: () => void; byGroup: Record<string, CrimeHeading[]> | null; failed: boolean }

/** Every group against the country; with `headings`, a group opens to show Polisen's headings in it */
export const GroupsVsRiket = ({ groups, headings }: { groups: GroupVsRiket[]; headings?: GroupHeadings }) => {
  const max = groups[0]?.reports || 1;
  const [open, setOpen] = useState<string | null>(null);
  const row = (g: GroupVsRiket, opened: boolean) => (
    <>
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className="flex min-w-0 items-center gap-2 text-foreground">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color(g.category) }} aria-hidden />
          <span className="truncate">{g.category}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums text-foreground">
          {formatCount(g.reports)}
          {headings && <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${opened ? 'rotate-180' : ''}`} aria-hidden />}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${(g.reports / max) * 100}%`, background: color(g.category) }} />
      </div>
      {g.diff !== null && (
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          {decimal(g.perTenK)} per 10 000 inv., riket {decimal(g.riketPerTenK)}: <span className={diffColor(g.diff)}>{diffText(g.diff)}</span>
        </p>
      )}
    </>
  );
  return (
    <ul className="space-y-3">
      {groups.map((g) => {
        const opened = open === g.category;
        return (
          <li key={g.category}>
            {headings ? (
              <button
                type="button"
                aria-expanded={opened}
                className="block w-full text-left active:opacity-60"
                onClick={() => { setOpen(opened ? null : g.category); headings.onOpen(); }}
              >
                {row(g, opened)}
              </button>
            ) : row(g, false)}
            {headings && opened && (
              <CrimeHeadings key={g.category} category={g.category} headings={headings.byGroup ? headings.byGroup[g.category] ?? [] : null} failed={headings.failed} />
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** The areas with the most reports, with their commonest group */
export const AreaList = ({ areas, detail, openId = null }: { areas: AreaSummary[]; detail?: (area: AreaSummary) => ReactNode; openId?: string | null }) => {
  const [open, setOpen] = useState<string | null>(openId);
  // An area chosen from outside, such as the search, opens
  useEffect(() => { if (openId) setOpen(openId); }, [openId]);
  const row = (a: AreaSummary, i: number, opened: boolean) => (
    <span className="flex items-baseline gap-3 text-[14px]">
      <span className="w-5 shrink-0 text-right font-mono text-[12px] text-muted-foreground">{i + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-foreground">{a.name}</span>
        {a.top && <span className="block text-[12px] text-muted-foreground">Vanligast: {a.top.toLowerCase()}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1 self-center font-mono tabular-nums text-foreground">
        {formatCount(a.total)}
        {detail && <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${opened ? 'rotate-180' : ''}`} aria-hidden />}
      </span>
    </span>
  );
  return (
    <ol className="space-y-1.5">
      {areas.map((a, i) => {
        const opened = open === a.id;
        return (
          <li key={a.id} id={`omrade-${a.id}`} className="scroll-mt-24">
            {detail ? (
              <button type="button" aria-expanded={opened} className="block w-full py-0.5 text-left active:opacity-60" onClick={() => setOpen(opened ? null : a.id)}>
                {row(a, i, opened)}
              </button>
            ) : row(a, i, false)}
            {detail && opened && detail(a)}
          </li>
        );
      })}
    </ol>
  );
};

const list = (groups: AreaGroup[]) => groups.map((g) => groupWord(g.category)).join(', ');

interface AreaCrimeRow { deso: string; category: string; crime: string; reports: number }

/** Polisen's headings in one area, fetched the first time they are opened */
const AreaHeadings = ({ area, kommun, month }: { area: AreaProfile; kommun: string; month: string }) => {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AreaCrimeRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!open || rows || failed) return;
    let live = true;
    const [from, to] = monthBounds(month);
    reportedRpcAll<AreaCrimeRow>('reported_crime_area_crimes', { _kommun: kommun, _desos: area.desos, _from: from, _to: to }, ['deso', 'category', 'crime'])
      .then(({ data, error }) => { if (!live) return; if (error || !data) setFailed(true); else setRows(data); });
    return () => { live = false; };
  }, [open, rows, failed, area.desos, kommun, month]);
  const headings = rows ? allHeadings(rows) : null;
  const shown = headings && (all ? headings : headings.slice(0, HEADINGS_SHOWN));
  return (
    <div className="mt-3 border-t border-border pt-2.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left text-[14px] font-semibold text-[#0a84ff] active:opacity-60">
        Visa brottsrubriker i {area.name}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (failed ? <p className="mt-2 text-[13px] text-muted-foreground">Rubrikerna gick inte att hämta just nu.</p>
        : !shown ? <div className="mt-2 h-16 animate-pulse rounded-xl bg-muted" aria-hidden />
        : !shown.length || shown.every((h) => h.crime === UNCLEAR) ? <p className="mt-2 text-[13px] text-muted-foreground">Otydligt. Polisens lista säger inte vad det är för brott.</p>
        : (
          <>
            <p className="mt-2 text-[12px] text-muted-foreground">Så här står brotten i Polisens lista:</p>
            <ul className="mt-1.5 space-y-1">
              {shown.map((h) => (
                <li key={h.crime} className="flex items-baseline gap-2 text-[13px] leading-snug">
                  <span className="h-2 w-2 shrink-0 self-center rounded-full" style={{ background: color(h.category) }} aria-hidden />
                  <span className={`flex-1 ${h.crime === UNCLEAR ? 'italic text-muted-foreground' : 'text-foreground'}`}>{h.crime}</span>
                  <span className="font-mono tabular-nums text-foreground">{formatCount(h.reports)}</span>
                </li>
              ))}
            </ul>
            {headings!.length > HEADINGS_SHOWN && (
              <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[13px] font-semibold text-[#0a84ff] active:opacity-60">
                {all ? 'Visa färre' : `Visa alla ${headings!.length} rubriker`}
              </button>
            )}
          </>
        ))}
    </div>
  );
};

/** What is reported in one area, group by group, against the rest of the municipality, and Polisen's headings there */
export const AreaDetail = ({ area, kommun, month }: { area: AreaProfile; kommun: string; month: string }) => {
  const top = area.groups.find((g) => g.category !== 'Övrigt');
  const more = area.groups.filter((g) => g.standing === 'vanligare');
  const less = area.groups.filter((g) => g.standing === 'ovanligare');
  const max = Math.max(1, ...area.groups.map((g) => g.reports));
  return (
    <div className="mb-2 ml-8 mt-1.5 rounded-xl bg-muted/60 px-3 py-2.5">
      {top && (
        <p className="text-[14px] leading-snug text-foreground">
          Vanligast i {area.name} är {groupWord(top.category)}: {top.share} % av anmälningarna här, {top.restShare} % i resten av {kommun}.
        </p>
      )}
      {more.length > 0 && <p className="mt-1.5 text-[14px] leading-snug text-foreground">Vanligare här än i resten av {kommun}: {list(more)}.</p>}
      {less.length > 0 && <p className="mt-1.5 text-[14px] leading-snug text-foreground">Ovanligare här: {list(less)}.</p>}
      {!more.length && !less.length && (
        <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">Inget brott är tydligt vanligare här än i resten av {kommun}.</p>
      )}
      <ul className="mt-3 space-y-2.5">
        {area.groups.map((g) => (
          <li key={g.category}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-2 text-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(g.category) }} aria-hidden />
                <span className="truncate">{g.category}</span>
                {g.standing && (
                  <span className={`shrink-0 text-[11px] font-semibold ${g.standing === 'vanligare' ? 'text-[#ff9f0a]' : 'text-[#30d158]'}`}>
                    {g.standing === 'vanligare' ? 'Vanligare här' : 'Ovanligare här'}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-foreground">{formatCount(g.reports)}</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full" style={{ width: `${(g.reports / max) * 100}%`, background: color(g.category) }} />
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{g.share} % här, {g.restShare} % i resten av {kommun}</p>
          </li>
        ))}
      </ul>
      {area.total < 30 && <p className="mt-2.5 text-[12px] text-muted-foreground">Få anmälningar. En enda händelse kan ändra bilden.</p>}
      <AreaHeadings key={`${area.id}-${month}`} area={area} kommun={kommun} month={month} />
    </div>
  );
};

/** A row of pill buttons that scrolls sideways on a phone */
export const chipClass = (active: boolean) =>
  `shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition active:opacity-60 ${active ? 'bg-white text-black' : 'bg-[#2c2c2e] text-white'}`;

/** "Alla brott" and each group, the largest first */
export const CategoryChips = ({ groups, value, onChange }: { groups: string[]; value: string | null; onChange: (g: string | null) => void }) => (
  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Typ av brott">
    <button type="button" className={chipClass(value === null)} aria-pressed={value === null} onClick={() => onChange(null)}>Alla brott</button>
    {groups.map((g) => (
      <button key={g} type="button" className={chipClass(value === g)} aria-pressed={value === g} onClick={() => onChange(value === g ? null : g)}>{g}</button>
    ))}
  </div>
);

/** One finding: what, how large, the numbers, the months compared, how sure, and what it means */
export const InsightCard = ({ insight }: { insight: Insight }) => {
  const up = insight.direction === 'up';
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const tint = up ? '#ff453a' : '#30d158';
  return (
    <li className="rounded-xl bg-[#2c2c2e] p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[15px] font-semibold leading-snug text-foreground">{insight.title}</p>
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums" style={{ color: tint, background: `${tint}24` }}>
          <Icon className="h-3 w-3" strokeWidth={2.6} aria-hidden />{insight.size}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-foreground/90">{insight.numbers}</p>
      <p className="mt-1.5 text-[12px] text-muted-foreground">{insight.period} · Säkerhet: {insight.confidence}</p>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground">{insight.explanation}</p>
    </li>
  );
};
