import { useMemo, useEffect, useState, useRef } from 'react';
import Header from '@/components/Header';
import { useSEO } from '@/hooks/useSEO';

import PremiumGate from '@/components/PremiumGate';
import { AlertTriangle, MapPin, RefreshCw, Search, X, ChevronDown, House, TreePine, Sun, Moon, Car, type LucideIcon } from 'lucide-react';
import { usePoliceEvents } from '@/hooks/usePoliceEvents';
import { findAreas, loadAreaIndex, type AreaHit } from '@/lib/areaSearch';
import { useArchiveEvents } from '@/hooks/useArchiveEvents';
import type { Incident } from '@/data/mockIncidents';
import { useIsPremium } from '@/hooks/useIsPremium';
import ExportData from '@/components/ExportData';
import DangerRanking from '@/components/DangerRanking';
import { Link } from 'react-router-dom';
import { ChevronRight, LineChart, Map as MapIcon } from 'lucide-react';
import { isNativeApp } from '@/lib/native';
import NativeHistory from '@/native/NativeHistory';
import { Card, FAINT, MUTED } from '@/native/StatCard';
import { Segmented } from '@/native/ui';
import { cleanPoliceTitle } from '@/lib/feed';
import { eventPath } from '@/lib/share';
import { splitParentIds } from '@/lib/summaries';
import StatsTrends from '@/native/StatsTrends';
import AccountGate from '@/components/AccountGate';
import { TRENDS_GATE } from '@/lib/gateTexts';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { areaFilter } from '@/lib/areaFilter';
import { bySource, isReport, SOURCE_OPTIONS, useReportEvents, type SourceFilter } from '@/lib/reportEvents';
import { areaCounts, categoryOf, deepInsights, weekHourGrid } from '@/lib/deepInsights';
import { kommunRates, peerRates, perCapita, similarKommuner, textFacts } from '@/lib/deepCompare';
import { neighbourKommuner } from '@/lib/kommunPages';
import { areaNames } from '@/lib/placeEvents';
import { AreasCard, CompareCard, FocusChips, InsightsCard, TextFactsCard, WeekHeatmap } from '@/components/analysis/DeepCards';
import ReportedCrimesDeep from '@/components/reportedCrimes/ReportedCrimesDeep';

/** On wide screens the cards of a section flow into two columns of about the same height */
const BALANCED = 'lg:columns-2 lg:gap-x-6 [&>*]:break-inside-avoid';

/** Scrolls to a part of the page without changing the address */
const jumpTo = (e: React.MouseEvent<HTMLAnchorElement>) => {
  const id = e.currentTarget.getAttribute('href')?.slice(1);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  e.preventDefault();
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const JUMPS = [
  { href: '#trender', label: 'Trender' },
  { href: '#sverige', label: 'Sverige över tid' },
  { href: '#djupanalys', label: 'Djupanalys', strong: true },
];

/**
 * On the website, above the full analysis: the app's statistics, trends where you live and
 * Sweden over the years, one after the other, each in two even columns on wide screens (Pro sees
 * all the trends). Links at the top lead down, so the Djupanalys below is not missed.
 */
const Overview = () => (
  <section className="mx-auto max-w-7xl px-4 pt-6 md:px-6" aria-labelledby="oversikt-rubrik">
    <h1 id="oversikt-rubrik" className="text-xl font-bold text-foreground">Analys &amp; statistik</h1>
    <p className="mt-1 text-sm text-muted-foreground">Läget där du bor, hur brotten ändras och hur Sverige har förändrats sedan 2017.</p>
    <nav aria-label="På sidan" className="mt-4 flex flex-wrap gap-2">
      {JUMPS.map((j) => (
        <a
          key={j.href}
          href={j.href}
          onClick={jumpTo}
          className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition ${j.strong
            ? 'bg-primary text-primary-foreground hover:bg-[hsl(var(--primary)/0.85)]'
            : 'border border-[hsl(var(--ca-line-strong))] bg-card text-foreground hover:border-[hsl(var(--primary)/0.5)]'}`}
        >
          {j.label}{j.strong && <ChevronDown className="h-4 w-4" aria-hidden />}
        </a>
      ))}
    </nav>
    <div className="mt-4 grid gap-3 lg:grid-cols-2">
      <Link
        to="/brottsatlas"
        className="flex items-center gap-4 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-4 transition hover:border-[hsl(var(--primary)/0.5)]"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.15)] text-[hsl(var(--primary))]"><MapIcon className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-foreground">Brottsatlas</span>
          <span className="block text-sm text-muted-foreground">Sök en kommun och se vad som är vanligast där, eller välj ett brott och se var det är vanligast.</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
      <Link
        to="/anmalda-brott"
        className="flex items-center gap-4 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-4 transition hover:border-[hsl(var(--primary)/0.5)]"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.15)] text-[hsl(var(--primary))]"><LineChart className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-base font-semibold text-foreground">
            Alla anmälda brott
            <span className="rounded-full bg-[hsl(var(--primary)/0.15)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[hsl(var(--primary))]">Pro</span>
          </span>
          <span className="block text-sm text-muted-foreground">Varje brott som anmälts till Polisen i din kommun, månad för månad, med karta, trender och uträknade upptäckter.</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </div>
    <div id="trender" className="ca-dark ca-ios mt-5 scroll-mt-4 overflow-hidden rounded-3xl bg-black pb-6 text-white">
      <h2 className="px-5 pb-1 pt-5 text-[22px] font-bold tracking-tight">Trender</h2>
      <AccountGate {...TRENDS_GATE} peek={110}><div className={BALANCED}><StatsTrends /></div></AccountGate>
    </div>
    <div id="sverige" className="ca-dark ca-ios mt-5 scroll-mt-4 overflow-hidden rounded-3xl bg-black pb-6 text-white">
      <h2 className="px-5 pb-1 pt-5 text-[22px] font-bold tracking-tight">Sverige över tid</h2>
      <NativeHistory wide />
    </div>
    <a href="#djupanalys" onClick={jumpTo} className="mt-5 flex items-center gap-4 rounded-2xl border border-[hsl(var(--primary)/0.4)] bg-[hsl(var(--primary)/0.08)] p-4 transition hover:border-[hsl(var(--primary)/0.7)]">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ChevronDown className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-foreground">Djupanalys nedanför</span>
        <span className="block text-sm text-muted-foreground">Välj en kommun och se när det händer, risknivån och hur kommunen står sig mot Sverige.</span>
      </span>
    </a>
  </section>
);

/** Normalize "2026-02-18 22:03:10 +01:00" or "2026-02-19 7:45:12 +01:00" → valid Date */
const parseTime = (t: string): Date => {
  const parts = t.trim().split(/\s+/);
  // parts: ["2026-02-18", "22:03:10", "+01:00"] or ["2026-02-19", "7:45:12", "+01:00"]
  if (parts.length >= 3) {
    // Ensure time components are zero-padded (7:45:12 → 07:45:12)
    const timeParts = parts[1].split(':');
    const paddedTime = timeParts.map(p => p.padStart(2, '0')).join(':');
    return new Date(`${parts[0]}T${paddedTime}${parts[2]}`);
  }
  return new Date(t);
};

/** One number on Djupanalys: big, with what it is and a line on what it means */
const Figure = ({ value, label, note, tone }: { value: string | number; label: string; note: string; tone?: string }) => (
  <div className="rounded-xl bg-[#2c2c2e] px-3.5 py-3">
    <div className="text-[30px] font-bold leading-tight tabular-nums" style={tone ? { color: tone } : undefined}>{value}</div>
    <div className="text-[15px] font-semibold leading-snug text-white">{label}</div>
    <div className={`mt-0.5 text-[13px] leading-snug ${MUTED}`}>{note}</div>
  </div>
);

/** Riskindex in words, for those who don't read an index */
const riskWord = (index: number) => (index >= 50 ? { word: 'Högt', color: '#ff453a' } : index >= 25 ? { word: 'Medel', color: '#ff9f0a' } : { word: 'Lågt', color: '#30d158' });

/** Simple bars, the tallest at full height; the busiest one red, its label shown under it */
const Bars = ({ values, labels, every, unit }: { values: number[]; labels: string[]; every: number; unit: string }) => {
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return (
    <div>
      <div className="flex h-[130px] items-end gap-[3px]" role="img" aria-label={`Flest ${unit} ${labels[peak]}: ${values[peak]}`}>
        {values.map((v, i) => (
          <div key={labels[i]} className="group relative flex h-full flex-1 items-end">
            <div className="w-full rounded-t-[4px]" style={{ height: `${Math.max(v ? 3 : 0, (v / max) * 100)}%`, background: i === peak ? '#ff453a' : '#636366' }} />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-black px-2 py-1 text-[12px] text-white group-hover:block">
              {labels[i]}: {v} {unit}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {labels.map((l, i) => (
          <span key={l} className={`flex-1 text-center text-[11px] tabular-nums ${i === peak ? 'font-semibold text-white' : FAINT}`}>{i % every === 0 || i === peak ? l : ''}</span>
        ))}
      </div>
    </div>
  );
};

const TYPE_COLORS: Record<string, string> = {
  police: 'hsl(210, 100%, 56%)',
  fire: 'hsl(0, 100%, 62%)',
  ambulance: 'hsl(142, 70%, 45%)',
  traffic: 'hsl(25, 100%, 63%)',
  other: 'hsl(215, 15%, 55%)'
};

const TYPE_LABELS: Record<string, string> = {
  police: 'Polisinsats',
  fire: 'Brand',
  ambulance: 'Ambulans/Sjukvård',
  traffic: 'Trafikolycka',
  other: 'Övrigt'
};

type TimeRange = '24h' | '7d' | '30d' | '60d';
const TIME_RANGE_OPTIONS: {value: TimeRange;label: string;}[] = [
{ value: '24h', label: 'Idag' },
{ value: '7d', label: '7 dagar' },
{ value: '30d', label: '30 dagar' },
{ value: '60d', label: '60 dagar' }];
/** Days each range covers; today's is read from the live events. */
const RANGE_DAYS: Record<TimeRange, number> = { '24h': 1, '7d': 7, '30d': 30, '60d': 60 };


const MunicipalitySelector = ({ areas, selected, onSelect, onPickArea }: {areas: string[];selected: string | null;onSelect: (v: string | null) => void;onPickArea?: (area: AreaHit) => void;}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  // SCB's named areas, such as Fisksätra, loaded the first time someone types
  const [areaIndex, setAreaIndex] = useState<Awaited<ReturnType<typeof loadAreaIndex>> | null>(null);
  useEffect(() => {
    if (!onPickArea || areaIndex || search.trim().length < 2) return;
    let live = true;
    loadAreaIndex().then((a) => live && setAreaIndex(a)).catch(() => undefined);
    return () => { live = false; };
  }, [onPickArea, areaIndex, search]);
  const areaHits = onPickArea && areaIndex ? findAreas(areaIndex, search) : [];

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = areas.filter((a) => a.toLowerCase().includes(search.toLowerCase()));

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[15px] font-semibold text-black transition active:opacity-80">

        <MapPin className="h-4 w-4" aria-hidden />
        <span className="max-w-[180px] truncate">{selected ?? 'Hela Sverige'}</span>
        {selected ?
        <X className="h-4 w-4" aria-label="Visa hela Sverige" onClick={(e) => {e.stopPropagation();onSelect(null);setOpen(false);}} /> :

        <ChevronDown className="h-4 w-4" aria-hidden />
        }
      </button>
      {open &&
      <div className="absolute top-full mt-2 left-0 z-[99999] w-[calc(100vw-4rem)] sm:w-72 rounded-xl bg-[#2c2c2e] text-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
              <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={onPickArea ? 'Sök kommun, län eller område' : 'Sök kommun eller län'}
              className="w-full rounded-lg bg-[#1c1c1e] py-2.5 pl-9 pr-3 text-[16px] text-white placeholder:text-white/40 focus:outline-none" />

            </div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <button
            onClick={() => {onSelect(null);setOpen(false);setSearch('');}}
            className={`w-full px-4 py-3 text-left text-[16px] transition hover:bg-white/10 ${!selected ? 'font-semibold text-[#ff453a]' : 'text-white'}`}>

              Hela Sverige
            </button>
            {filtered.map((a) =>
          <button
            key={a}
            onClick={() => {onSelect(a);setOpen(false);setSearch('');}}
            className={`w-full px-4 py-3 text-left text-[16px] transition hover:bg-white/10 ${selected === a ? 'font-semibold text-[#ff453a]' : 'text-white'}`}>

                {a}
              </button>
          )}
            {areaHits.length > 0 &&
          <>
                <p className="border-t border-white/10 px-4 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-wide text-white/50">Områden</p>
                {areaHits.map((a) =>
            <button
              key={a.id}
              onClick={() => {onPickArea!(a);setOpen(false);setSearch('');}}
              className="flex w-full items-baseline justify-between gap-3 px-4 py-3 text-left text-[16px] text-white transition hover:bg-white/10">
                    <span className="min-w-0 truncate">{a.name}</span>
                    <span className="shrink-0 text-[13px] text-white/50">{a.kommun}</span>
                  </button>
            )}
              </>
          }
            {filtered.length === 0 && areaHits.length === 0 &&
          <p className="px-4 py-3 text-[15px] text-white/60">{onPickArea ? 'Ingen kommun eller inget område med det namnet' : 'Ingen kommun med det namnet'}</p>
          }
          </div>
        </div>
      }
    </div>);

};

const SEVERITY_COLOR = { danger: '#ff453a', warning: '#ff9f0a', info: '#0a84ff' } as const;

/** Events in the kommun's history shown before "Visa alla" */
const HISTORY_SHOWN = 6;

/** Events grouped by day for the latest list: "Idag", "Igår", "mån 24 nov" */
function latestByDay(list: Incident[], now = new Date()): { day: string; items: Incident[] }[] {
  const key = (d: Date) => d.toLocaleDateString('sv-SE');
  const today = key(now);
  const yesterday = key(new Date(now.getTime() - 86_400_000));
  const groups: { day: string; items: Incident[] }[] = [];
  for (const inc of list) {
    const t = parseTime(inc.time);
    const k = key(t);
    const day = k === today ? 'Idag' : k === yesterday ? 'Igår' : t.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(inc); else groups.push({ day, items: [inc] });
  }
  return groups;
}

/**
 * Analys on the website: the overview (trends, Sweden over time, links to Brottsatlas and Alla
 * anmälda brott), then for Pro the analysis of Polisen's events (risk, times, trends, each kommun
 * against Sverige). Alla anmälda brott is its own page (/anmalda-brott, under "Mer"): `reported`,
 * with only Polisen's lists of reported crimes. In the app this page is Statistik → Analys and
 * shows both.
 */
const Analysis = ({ reported = false }: { reported?: boolean }) => {
  useSEO(reported ? {
    title: 'Alla anmälda brott per kommun | CrimeAlert',
    description: 'Alla brott som anmälts till Polisen i din kommun, månad för månad, område för område och jämfört med resten av Sverige.',
    canonical: 'https://crimealert.se/anmalda-brott',
  } : {
    title: 'Brottsanalys & statistik — CrimeAlert',
    description: 'Analysera brottsstatistik och polishändelser i Sverige. Trender, farligaste områden och datadriven trygghetsanalys.',
    canonical: 'https://crimealert.se/analysis',
  });
  const { incidents: liveIncidents, loading: liveLoading, refetch, dataVersion, totalEverSeen, updatedAt: liveUpdatedAt } = usePoliceEvents();
  const { isPremium } = useIsPremium();
  // In the app this page is Statistik → Analys, next to the app's own trends; on the website it has them too
  const web = !isNativeApp();
  // The website shows the events on Analys and the reported crimes on their own page; the app both
  const showEvents = !web || !reported;
  const showReported = !web || reported;

  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  // A link can name the kommun: /anmalda-brott?kommun=Lund, from the municipality pages
  const [selectedArea, setSelectedArea] = useState<string | null>(() => {
    const wanted = new URLSearchParams(window.location.search).get('kommun');
    return wanted && SWEDISH_KOMMUNER.includes(wanted) ? wanted : null;
  });
  // The kommun's event history shows the latest first, the rest on request
  const [showAllHistory, setShowAllHistory] = useState(false);
  useEffect(() => setShowAllHistory(false), [selectedArea, timeRange]);
  // An area found by name in the search: its kommun is chosen and Djupanalys opens the area
  const [focusArea, setFocusArea] = useState<AreaHit | null>(null);

  // Fetch archive data for 7, 30 and 60 days (with pagination to bypass 1000-row limit)
  const archiveDays = timeRange === '24h' ? 0 : RANGE_DAYS[timeRange];
  const { incidents: archiveIncidents, loading: archiveLoading } = useArchiveEvents(archiveDays, timeRange !== '24h');

  // Medborgarrapporter count as events too; "Källa" shows Polisen's, the reports or both
  const [source, setSource] = useState<SourceFilter>('alla');
  const { reports } = useReportEvents(timeRange === '24h' ? 1 : RANGE_DAYS[timeRange]);

  // Use live data for 24h, archive data for the longer ranges
  const policeIncidents = timeRange === '24h' ? liveIncidents : archiveIncidents;
  const incidents = useMemo(() => bySource([...policeIncidents, ...reports], source), [policeIncidents, reports, source]);
  const loading = timeRange === '24h' ? liveLoading : archiveLoading;

  // Every kommun, whether or not something has happened there in the chosen period (an empty
  // list for "24 timmar" left out quiet places like Nacka), and the other areas the events name
  // ("Stockholms län")
  const availableAreas = useMemo(() => {
    const areas = new Set<string>(SWEDISH_KOMMUNER);
    [...liveIncidents, ...archiveIncidents].forEach((i) => {if (i.area) areas.add(i.area);});
    return Array.from(areas).sort((a, b) => a.localeCompare(b, 'sv'));
  }, [liveIncidents, archiveIncidents]);
  const inSelectedArea = useMemo(() => areaFilter(selectedArea), [selectedArea]);

  // Track when data loads or changes. Live data may come from another page's recent
  // fetch, so show when it was actually fetched.
  useEffect(() => {
    if (incidents.length > 0) {
      setLastUpdated(timeRange === '24h' && liveUpdatedAt ? new Date(liveUpdatedAt) : new Date());
    }
  }, [dataVersion, incidents.length, timeRange, liveUpdatedAt]);

  // The period's events in all of Sverige (time filtering already done by the data source), for
  // comparing a kommun with the rest; then the chosen area's; then, with a kind of crime in focus,
  // only that kind, which every card below then shows
  const periodIncidents = useMemo(() => {
    const isSummary = (i: Incident) =>
      (i.originalType || '').toLowerCase().includes('sammanfattning');

    // Lists and summaries that were split count by their parts (lib/summaries)
    const parents = splitParentIds(incidents);
    if (timeRange === '24h') {
      const now = new Date();
      const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      return incidents.filter((i) => {
        try {
          return parseTime(i.time) >= cutoff && !isSummary(i) && !parents.has(i.id);
        } catch {return false;}
      });
    }
    return incidents.filter((i) => !isSummary(i) && !parents.has(i.id));
  }, [incidents, timeRange]);
  const areaIncidents = useMemo(() => periodIncidents.filter(inSelectedArea), [periodIncidents, inSelectedArea]);

  // "Fokus": one kind of crime (Polisen's own kinds) at a time, the most common first
  const [focus, setFocus] = useState<string | null>(null);
  const focusOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of areaIncidents) { const c = categoryOf(i.originalType); if (c) counts.set(c, (counts.get(c) ?? 0) + 1); }
    return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv')).slice(0, 8).map(([name, count]) => ({ name, count }));
  }, [areaIncidents]);
  useEffect(() => { if (focus && !focusOptions.some((o) => o.name === focus)) setFocus(null); }, [focus, focusOptions]);
  const filteredIncidents = useMemo(
    () => (focus ? areaIncidents.filter((i) => categoryOf(i.originalType) === focus) : areaIncidents),
    [areaIncidents, focus],
  );

  const stats = useMemo(() => {
    if (!filteredIncidents.length) return null;

    const highRisk = filteredIncidents.filter((i) => i.risk === 'high').length;
    const mediumRisk = filteredIncidents.filter((i) => i.risk === 'medium').length;
    const riskIndex = Math.round((highRisk * 3 + mediumRisk * 1.5) / filteredIncidents.length * 33);

    const typeCounts: Record<string, number> = {};
    filteredIncidents.forEach((i) => {typeCounts[i.type] = (typeCounts[i.type] || 0) + 1;});
    const typeData = Object.entries(typeCounts).
    map(([name, value]) => ({ name: TYPE_LABELS[name] || name, value, color: TYPE_COLORS[name] || TYPE_COLORS.other })).
    sort((a, b) => b.value - a.value);

    const hourlyCounts = Array.from({ length: 24 }, () => 0);
    filteredIncidents.forEach((i) => {
      try {const h = parseTime(i.time).getHours();if (!isNaN(h)) hourlyCounts[h]++;} catch {/* skip unparsable time */}
    });
    const hourlyData = hourlyCounts.map((antal, i) => ({ timme: String(i).padStart(2, '0'), antal }));

    let peakHour = 0;
    hourlyCounts.forEach((c, i) => {if (c > hourlyCounts[peakHour]) peakHour = i;});

    const areaCounts: Record<string, number> = {};
    filteredIncidents.forEach((i) => {if (i.area) areaCounts[i.area] = (areaCounts[i.area] || 0) + 1;});

    // Trend data based on filtered incidents
    const dayCounts: Record<string, number> = {};
    const dayNames = ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'];
    filteredIncidents.forEach((i) => {
      try {const d = parseTime(i.time);dayCounts[d.toISOString().slice(0, 10)] = (dayCounts[d.toISOString().slice(0, 10)] || 0) + 1;} catch {/* skip unparsable time */}
    });
    const trendData = Object.entries(dayCounts).
    sort((a, b) => a[0].localeCompare(b[0])).
    map(([date, incidenter]) => {
      const d = new Date(date);
      return { dag: `${dayNames[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`, incidenter };
    });

    // Safety index based on filtered incidents
    const areaRisk: Record<string, {high: number;medium: number;low: number;total: number;}> = {};
    filteredIncidents.forEach((i) => {
      if (!i.area) return;
      if (!areaRisk[i.area]) areaRisk[i.area] = { high: 0, medium: 0, low: 0, total: 0 };
      areaRisk[i.area].total++;
      if (i.risk === 'high') areaRisk[i.area].high++;else
      if (i.risk === 'medium') areaRisk[i.area].medium++;else
      areaRisk[i.area].low++;
    });

    const maxWeight = Math.max(...Object.values(areaRisk).map((a) => a.high * 5 + a.medium * 2 + a.low), 1);
    const areaComparison = Object.entries(areaRisk).
    sort((a, b) => b[1].total - a[1].total).
    slice(0, 8).
    map(([område, { high, medium, low }]) => {
      const dangerScore = high * 5 + medium * 2 + low;
      const safetyIndex = Math.round(100 - dangerScore / maxWeight * 100);
      return { område, index: safetyIndex, total: high + medium + low, high };
    });

    // Seasonal warnings
    const seasonalWarnings: { icon: LucideIcon; title: string; message: string; severity: 'info' | 'warning' | 'danger' }[] = [];
    const now2 = new Date();
    const month = now2.getMonth();
    const policeCount = typeCounts['police'] || 0;
    const trafficCount = typeCounts['traffic'] || 0;
    const areaLabel = selectedArea || 'ditt område';

    if (month >= 9 && month <= 10 && policeCount > 3) {
      seasonalWarnings.push({
        icon: House, title: 'Höstlovssäsong – ökad inbrottsrisk',
        message: `Vi ser ${policeCount} polishändelser i ${areaLabel}. Statistiskt ökar bostadsinbrott inför och under höstlovet – tänk på att tända lampor och lås ordentligt.`,
        severity: 'warning',
      });
    }
    if (month === 11 || month === 0) {
      seasonalWarnings.push({
        icon: TreePine, title: 'Julperiod – stölder ökar',
        message: `Under december–januari ökar butiksstölder och paketbedrägerier i ${areaLabel}. Var extra vaksam med leveranser.`,
        severity: 'info',
      });
    }
    if (month >= 5 && month <= 7) {
      seasonalWarnings.push({
        icon: Sun, title: 'Sommar – fler inbrott i tomma hem',
        message: `Under semesterperioden ökar bostadsinbrott i ${areaLabel}. Använd tidur för belysning och be grannar hålla koll.`,
        severity: 'warning',
      });
    }
    const nightIncidents = [0,1,2,3,4].reduce((sum, h2) => sum + hourlyCounts[h2], 0);
    if (nightIncidents > filteredIncidents.length * 0.3 && filteredIncidents.length > 5) {
      seasonalWarnings.push({
        icon: Moon, title: 'Nattlig aktivitet ovanligt hög',
        message: `${Math.round(nightIncidents / filteredIncidents.length * 100)}% av händelserna i ${areaLabel} sker mellan kl. 00–05. Var extra försiktig under nattetid.`,
        severity: 'danger',
      });
    }
    if ((month >= 9 || month <= 2) && trafficCount > 3) {
      seasonalWarnings.push({
        icon: Car, title: 'Mörkerperiod – fler trafikolyckor',
        message: `${trafficCount} trafikhändelser i ${areaLabel}. Under mörka månader ökar risken – kör försiktigt och använd reflexer.`,
        severity: 'info',
      });
    }
    if (highRisk > 2 && highRisk / filteredIncidents.length > 0.2) {
      seasonalWarnings.push({
        icon: AlertTriangle, title: 'Ovanligt många allvarliga händelser',
        message: `${highRisk} högrisk-händelser av totalt ${filteredIncidents.length} i ${areaLabel}. Var uppmärksam och följ polisens uppmaningar.`,
        severity: 'danger',
      });
    }

    return { riskIndex, typeData, hourlyData, peakHour, trendData, areaComparison, highRisk, total: filteredIncidents.length, seasonalWarnings };
  }, [filteredIncidents, selectedArea]);

  // Djupanalys' own reading of the events: sentences, the week as a grid, the areas of a kommun
  const insightEvents = useMemo(
    () => filteredIncidents.map((i) => ({ at: parseTime(i.time).getTime(), category: categoryOf(i.originalType) })).filter((e) => Number.isFinite(e.at)),
    [filteredIncidents],
  );
  const weekGrid = useMemo(() => weekHourGrid(insightEvents), [insightEvents]);
  const areaKommun = selectedArea && SWEDISH_KOMMUNER.includes(selectedArea) ? selectedArea : null;
  const [areas, setAreas] = useState<ReturnType<typeof areaCounts> | null>(null);
  useEffect(() => {
    if (!areaKommun || !filteredIncidents.length) { setAreas(null); return; }
    let live = true;
    // In the worker that knows the districts (lib/placeEvents), so the page stays smooth
    areaNames(filteredIncidents.map((i) => ({ ...i, description: i.description ?? '' })), areaKommun)
      .then((names) => { if (live) setAreas(names ? areaCounts(names, filteredIncidents.map((i) => categoryOf(i.originalType))) : null); })
      .catch(() => { if (live) setAreas(null); });
    return () => { live = false; };
  }, [filteredIncidents, areaKommun]);
  const insights = useMemo(() => {
    const top = areas?.areas[0];
    const known = areas ? areas.areas.reduce((sum, a) => sum + a.count, 0) : 0;
    return deepInsights({ events: insightEvents, days: RANGE_DAYS[timeRange], topArea: top ? { name: top.name, count: top.count, known } : null });
  }, [insightEvents, timeRange, areas]);

  // Against Sverige per inhabitant (a kommun), and what the descriptions say (lib/deepCompare)
  const compareEvents = useMemo(
    () => periodIncidents.map((i) => ({ area: i.area, category: categoryOf(i.originalType), description: i.description })),
    [periodIncidents],
  );
  const rates = useMemo(() => kommunRates(compareEvents, focus), [compareEvents, focus]);
  const comparison = useMemo(() => (areaKommun ? perCapita(compareEvents, areaKommun, focus, undefined, rates) : null), [compareEvents, areaKommun, focus, rates]);
  // Against other kommuner: its neighbours, kommuner of its size, and any the user adds
  const [addedPeers, setAddedPeers] = useState<string[]>([]);
  useEffect(() => setAddedPeers([]), [areaKommun]);
  const peers = useMemo(
    () => (areaKommun ? peerRates(areaKommun, neighbourKommuner(areaKommun, 4), similarKommuner(areaKommun, 3), addedPeers, rates) : []),
    [areaKommun, addedPeers, rates],
  );
  const kindComparisons = useMemo(
    () => (areaKommun && !focus
      ? focusOptions.slice(0, 4).map((o) => ({ name: o.name, value: perCapita(compareEvents, areaKommun, o.name) })).filter((c): c is { name: string; value: NonNullable<ReturnType<typeof perCapita>> } => !!c.value)
      : []),
    [compareEvents, areaKommun, focus, focusOptions],
  );
  const facts = useMemo(() => textFacts(
    filteredIncidents.map((i) => i.description ?? ''),
    selectedArea ? compareEvents.filter((e) => !focus || e.category === focus).map((e) => e.description ?? '') : null,
  ), [filteredIncidents, compareEvents, selectedArea, focus]);

  const place = selectedArea ?? 'Hela Sverige';
  const periodWord = timeRange === '24h' ? 'idag' : `${RANGE_DAYS[timeRange]} dagar`;

  return (
    <div className="h-screen flex flex-col bg-background">
      <Header />
      <div className={web ? 'flex-1 overflow-y-auto' : 'contents'}>
      {web && !reported && <Overview />}
      {!isPremium ? (web && !reported ?
      <div id="djupanalys" className="scroll-mt-4"><PremiumGate
        kicker="Djupanalys · Pro"
        title="Vad som händer där du bor, på djupet."
        description="Polisens händelser i din kommun, räknade och jämförda: när det händer, vad som ökar och hur kommunen står sig mot resten av Sverige."
        points={[
          'Risknivå och mest aktiva tider',
          'Dag för dag och vecka för vecka',
          'Din kommun jämförd med Sverige',
          'Export till PDF och CSV',
        ]}
        free={{ to: '/statistik', label: 'Se brottsutvecklingen i hela Sverige gratis' }} /></div> :
      <PremiumGate
        kicker="Alla anmälda brott · Pro"
        title="Alla anmälda brott. Varenda en."
        description="Polisen berättar om en bråkdel av det som händer. Här ser du allt som anmäls i din kommun, månad för månad."
        points={[
          'Vilka brott som anmäls, jämfört med riket',
          'Var i kommunen det händer, område för område',
          'Din kommun mot alla andra, per invånare',
          'Upptäckter och slutsatser, uträknade åt dig',
        ]}
        free={{ to: '/statistik', label: 'Se brottsutvecklingen i hela Sverige gratis' }} />) :


      <section className={web ? 'mx-auto max-w-7xl px-4 pb-10 pt-5 md:px-6' : 'flex-1 overflow-y-auto pb-10'} aria-labelledby="djupanalys">
        <div className="ca-dark ca-ios rounded-3xl bg-black pb-8 pt-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5">
            <div>
              {reported && web
                ? <h1 id="djupanalys" className="text-[22px] font-bold tracking-tight">Alla anmälda brott</h1>
                : <h2 id="djupanalys" className="scroll-mt-6 text-[22px] font-bold tracking-tight">{web ? 'Djupanalys' : 'Analys'}</h2>}
              <p className={`mt-0.5 text-[13px] ${MUTED}`}>
                {showEvents
                  ? `${filteredIncidents.length} händelser · uppdaterad kl ${lastUpdated.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Alla brott som anmälts till Polisen, månad för månad. Inte bara de händelser Polisen berättar om.'}
              </p>
            </div>
            {showEvents && <button onClick={() => {refetch();setLastUpdated(new Date());}} disabled={loading} aria-label="Uppdatera" className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1c1c1e] text-white transition active:opacity-60 disabled:opacity-50">
              <RefreshCw className={`h-[18px] w-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>}
          </div>

          <div className="mt-4 px-4">
            <MunicipalitySelector
              areas={availableAreas}
              selected={selectedArea}
              onSelect={(a) => {setFocusArea(null);setSelectedArea(a);}}
              onPickArea={(a) => {setFocusArea(a);setSelectedArea(a.kommun);}} />
          </div>
          {showEvents && <>
          <div className="mt-3 max-w-md">
            <Segmented<TimeRange> options={TIME_RANGE_OPTIONS} value={timeRange} onChange={setTimeRange} />
            <div className="mt-2"><Segmented<SourceFilter> options={SOURCE_OPTIONS} value={source} onChange={setSource} /></div>
          </div>
          {focusOptions.length > 1 && <FocusChips options={focusOptions} value={focus} onChange={setFocus} />}

          {loading && !incidents.length ? (
            <div className="mx-4 mt-6 space-y-4" aria-label="Hämtar händelser">
              {[150, 200, 200].map((h, i) => <div key={i} className="animate-pulse rounded-2xl bg-[#1c1c1e]" style={{ height: h }} />)}
            </div>
          ) : !stats ? (
            <Card><p className={`text-[15px] ${MUTED}`}>Inga händelser {selectedArea ? `i ${selectedArea} ` : ''}{timeRange === '24h' ? 'idag än' : 'under perioden'}.</p></Card>
          ) : (
            <>
              <InsightsCard insights={insights} place={focus ? `${focus} · ${place}` : place} />
              <div className={BALANCED}>
                <Card title={`${place} · ${periodWord}`}>
                  <div className="grid grid-cols-2 gap-3">
                    <Figure value={stats.total} label="Händelser" note={timeRange === '24h' ? 'sedan midnatt' : `senaste ${RANGE_DAYS[timeRange]} dagarna`} />
                    <Figure
                      value={stats.highRisk}
                      label="Allvarliga"
                      note={stats.total ? `${Math.round(stats.highRisk / stats.total * 100)} % av alla` : '–'}
                      tone={stats.highRisk > 0 ? '#ff453a' : undefined}
                    />
                    <Figure value={`kl ${String(stats.peakHour).padStart(2, '0')}`} label="Mest händer" note={`${stats.hourlyData[stats.peakHour].antal} händelser den timmen`} />
                    <Figure value={riskWord(stats.riskIndex).word} label="Risknivå" note={`Index ${stats.riskIndex} av 100`} tone={riskWord(stats.riskIndex).color} />
                  </div>
                </Card>

                <Card title="Vad händer" footer="Polisens egen indelning av händelserna.">
                  <ul className="space-y-3">
                    {stats.typeData.map((t) => (
                      <li key={t.name}>
                        <div className="flex items-baseline justify-between gap-3 text-[15px]">
                          <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} aria-hidden />{t.name}</span>
                          <span className="tabular-nums"><b className="font-semibold">{t.value}</b> <span className={MUTED}>· {Math.round(t.value / stats.total * 100)} %</span></span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#2c2c2e]">
                          <div className="h-full rounded-full" style={{ width: `${(t.value / stats.typeData[0].value) * 100}%`, background: t.color }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>

                <TextFactsCard facts={facts} place={place} kind={focus} />

                <Card title="När på dygnet" footer={`Flest händelser kl ${String(stats.peakHour).padStart(2, '0')}. Peka på en stapel för antalet.`}>
                  <Bars values={stats.hourlyData.map((h) => h.antal)} labels={stats.hourlyData.map((h) => h.timme)} every={6} unit="händelser" />
                </Card>

                {timeRange !== '24h' && insightEvents.length >= 10 && <WeekHeatmap grid={weekGrid} />}

                {timeRange !== '24h' && stats.trendData.length > 1 && (
                  <Card title="Dag för dag">
                    <Bars values={stats.trendData.map((d) => d.incidenter)} labels={stats.trendData.map((d) => d.dag)} every={Math.max(1, Math.ceil(stats.trendData.length / 5))} unit="händelser" />
                  </Card>
                )}

                {areaKommun && comparison && (
                  <CompareCard
                    kommun={areaKommun}
                    kind={focus}
                    main={comparison}
                    kinds={kindComparisons}
                    onPick={setFocus}
                    peers={peers}
                    onAddPeer={(k) => setAddedPeers((list) => (list.includes(k) || k === areaKommun ? list : [...list, k].slice(-3)))}
                    onRemovePeer={(k) => setAddedPeers((list) => list.filter((x) => x !== k))}
                  />
                )}

                <DangerRanking
                  incidents={filteredIncidents}
                  periodLabel={`${periodWord}${selectedArea ? ` i ${selectedArea}` : ''}`}
                />

                {areaKommun && areas && <AreasCard kommun={areaKommun} areas={areas.areas} unknown={areas.unknown} />}

                {stats.seasonalWarnings.length > 0 && (
                  <Card title="Att tänka på">
                    <ul className="space-y-4">
                      {stats.seasonalWarnings.map((w) => (
                        <li key={w.title} className="flex gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `${SEVERITY_COLOR[w.severity]}26`, color: SEVERITY_COLOR[w.severity] }} aria-hidden>
                            <w.icon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[15px] font-semibold leading-snug">{w.title}</span>
                            <span className={`mt-0.5 block text-[14px] leading-snug ${MUTED}`}>{w.message}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}

                {selectedArea && filteredIncidents.length > 0 && (
                  <Card title={`Senaste i ${selectedArea}`} footer={`${filteredIncidents.length} händelser ${timeRange === '24h' ? 'idag' : `de senaste ${RANGE_DAYS[timeRange]} dagarna`}.`}>
                    {/* By day, newest first: the kind and the time; the kommun is already in the title */}
                    <div className="-my-1 space-y-3">
                      {latestByDay(showAllHistory ? filteredIncidents : filteredIncidents.slice(0, HISTORY_SHOWN)).map(({ day, items }) => (
                        <div key={day}>
                          <p className={`mb-0.5 text-[12px] font-semibold uppercase tracking-[0.04em] ${MUTED}`}>{day}</p>
                          <ul>
                            {items.map((inc) => {
                              const t = parseTime(inc.time);
                              const what = isReport(inc)
                                ? `${inc.originalType} · rapport`
                                : cleanPoliceTitle(inc.title).replace(new RegExp(`,\\s*${(selectedArea ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '');
                              return (
                                <li key={inc.id} className="border-b border-[rgba(84,84,88,0.65)] last:border-0">
                                  <Link to={eventPath(inc.id)} className="flex items-center gap-3 py-2 active:opacity-60">
                                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TYPE_COLORS[inc.type] || TYPE_COLORS.other }} aria-hidden />
                                    <span className="min-w-0 flex-1 truncate text-[15px]">
                                      {what}
                                      {inc.risk === 'high' && <span className="text-[#ff453a]"> · Allvarlig</span>}
                                    </span>
                                    <span className={`shrink-0 text-[13px] tabular-nums ${MUTED}`}>{t.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}</span>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                    {filteredIncidents.length > HISTORY_SHOWN && (
                      <button type="button" onClick={() => setShowAllHistory((v) => !v)} className="mt-2 h-11 w-full rounded-xl bg-[#2c2c2e] text-[16px] font-semibold text-[#0a84ff] active:opacity-60">
                        {showAllHistory ? 'Visa färre' : `Visa alla ${filteredIncidents.length} händelser`}
                      </button>
                    )}
                  </Card>
                )}
              </div>
            </>
          )}
          </>}

          {showReported && <ReportedCrimesDeep kommun={areaKommun} onSelectKommun={(k) => {setFocusArea(null);setSelectedArea(k);}} focusArea={focusArea?.kommun === areaKommun ? focusArea : null} />}

          {/* Last on the page, closed, so it does not get in the way */}
          {showEvents && (
            <div className="mx-4 mt-6">
              <ExportData liveIncidents={liveIncidents} selectedArea={selectedArea} />
            </div>
          )}

          <p className={`mx-6 mt-6 text-center text-[12px] leading-snug ${FAINT}`}>
            {showEvents ? 'Källa: Polisens händelser på polisen.se. ' : 'Källa: Polisens listor över anmälda brott. '}Inga personuppgifter visas.
          </p>
        </div>
      </section>
      }
      </div>
    </div>);

};

export default Analysis;