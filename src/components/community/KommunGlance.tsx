import { Link } from 'react-router-dom';
import { ChevronRight, Landmark, LineChart } from 'lucide-react';
import type { KommunStats } from '@/lib/kommunPages';
import { kommunPath } from '@/lib/kommunPages';

/**
 * The kommun an event is in, at a glance, under the event: how much Polisen has reported there
 * lately and what is most common, and the way on to the kommun's page and to Brottsatlas, where
 * it is compared with the rest of Sverige. Numbers, not a list of other events.
 */
const KommunGlance = ({ kommun, stats }: { kommun: string; stats: KommunStats }) => {
  const figures = [
    { value: String(stats.last24h), label: 'senaste dygnet' },
    { value: String(stats.last7d), label: 'senaste 7 dagarna' },
    { value: stats.topCategory?.name ?? '–', label: 'vanligast i veckan', text: true },
  ];
  const links = [
    { to: kommunPath(kommun), icon: Landmark, title: `Läget i ${kommun}`, hint: 'Alla händelser, karta och lägesbild' },
    { to: `/brottsatlas?kommun=${encodeURIComponent(kommun)}`, icon: LineChart, title: 'Brottsatlas', hint: `${kommun} jämfört med resten av Sverige` },
  ];

  return (
    <section className="mt-10" aria-labelledby="kommunen">
      <p className="ca-meta !text-[10px]">Kommunen</p>
      <h2 id="kommunen" className="mt-1 font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">{kommun}</h2>
      <div className="mt-3 overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card">
        <dl className="grid grid-cols-3 divide-x divide-[hsl(var(--ca-line))]">
          {figures.map((f) => (
            <div key={f.label} className="min-w-0 px-4 py-4">
              <dd className={`font-['Archivo',Inter,sans-serif] font-extrabold text-foreground ${f.text ? 'line-clamp-2 break-words text-[14px] leading-[18px] sm:text-[15px] sm:leading-7' : 'text-2xl tabular-nums'}`} title={f.value}>
                {f.value}
              </dd>
              <dt className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{f.label}</dt>
            </div>
          ))}
        </dl>
        <ul className="divide-y divide-[hsl(var(--ca-line))] border-t border-[hsl(var(--ca-line))]">
          {links.map(({ to, icon: Icon, title, hint }) => (
            <li key={to}>
              <Link to={to} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-[hsl(var(--ca-panel-2))]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--ca-panel-2))] text-foreground">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{title}</span>
                  <span className="block truncate text-[12px] text-muted-foreground">{hint}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Polisens publicerade händelser, inte alla anmälda brott.</p>
    </section>
  );
};

export default KommunGlance;
