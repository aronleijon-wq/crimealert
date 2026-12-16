import { CalendarDays, Clock, MapPin, Moon, TrendingDown, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { Card, MUTED } from '@/native/StatCard';
import type { Insight, InsightIcon } from '@/lib/deepInsights';
import type { Peer } from '@/lib/deepCompare';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { useState } from 'react';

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
                style={{ background: n ? `rgba(255,69,58,${0.15 + 0.85 * (n / max)})` : 'var(--ios-card-2)' }}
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

/** "Fokus": one kind of crime at a time; every card below then shows only that kind */
export const FocusChips = ({ options, value, onChange }: { options: { name: string; count: number }[]; value: string | null; onChange: (v: string | null) => void }) => {
  const chip = (active: boolean) => `shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition active:opacity-60 ${active ? 'bg-white text-black' : 'bg-[#2c2c2e] text-white'}`;
  return (
    <div className="mt-3 px-4">
      <p className={`mb-1.5 px-1 text-[13px] ${MUTED}`}>Fokus på ett brott</p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Fokus på ett brott">
        <button type="button" className={chip(value === null)} aria-pressed={value === null} onClick={() => onChange(null)}>Alla</button>
        {options.map((o) => (
          <button key={o.name} type="button" className={chip(value === o.name)} aria-pressed={value === o.name} onClick={() => onChange(value === o.name ? null : o.name)}>
            {o.name} <span className={value === o.name ? 'text-black/50' : 'text-white/45'}>{o.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

type Rate = { count: number; rate: number; swedenRate: number; diff: number; rank: number; ranked: number };
const nf = (n: number) => n.toLocaleString('sv-SE', { maximumFractionDigits: n < 10 ? 1 : 0 });
// "25 % högre", or for twice as much or more "3,1 × Sverige", easier to read than "210 % högre"
const diffText = (d: number) => {
  if (Math.abs(d) < 0.1) return 'som snittet';
  if (d >= 1) return `${(d + 1).toLocaleString('sv-SE', { maximumFractionDigits: d + 1 < 10 ? 1 : 0 })} × Sverige`;
  return `${Math.round(Math.abs(d) * 100)} % ${d > 0 ? 'högre' : 'lägre'}`;
};
const diffColor = (d: number) => (Math.abs(d) < 0.1 ? '#8e8e93' : d > 0 ? '#ff453a' : '#30d158');

/** A kommun against Sverige, per 10 000 inhabitants, with its place among all kommuner */
const PEER_TAG: Record<Peer['kind'], string> = { vald: '', granne: 'granne', 'lika stor': 'lika stor', tillagd: 'tillagd' };

/** The kommun among its neighbours, kommuner of its size and any the user adds, per 10 000 */
const Peers = ({ peers, onAdd, onRemove }: { peers: Peer[]; onAdd: (k: string) => void; onRemove: (k: string) => void }) => {
  const [text, setText] = useState('');
  const most = Math.max(...peers.map((p) => p.rate), 0.0001);
  const pick = (value: string) => {
    const k = SWEDISH_KOMMUNER.find((x) => x.toLocaleLowerCase('sv-SE') === value.trim().toLocaleLowerCase('sv-SE'));
    if (k) { onAdd(k); setText(''); }
  };
  return (
    <div className="mt-3 border-t border-[rgba(84,84,88,0.65)] pt-3">
      <p className={`mb-2.5 text-[13px] uppercase tracking-[0.02em] ${MUTED}`}>Mot andra kommuner</p>
      <ul className="space-y-2.5">
        {peers.map((p) => (
          <li key={p.name}>
            <div className="flex items-baseline gap-2 text-[15px]">
              <span className={`min-w-0 flex-1 truncate ${p.kind === 'vald' ? 'font-semibold' : ''}`}>
                {p.name}
                {PEER_TAG[p.kind] && <span className={`ml-1.5 text-[12px] ${MUTED}`}>{PEER_TAG[p.kind]}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{nf(p.rate)}</span>
              {p.kind === 'tillagd' && (
                <button type="button" onClick={() => onRemove(p.name)} aria-label={`Ta bort ${p.name}`} className={`shrink-0 text-[13px] ${MUTED} active:opacity-60`}>✕</button>
              )}
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#2c2c2e]">
              <div className="h-full rounded-full" style={{ width: `${(p.rate / most) * 100}%`, background: p.kind === 'vald' ? 'var(--ios-label)' : '#636366' }} />
            </div>
          </li>
        ))}
      </ul>
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); pick(text); }}>
        <input
          value={text}
          onChange={(e) => { setText(e.target.value); if (SWEDISH_KOMMUNER.some((k) => k === e.target.value)) pick(e.target.value); }}
          list="jamfor-kommuner"
          placeholder="Jämför med en annan kommun…"
          aria-label="Jämför med en annan kommun"
          className="h-10 w-full rounded-xl bg-[#2c2c2e] px-3.5 text-[15px] text-white outline-none placeholder:text-[rgba(235,235,245,0.45)] focus:ring-2 focus:ring-[#0a84ff]"
        />
        <datalist id="jamfor-kommuner">{SWEDISH_KOMMUNER.map((k) => <option key={k} value={k} />)}</datalist>
      </form>
    </div>
  );
};

export const CompareCard = ({ kommun, kind, main, kinds, onPick, peers = [], onAddPeer, onRemovePeer }: {
  kommun: string; kind: string | null; main: Rate; kinds: { name: string; value: Rate }[]; onPick: (k: string) => void;
  peers?: Peer[]; onAddPeer?: (k: string) => void; onRemovePeer?: (k: string) => void;
}) => (
  <Card
    title={`Jämfört med Sverige${kind ? ` · ${kind}` : ''}`}
    footer={`Per 10 000 invånare (SCB) under perioden. Plats 1 = flest per invånare av ${main.ranked} kommuner.${main.count < 10 ? ' Få händelser ger en osäker jämförelse.' : ''}`}
  >
    <div className="flex items-end justify-between gap-3">
      <div>
        <p className="text-[34px] font-bold leading-none tabular-nums">{nf(main.rate)}</p>
        <p className={`mt-1 text-[13px] ${MUTED}`}>{kind ? kind.toLowerCase() : 'händelser'} per 10 000 i {kommun}</p>
      </div>
      <div className="text-right">
        <span className="inline-block rounded-full px-2.5 py-1 text-[13px] font-semibold" style={{ background: `${diffColor(main.diff)}26`, color: diffColor(main.diff) }}>{diffText(main.diff)}</span>
        <p className={`mt-1 text-[13px] ${MUTED}`}>Sverige: {nf(main.swedenRate)}</p>
      </div>
    </div>
    <p className="mt-3 border-t border-[rgba(84,84,88,0.65)] pt-3 text-[15px]">
      Plats <b className="font-semibold">{main.rank}</b> <span className={MUTED}>av {main.ranked}</span>
    </p>
    {kinds.length > 0 && (
      <ul className="mt-3 space-y-2.5 border-t border-[rgba(84,84,88,0.65)] pt-3">
        {kinds.map(({ name, value }) => (
          <li key={name}>
            <button type="button" onClick={() => onPick(name)} className="flex w-full items-center gap-3 text-left active:opacity-60">
              <span className="min-w-0 flex-1 truncate text-[15px]">{name}</span>
              <span className={`shrink-0 text-[13px] tabular-nums ${MUTED}`}>{nf(value.rate)} mot {nf(value.swedenRate)}</span>
              <span className="w-[92px] shrink-0 text-right text-[13px] font-semibold" style={{ color: diffColor(value.diff) }}>{diffText(value.diff)}</span>
            </button>
          </li>
        ))}
      </ul>
    )}
    {peers.length > 1 && onAddPeer && onRemovePeer && <Peers peers={peers} onAdd={onAddPeer} onRemove={onRemovePeer} />}
  </Card>
);

/** What Polisen's descriptions say: how often a weapon, an arrest or someone hurt is mentioned */
export const TextFactsCard = ({ facts, place, kind }: { facts: { key: string; label: string; share: number; swedenShare: number | null }[]; place: string; kind: string | null }) => {
  if (!facts.length) return null;
  const pct = (n: number) => `${Math.round(n * 100)} %`;
  return (
    <Card
      title={`Vad texterna säger · ${kind ? `${kind}, ${place}` : place}`}
      footer="Räknat ur Polisens beskrivningar. Det som inte står i texten kan ändå ha hänt."
    >
      <ul className="space-y-3.5">
        {facts.map((f) => (
          <li key={f.key}>
            <div className="flex items-baseline justify-between gap-3 text-[15px]">
              <span>{f.label}</span>
              <span className="shrink-0 tabular-nums"><b className="font-semibold">{pct(f.share)}</b>{f.swedenShare !== null && <span className={`text-[13px] ${MUTED}`}> · Sverige {pct(f.swedenShare)}</span>}</span>
            </div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-[#2c2c2e]">
              <div className="h-full rounded-full bg-[#ff9f0a]" style={{ width: `${Math.min(100, f.share * 100)}%` }} />
              {f.swedenShare !== null && <span className="absolute top-0 h-full w-[2px] bg-white" style={{ left: `${Math.min(99, f.swedenShare * 100)}%` }} title={`Sverige ${pct(f.swedenShare)}`} />}
            </div>
          </li>
        ))}
      </ul>
      {facts[0].swedenShare !== null && <p className={`mt-3 text-[12px] ${MUTED}`}>Det vita strecket är snittet i Sverige.</p>}
    </Card>
  );
};
