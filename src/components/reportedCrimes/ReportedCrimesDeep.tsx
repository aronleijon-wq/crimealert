import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Card, MUTED } from '@/native/StatCard';
import { useMonthKommuner, useReportedMonths } from '@/hooks/useReportedCrimes';
import { monthLabel } from '@/lib/monthlyReport';
import {
  baselineFor, changeOver, countryTotals, dayRange, isWholeMonth, monthKey, perTenThousand, SWEDEN_POPULATION,
  type Baseline, type KommunMonthRow, type MonthInfo,
} from '@/lib/reportedCrimeSummary';
import { countryConclusions, kommunConclusions } from '@/lib/reportedConclusions';
import { findInsights, kommunInsights, kommunProfile, type Insight, type KommunProfile } from '@/lib/reportedInsights';
import CompareKommuner from './CompareKommuner';
import KommunMap from './KommunMap';
import ConclusionsView from './ConclusionsView';
import KommunMonth from './KommunMonth';
import KommunProfileView from './KommunProfileView';
import KommunRanking from './KommunRanking';
import ReportedTrends from './ReportedTrends';
import { Box, CategoryBars, CategoryChips, chipClass, decimal, formatCount, InsightCard, signed } from './ReportedCrimeParts';

const MONTHS_SHOWN = 6;
const TABS = [
  { value: 'oversikt', label: 'Översikt' },
  { value: 'upptackter', label: 'Upptäckter' },
  { value: 'trender', label: 'Trender' },
  { value: 'kommuner', label: 'Kommuner' },
  { value: 'jamfor', label: 'Jämför' },
] as const;
type Tab = (typeof TABS)[number]['value'];
const SOURCE = 'Källa: Polisens listor över anmälda brott. Förlustanmälningar och liknande räknas inte.';

const Loading = () => <div className="h-40 animate-pulse rounded-xl bg-muted" aria-hidden />;
const Failed = () => <p className="text-sm text-muted-foreground">Siffrorna gick inte att hämta just nu. Försök igen om en stund.</p>;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The groups in the country, the largest first, "Övrigt" left out */
const groupsOf = (rows: KommunMonthRow[]) =>
  Object.entries(countryTotals(rows).groups).filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1]).map(([g]) => g);

/** The whole country in one month: in all, per inhabitant, the change, and the commonest crimes */
const CountryMonth = ({ rows, base }: { rows: KommunMonthRow[]; base: Baseline | null }) => {
  const totals = countryTotals(rows);
  const before = base ? rows.reduce((n, r) => n + (base.kind === 'year' ? r.last_year : r.previous), 0) : 0;
  const categories = Object.entries(totals.groups).map(([category, reports]) => ({ category, reports }))
    .sort((a, b) => Number(a.category === 'Övrigt') - Number(b.category === 'Övrigt') || b.reports - a.reports);
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <Box label="Anmälningar" value={formatCount(totals.total)} note="I hela landet" />
        <Box label="Per 10 000 inv." value={decimal(perTenThousand(totals.total, SWEDEN_POPULATION))} note="Riket" />
        <Box
          label={base?.kind === 'year' ? 'Mot året innan' : 'Mot månaden innan'}
          value={signed(base ? changeOver(totals.total, before, base.dayRatio) : null)}
          note={base ? `${formatCount(before)} i ${monthLabel(base.month).slice(0, 3)}` : 'När båda är hela'}
        />
      </div>
      <h3 className="ca-meta mt-5 !text-[10px]">Vanligast i riket</h3>
      <div className="mt-2"><CategoryBars categories={categories} /></div>
    </div>
  );
};

const INSIGHT_GROUPS: { group: Insight['group']; title: string }[] = [
  { group: 'riket', title: 'I hela landet' },
  { group: 'förändring', title: 'Kommuner som ändrats mest' },
  { group: 'nivå', title: 'Kommuner med mycket av ett brott' },
];

const Heading = ({ children }: { children: ReactNode }) => <h3 className="ca-meta mt-7 !text-[10px]">{children}</h3>;

/**
 * Every finding under its heading: for a kommun crime by crime against the country and then what
 * changed, for the whole country what changed and where
 */
const Discoveries = ({ insights, base, kommun, profile }: { insights: Insight[]; base: Baseline | null; kommun: string | null; profile: KommunProfile | null }) => {
  const changes = insights.filter((i) => i.group === 'förändring');
  return (
    <>
      {kommun && profile && (
        <>
          <Heading>Brott för brott mot riket</Heading>
          <div className="mt-2"><KommunProfileView profile={profile} kommun={kommun} /></div>
        </>
      )}
      {kommun && (
        <>
          <Heading>Förändringar</Heading>
          {changes.length
            ? <ul className="mt-2 space-y-2">{changes.map((i) => <InsightCard key={i.id} insight={i} />)}</ul>
            : <p className="mt-2 text-[14px] text-muted-foreground">{base ? 'Inget har ändrats tydligt jämfört med ' + monthLabel(base.month) + '.' : 'Förändringar visas när det finns två hela månader att jämföra.'}</p>}
        </>
      )}
      {!kommun && INSIGHT_GROUPS.map(({ group, title }) => {
        const list = insights.filter((i) => i.group === group);
        return list.length ? (
          <div key={group}>
            <Heading>{title}</Heading>
            <ul className="mt-2 space-y-2">{list.map((i) => <InsightCard key={i.id} insight={i} />)}</ul>
          </div>
        ) : null;
      })}
      {!kommun && !insights.length && <p className="mt-5 text-[14px] text-muted-foreground">Inget sticker ut tydligt den här månaden.</p>}
    </>
  );
};

/**
 * Djupanalys (Pro): every crime reported to Polisen, month by month, from Polisen's lists, in five
 * tabs: the chosen municipality (or the whole country when none is chosen at the top), what stands
 * out there, its trends, the municipalities on a map and ranked, and two or three side by side.
 * Shows nothing until a month is uploaded.
 */
const ReportedCrimesDeep = ({ kommun, onSelectKommun, focusArea = null }: { kommun: string | null; onSelectKommun: (kommun: string) => void; focusArea?: { id: string; name: string } | null }) => {
  const months = useReportedMonths();
  const [picked, setPicked] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('oversikt');
  // An area chosen in the search is shown under Översikt
  useEffect(() => { if (focusArea) setTab('oversikt'); }, [focusArea]);
  const [category, setCategory] = useState<string | null>(null);
  const month = months?.length ? (picked && months.some((m) => monthKey(m) === picked) ? picked : monthKey(months[0])) : null;
  const { rows, failed } = useMonthKommuner(month, true);
  const base = useMemo(() => (month && months ? baselineFor(month, months) : null), [month, months]);
  // A chosen kommun is all that is shown of it: its own findings, not the country's
  const insights = useMemo(
    () => (rows && month ? (kommun ? kommunInsights(rows, kommun, month, base) : findInsights(rows, month, base)) : []),
    [rows, month, base, kommun],
  );
  const profile = useMemo(() => (rows && kommun ? kommunProfile(rows, kommun) : null), [rows, kommun]);
  const info = months?.find((m) => monthKey(m) === month);
  const conclusions = useMemo(
    () => (rows && month ? (kommun ? kommunConclusions(rows, kommun, month, info, base) : countryConclusions(rows, month, info, base)) : null),
    [rows, month, info, base, kommun],
  );

  if (!months?.length || !month || !info) return null;
  const partial = isWholeMonth(info) ? undefined : `Månaden är inte komplett: anmälningar registrerade ${dayRange(info.first_day, info.last_day)}.`;
  const pickKommun = (k: string) => onSelectKommun(k);

  return (
    <section className="mt-10" aria-labelledby="anmalda-brott">
      <div className="px-5">
        <h2 id="anmalda-brott" className="text-[22px] font-bold tracking-tight">Alla anmälda brott</h2>
        <p className={`mt-0.5 text-[13px] ${MUTED}`}>
          Varje brott som anmälts till Polisen, inte bara de händelser Polisen berättar om. Uppdateras en gång i månaden.
          Anmälda brott är inte alla brott som begås: fler anmälningar kan också betyda att fler anmäler.
        </p>
      </div>
      <div role="tablist" aria-label="Del av analysen" className="mx-4 mt-3 flex rounded-[9px] bg-[rgba(118,118,128,0.24)] p-[2px]">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={t.value === tab}
            onClick={() => setTab(t.value)}
            className={`min-w-0 flex-1 truncate rounded-[7px] px-0.5 py-[6px] text-[12px] font-semibold transition sm:text-[13px] ${t.value === tab ? 'bg-[#636366] text-white shadow' : 'text-white/90'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab !== 'trender' && (
        <div className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Månad">
          {months.slice(0, MONTHS_SHOWN).map((m) => (
            <button key={m.month} type="button" className={chipClass(monthKey(m) === month)} aria-pressed={monthKey(m) === month} onClick={() => setPicked(monthKey(m))}>
              {capital(monthLabel(monthKey(m)))}
            </button>
          ))}
        </div>
      )}

      <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label}>
        {tab === 'oversikt' && (kommun ? (
          <Card title={`${kommun} · ${monthLabel(month)}`} footer={partial ? `${partial} ${SOURCE}` : SOURCE}>
            <KommunMonth kommun={kommun} month={month} months={months} focusArea={focusArea} />
          </Card>
        ) : (
          <div className="lg:grid lg:grid-cols-2 lg:gap-x-2">
            <Card title={`Hela Sverige · ${monthLabel(month)}`} footer={partial}>
              {failed ? <Failed /> : rows ? <CountryMonth rows={rows} base={base} /> : <Loading />}
              <p className={`mt-4 text-[13px] ${MUTED}`}>Välj en kommun överst för att bara se den.</p>
            </Card>
            {insights.length > 0 && (
              <Card title="Viktigaste upptäckterna">
                <ul className="space-y-2">{insights.slice(0, 3).map((i) => <InsightCard key={i.id} insight={i} />)}</ul>
                {insights.length > 3 && (
                  <button type="button" onClick={() => setTab('upptackter')} className="mt-3 h-11 w-full rounded-xl bg-[#2c2c2e] text-[15px] font-semibold text-[#0a84ff] active:opacity-60">
                    Visa alla {insights.length} upptäckter
                  </button>
                )}
              </Card>
            )}
          </div>
        ))}

        {tab === 'upptackter' && (
          <Card
            title={`Upptäckter · ${kommun ?? 'Hela Sverige'} · ${monthLabel(month)}`}
            footer={`Uträknat ur Polisens siffror, inte gissat. En skillnad kallas tydlig när den är för stor för att vara slump. Säkerhet hög: slumpen ger nästan aldrig en så stor skillnad. Medel: tydlig, men en liten del kan vara slump. Förändringar räknas per dag. ${partial ? `${partial} ` : ''}${SOURCE}`}
          >
            {failed ? <Failed /> : !rows ? <Loading /> : conclusions ? (
              <ConclusionsView conclusions={conclusions}>
                <Discoveries insights={insights} base={base} kommun={kommun} profile={profile} />
              </ConclusionsView>
            ) : <p className={`text-[15px] ${MUTED}`}>Inga anmälda brott i {kommun} i {monthLabel(month)}.</p>}
          </Card>
        )}

        {tab === 'trender' && (
          <Card title={`Trender · ${kommun ?? 'Hela Sverige'}`} footer={SOURCE}>
            <ReportedTrends key={kommun ?? ''} kommun={kommun} months={months} />
          </Card>
        )}

        {tab === 'kommuner' && (
          <>
            <div className="mx-4 mt-6">
              {rows && <CategoryChips groups={groupsOf(rows)} value={category} onChange={setCategory} />}
            </div>
            <div className="lg:grid lg:grid-cols-2 lg:gap-x-2">
              <Card title={`Karta · ${category ?? 'Alla brott'}`} footer={partial}>
                {failed ? <Failed /> : rows ? <KommunMap rows={rows} category={category} selected={kommun} onSelect={pickKommun} /> : <Loading />}
                {kommun && (
                  <button type="button" onClick={() => setTab('oversikt')} className="mt-3 h-11 w-full rounded-xl bg-[#2c2c2e] text-[15px] font-semibold text-[#0a84ff] active:opacity-60">
                    Visa {kommun} i översikten
                  </button>
                )}
              </Card>
              <Card title="Kommunerna jämförda" footer={SOURCE}>
                <KommunRanking month={month} months={months} category={category} selected={kommun} onSelect={pickKommun} />
              </Card>
            </div>
          </>
        )}

        {tab === 'jamfor' && (
          <Card title={`Jämför kommuner · ${monthLabel(month)}`} footer={SOURCE}>
            <CompareKommuner key={kommun ?? ''} month={month} months={months} kommun={kommun} />
          </Card>
        )}
      </div>
    </section>
  );
};

export default ReportedCrimesDeep;
