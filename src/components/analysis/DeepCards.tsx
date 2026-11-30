import { CalendarDays, Clock, MapPin, Moon, TrendingDown, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { Card, MUTED } from '@/native/StatCard';
import type { Insight, InsightIcon } from '@/lib/deepInsights';

const ICONS: Record<InsightIcon, { icon: LucideIcon; color: string }> = {
  up: { icon: TrendingUp, color: '#ff453a' },
  down: { icon: TrendingDown, color: '#30d158' },
  clock: { icon: Clock, color: '#0a84ff' },
  calendar: { icon: CalendarDays, color: '#bf5af2' },
  top: { icon: Trophy, color: '#ff9f0a' },
  moon: { icon: Moon, color: '#5e5ce6' },
  pin: { icon: MapPin, color: '#ff375f' },
};

/** "I korthet": what the numbers say, in a few sentences (lib/deepInsights) */
export const InsightsCard = ({ insights, place }: { insights: Insight[]; place: string }) => {
  if (!insights.length) return null;
  return (
    <Card title={`I korthet · ${place}`} footer="Räknat från händelserna nedan. Polisens publicerade händelser, inte alla anmälda brott.">
      <ul className="space-y-3.5">
        {insights.map((ins, i) => {
          const { icon: Icon, color } = ICONS[ins.icon];
          return (
            <li key={i} className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${color}26`, color }} aria-hidden>
                <Icon className="h-4 w-4" />
              </span>
              <p className="min-w-0 pt-1 text-[15px] leading-snug">
                {ins.parts.map((p, j) => ('b' in p
                  ? <b key={j} className="font-semibold">{p.b}</b>
                  : <span key={j} className="text-[rgba(235,235,245,0.75)]">{p.t}</span>))}
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

const DAYS = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];
const DAYS_LONG = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const hh = (h: number) => String(h).padStart(2, '0');

/** The week, weekday × hour: a stronger red where more happens */
export const WeekHeatmap = ({ grid }: { grid: number[][] }) => {
  const max = Math.max(1, ...grid.flat());
  let top = { d: 0, h: 0, n: -1 };
  grid.forEach((row, d) => row.forEach((n, h) => { if (n > top.n) top = { d, h, n }; }));
  return (
    <Card title="Veckan timme för timme" footer={`Starkare röd betyder fler händelser. Flest på ${DAYS_LONG[top.d]}ar kl ${hh(top.h)}.`}>
      <div
        className="grid gap-[2px]"
        style={{ gridTemplateColumns: '30px repeat(24, minmax(0, 1fr))' }}
        role="img"
        aria-label={`Händelser per veckodag och timme. Flest på ${DAYS_LONG[top.d]}ar kl ${hh(top.h)}.`}
      >
        {grid.map((row, d) => (
          <div key={d} className="contents">
            <span className={`pr-1 text-[11px] leading-[14px] ${MUTED}`}>{DAYS[d]}</span>
            {row.map((n, h) => (
              <span
                key={h}
                title={`${DAYS[d]} kl ${hh(h)}: ${n} ${n === 1 ? 'händelse' : 'händelser'}`}
                className="h-[14px] rounded-[3px]"
                style={{ background: n ? `rgba(255,69,58,${0.15 + 0.85 * (n / max)})` : '#2c2c2e' }}
              />
            ))}
          </div>
        ))}
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className={`pt-1 text-[10px] ${MUTED}`}>{h % 6 === 0 ? hh(h) : ''}</span>
        ))}
      </div>
    </Card>
  );
};

/** Where in the kommun: events per district, village or town, with what is most common there */
export const AreasCard = ({ kommun, areas, unknown }: { kommun: string; areas: { name: string; count: number; top: string | null }[]; unknown: number }) => {
  if (!areas.length) return null;
  const shown = areas.slice(0, 8);
  const most = shown[0].count;
  return (
    <Card
      title={`Var i ${kommun}`}
      footer={`Platsen tas från Polisens text eller från var händelsen ligger på kartan.${unknown ? ` ${unknown} ${unknown === 1 ? 'händelse' : 'händelser'} utan känd plats räknas inte.` : ''}`}
    >
      <ul className="space-y-3">
        {shown.map((a) => (
          <li key={a.name}>
            <div className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 truncate">{a.name}{a.top && <span className={`text-[13px] ${MUTED}`}> · mest {a.top.toLowerCase()}</span>}</span>
              <b className="shrink-0 font-semibold tabular-nums">{a.count}</b>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#2c2c2e]">
              <div className="h-full rounded-full bg-[#ff375f]" style={{ width: `${(a.count / most) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
};
