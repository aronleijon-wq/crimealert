// The overview at the top of the admin dashboard: the last day, who uses CrimeAlert, how many come
// back, the way from a visit to paying, and where visitors come from. Plain cards in the site's own
// colours, light and dark; every number also stands as text, so nothing depends on colour.
import { change, funnelSteps, share, sourceName, stickiness, type Pulse } from '@/lib/commandCenter';

const nf = new Intl.NumberFormat('sv-SE');
const n = (v: number | null | undefined) => (v === null || v === undefined ? '–' : nf.format(v));
const p = (v: number | null) => (v === null ? '–' : `${v.toLocaleString('sv-SE')} %`);

const Box = ({ title, children, className = '' }: { title?: string; children: React.ReactNode; className?: string }) => (
  <div className={`rounded-lg border border-border bg-card p-4 ${className}`}>
    {title && <h3 className="mb-3 text-sm font-medium text-muted-foreground">{title}</h3>}
    {children}
  </div>
);

const Stat = ({ label, value, sub }: { label: string; value: number | null; sub?: string }) => (
  <div className="rounded-lg border border-border bg-card px-3 py-2.5">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-2xl font-semibold tabular-nums">{n(value)}</p>
    {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
  </div>
);

/** "17 dec." for the first day people were counted */
const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });

const Bar = ({ width }: { width: number }) => (
  <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${width}%` }} /></div>
);

/** How many of a group of new accounts came back */
const Return = ({ label, part, whole, hint }: { label: string; part: number; whole: number; hint: string }) => {
  const v = share(part, whole);
  return (
    <Box>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{v === null ? '–' : `${Math.round(v)} %`}</p>
      </div>
      <div className="mt-2"><Bar width={Math.min(100, Math.round(v ?? 0))} /></div>
      <p className="mt-2 text-sm">{n(part)} av {n(whole)} kom tillbaka</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </Box>
  );
};

const CommandCenter = ({ pulse, generatedAt }: { pulse: Pulse; generatedAt: string }) => {
  const { last24, activity, growth, funnel30, sources, visitorsSince } = pulse;
  // People have been counted for less than the 30 days the funnel covers
  const countedSince = visitorsSince && Date.parse(`${visitorsSince}T00:00:00`) > Date.now() - 29 * 24 * 60 * 60 * 1000 ? visitorsSince : null;
  const wow = change(growth.thisWeek, growth.weekBefore);
  const steps = funnelSteps(funnel30);
  const topSource = Math.max(1, ...sources.map((s) => s.visits));
  const sourceTotal = sources.reduce((a, s) => a + s.visits, 0);
  const time = new Date(generatedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });

  return (
    <section className="space-y-4" aria-label="Översikt">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Idag sedan 00</h2>
          <p className="text-xs text-muted-foreground">Kl. {time}</p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Besök idag" value={last24.visits} sub={last24.pageViews !== undefined ? `${n(last24.pageViews)} sidvisningar` : undefined} />
          <Stat label="Nya konton" value={last24.signups} />
          <Stat label="Rapporter" value={last24.reports} />
          <Stat label="Polishändelser" value={last24.events} />
          <Stat label="Notiser skickade" value={last24.push} />
          <Stat label="AI-frågor" value={last24.ask} />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        <Box title="Aktiva användare">
          {activity ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                {([['Idag', activity.dau], ['7 dagar', activity.wau], ['30 dagar', activity.mau]] as const).map(([l, v]) => (
                  <div key={l}><p className="text-3xl font-semibold tabular-nums">{n(v)}</p><p className="text-xs text-muted-foreground">{l}</p></div>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Inloggade som använt sajten eller appen. {p(stickiness(activity))} av månadens användare är inne varje dag.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Kör migrationen admin_activity för att se aktiva användare.</p>
          )}
        </Box>
        <div className="grid gap-3 sm:grid-cols-2">
          {activity ? (
            <>
              <Return label="Återkomst dag 7" part={activity.d7.back} whole={activity.d7.cohort} hint="Konton 7–37 dagar gamla" />
              <Return label="Återkomst dag 30" part={activity.d30.back} whole={activity.d30.cohort} hint="Konton 30–90 dagar gamla" />
            </>
          ) : (
            <Box className="sm:col-span-2"><p className="text-sm text-muted-foreground">Återkomst visas efter migrationen.</p></Box>
          )}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Box title="Från besök till betalande, 30 dagar">
          <ol className="space-y-3">
            {steps.map((s) => (
              <li key={s.label}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span>{s.label}</span>
                  <span className="tabular-nums"><b className="font-semibold">{n(s.value)}</b>{s.fromPrevious !== null && <span className="ml-2 text-xs text-muted-foreground">{p(s.fromPrevious)} av steget före</span>}</span>
                </div>
                <div className="mt-1"><Bar width={s.width} /></div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Besök är personer per dag{countedSince ? `, räknat sedan ${dayLabel(countedSince)}` : ''}.{funnel30.pageViews !== undefined ? ` Sidvisningar: ${n(funnel30.pageViews)}.` : ''}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            Nya konton denna vecka: <b className="text-foreground">{n(growth.thisWeek)}</b> (veckan före {n(growth.weekBefore)}
            {wow !== null && <>, <span className={wow >= 0 ? 'text-green-600 dark:text-green-400' : 'text-destructive'}>{wow >= 0 ? '+' : ''}{wow} %</span></>}).
            Rapporter 7 dagar: {n(pulse.reports7)}.
          </p>
        </Box>
        <Box title="Var besökarna kommer ifrån, 30 dagar">
          {sources.length ? (
            <ul className="space-y-2">
              {sources.map((s) => (
                <li key={s.source} className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-2 text-sm">
                  <span className="truncate">{sourceName(s.source)}</span>
                  <Bar width={Math.max(2, Math.round((s.visits / topSource) * 100))} />
                  <span className="text-right text-xs tabular-nums">{n(s.visits)} <span className="text-muted-foreground">{p(share(s.visits, sourceTotal))}</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Inga källor än.</p>
          )}
        </Box>
      </div>
    </section>
  );
};

export default CommandCenter;
