import type { ReactNode } from 'react';
import { Shield, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Conclusions, Tone, Verdict } from '@/lib/reportedConclusions';
import { Box } from './ReportedCrimeParts';

const TONES: Record<Tone, { color: string; Icon: typeof Shield }> = {
  good: { color: '#30d158', Icon: ShieldCheck },
  neutral: { color: '#8e8e93', Icon: Shield },
  bad: { color: '#ff9f0a', Icon: ShieldAlert },
};

/** How calm a place is to live in, in one coloured box */
export const VerdictBox = ({ verdict, className = '' }: { verdict: Verdict; className?: string }) => {
  const tone = TONES[verdict.tone];
  return (
    <div className={`rounded-xl p-3.5 ${className}`} style={{ background: `${tone.color}1f` }}>
      {/* Gray text on a gray tint is hard to read, so a neutral title is white with a gray shield */}
      <p className="flex items-center gap-2 text-[17px] font-bold leading-snug text-foreground" style={verdict.tone === 'neutral' ? undefined : { color: tone.color }}>
        <tone.Icon className="h-5 w-5 shrink-0" style={{ color: tone.color }} strokeWidth={2.4} aria-hidden />{verdict.title}
      </p>
      <p className="mt-1.5 text-[14px] leading-snug text-foreground">{verdict.text}</p>
    </div>
  );
};

/** The verdict, the key numbers, what follows from them, anything more (children) and last what they do not say */
const ConclusionsView = ({ conclusions, children }: { conclusions: Conclusions; children?: ReactNode }) => {
  const { verdict, facts, points, caveats } = conclusions;
  return (
    <div>
      {verdict && <VerdictBox verdict={verdict} className="mb-4" />}
      <div className="grid grid-cols-2 gap-2">
        {facts.map((f) => <Box key={f.label} label={f.label} value={f.value} note={f.note} />)}
      </div>
      <ul className="mt-4 space-y-2.5">
        {points.map((p) => (
          <li key={p} className="flex gap-2.5 text-[15px] leading-snug text-foreground">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#0a84ff]" aria-hidden />{p}
          </li>
        ))}
      </ul>
      {children}
      <div className="mt-6 space-y-1">
        {caveats.map((c) => <p key={c} className="text-[12px] leading-snug text-muted-foreground">{c}</p>)}
      </div>
    </div>
  );
};

export default ConclusionsView;
