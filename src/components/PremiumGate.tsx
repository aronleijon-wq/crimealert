import { Check, Lock, Zap } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useProOffer } from '@/hooks/useProOffer';

interface PremiumGateProps {
  /** Small line above the title, "Djupanalys · Pro" */
  kicker?: string;
  title: string;
  description: string;
  /** What is behind the wall, one short line each */
  points?: string[];
  /** Something free users can look at instead */
  free?: { to: string; label: string };
}

/**
 * The wall in front of a Pro page: what is behind it in plain words, then the free trial first
 * (useProOffer) and that it can be cancelled, so nobody has to guess what they would pay for.
 */
const PremiumGate = ({ kicker = 'Ingår i Pro', title, description, points, free }: PremiumGateProps) => {
  const navigate = useNavigate();
  const offer = useProOffer();

  return (
    <div className="flex flex-1 items-start justify-center px-4 py-10 md:items-center md:py-16">
      <section className="relative w-full max-w-[520px] overflow-hidden rounded-3xl border border-border bg-card p-7 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.6)] md:p-9" aria-labelledby="pro-gate-title">
        {/* A soft red light from the top corner */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[hsl(var(--ca-red)/0.18)] blur-3xl" aria-hidden />

        <p className="relative flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
          <Lock className="h-3.5 w-3.5" aria-hidden /> {kicker}
        </p>
        <h2 id="pro-gate-title" className="relative mt-4 font-['Archivo',Inter,sans-serif] text-[30px] font-extrabold leading-[1.05] tracking-[-0.02em] text-foreground md:text-[34px]">
          {title}
        </h2>
        <p className="relative mt-3 text-[15px] leading-relaxed text-muted-foreground">{description}</p>

        {points && points.length > 0 && (
          <ul className="relative mt-6 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] leading-snug text-foreground">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary" aria-hidden>
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {p}
              </li>
            ))}
          </ul>
        )}

        {offer.canBuy ? (
          <div className="relative mt-8">
            <button
              onClick={() => navigate('/prisplan')}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground shadow-[0_10px_30px_-10px_hsl(var(--ca-red)/0.7)] transition hover:bg-primary/90"
            >
              <Zap className="h-4 w-4" aria-hidden /> {offer.cta}
            </button>
            <p className="mt-3 text-center text-[13px] leading-relaxed text-muted-foreground">{offer.note}</p>
          </div>
        ) : (
          <p className="relative mt-8 inline-flex items-center gap-2 text-sm font-semibold text-primary"><Zap className="h-4 w-4" aria-hidden /> Ingår i CrimeAlert Pro</p>
        )}

        {free && (
          <p className="relative mt-6 border-t border-border pt-5 text-center text-sm">
            <Link to={free.to} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">{free.label}</Link>
          </p>
        )}
      </section>
    </div>
  );
};

export default PremiumGate;
