import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { formatTimes, groupWord, type GroupStanding, type KommunProfile } from '@/lib/reportedInsights';
import { decimal } from './ReportedCrimeParts';

const RED = '#ff453a';
const GREEN = '#30d158';

const place = (g: GroupStanding) => (g.rank !== null ? ` Plats ${g.rank} av ${g.ranked} kommuner.` : '');

/** One group: its colour, name, times the country, per inhabitant here, in the country and in the peers */
const Row = ({ g }: { g: GroupStanding }) => (
  <li className="rounded-xl bg-[#2c2c2e] px-3 py-2.5">
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold text-foreground">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[g.category ?? ''] ?? CATEGORY_COLORS.Övrigt }} aria-hidden />
        <span className="truncate">{g.category}</span>
      </span>
      {g.ratio !== null && (
        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-foreground">{formatTimes(g.ratio)} gånger riket</span>
      )}
    </div>
    <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
      {decimal(g.perTenK)} per 10 000 inv. här, {decimal(g.riketPerTenK)} i riket
      {g.peersPerTenK !== null && <>, {decimal(g.peersPerTenK)} i kommuner av samma storlek</>}.{place(g)}
    </p>
  </li>
);

const Section = ({ title, icon: Icon, tint, list, note }: { title: string; icon: typeof Minus; tint: string; list: GroupStanding[]; note: string }) => (
  <div className="mt-5">
    <h3 className="flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
      <Icon className="h-4 w-4" style={{ color: tint }} strokeWidth={2.6} aria-hidden />{title}
    </h3>
    <p className="mt-0.5 text-[12px] text-muted-foreground">{note}</p>
    <ul className="mt-2 space-y-2">{list.map((g) => <Row key={g.category} g={g} />)}</ul>
  </div>
);

/**
 * One municipality against Sweden and the municipalities of its size, group by group: what is
 * clearly more common there, what is clearly less common, and what is like everywhere else.
 */
const KommunProfileView = ({ profile, kommun }: { profile: KommunProfile; kommun: string }) => {
  const { all, groups, peers } = profile;
  const higher = groups.filter((g) => g.standing === 'högre');
  const lower = groups.filter((g) => g.standing === 'lägre').reverse();
  const same = groups.filter((g) => g.standing === 'som riket');
  const level = all.standing === 'högre' ? 'fler än' : all.standing === 'lägre' ? 'färre än' : 'ungefär lika många som';

  return (
    <div>
      <p className="text-[15px] leading-snug text-foreground">
        {kommun} har <strong>{decimal(all.perTenK)}</strong> anmälda brott per 10 000 invånare, {level} riket ({decimal(all.riketPerTenK)}).
        {all.rank !== null && <> Plats {all.rank} av {all.ranked} kommuner, där 1 har flest.</>}
        {all.peersPerTenK !== null && peers.length > 0 && <> Kommuner av samma storlek ({peers.join(', ')}) har {decimal(all.peersPerTenK)}.</>}
      </p>

      {higher.length > 0 && (
        <Section title={`Vanligare i ${kommun}`} icon={ArrowUpRight} tint={RED} list={higher} note="Fler anmälningar per invånare än i riket. Skillnaden är för stor för att vara slump." />
      )}
      {lower.length > 0 && (
        <Section title={`Ovanligare i ${kommun}`} icon={ArrowDownRight} tint={GREEN} list={lower} note="Färre anmälningar per invånare än i riket. Skillnaden är för stor för att vara slump." />
      )}
      {same.length > 0 && (
        <div className="mt-5">
          <h3 className="flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
            <Minus className="h-4 w-4 text-muted-foreground" strokeWidth={2.6} aria-hidden />Som i resten av Sverige
          </h3>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            {same.map((g) => groupWord(g.category ?? '')).join(', ')}. Här skiljer sig {kommun} inte tydligt från riket.
          </p>
        </div>
      )}
      {!higher.length && !lower.length && (
        <p className="mt-4 text-[13px] text-muted-foreground">Inget brott är tydligt vanligare eller ovanligare än i riket den här månaden.</p>
      )}

      <p className="mt-5 text-[12px] leading-snug text-muted-foreground">
        Färre anmälningar betyder inte alltid färre brott: det beror också på hur många som anmäler. När på dygnet något händer visar Polisens händelser ovan, under När på dygnet. Polisens lista har bara datumet då anmälan registrerades. Hur det ändras över året visas när fler månader är uppladdade.
      </p>
    </div>
  );
};

export default KommunProfileView;
