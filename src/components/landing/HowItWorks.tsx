import { Link } from 'react-router-dom';
import { ArrowRight, Bell, FileText, MapPin, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { FREE_KOMMUN_LIMIT } from '../../../supabase/functions/_shared/planFacts';
import Reveal from './Reveal';

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: MapPin,
    title: 'Välj ditt område',
    text: `Skriv in din kommun. Du kan följa ${FREE_KOMMUN_LIMIT} kommuner gratis, till exempel där du bor och där dina föräldrar bor.`,
  },
  {
    icon: Bell,
    title: 'Få en notis när något händer',
    text: 'Du väljer själv vad du vill höra om: inbrott, bränder, olyckor eller allt som Polisen rapporterar.',
  },
  {
    icon: FileText,
    title: 'Läs vad som hänt',
    text: 'Tryck på notisen så ser du var det hände på kartan, vad Polisen skriver och om det fortfarande pågår.',
  },
];

/** Three steps, from choosing an area to reading what happened. #hur-det-fungerar is linked from other pages. */
const HowItWorks = () => {
  const { user } = useAuth();
  return (
    <section id="hur-det-fungerar" aria-labelledby="hur-rubrik" className="relative border-t border-[hsl(var(--ca-line))] px-5 py-20 md:px-10 md:py-28">
      <div className="mx-auto max-w-[1200px]">
        <Reveal>
          <h2 id="hur-rubrik" className="ca-title text-[clamp(2rem,3.6vw,3rem)]">Så fungerar det</h2>
          <p className="mt-4 max-w-[36rem] text-[18px] leading-relaxed text-[hsl(var(--ca-text-2))]">
            Det tar en minut att komma igång. Du behöver inte kunna något om teknik.
          </p>
        </Reveal>

        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={i * 0.08} className="h-full">
              <li className="flex h-full flex-col rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-panel))] p-6 md:p-7">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[hsl(var(--ca-red))] text-[17px] font-bold text-white" aria-hidden>
                    {i + 1}
                  </span>
                  <Icon className="h-5 w-5 text-[hsl(var(--ca-text-2))]" aria-hidden />
                </div>
                <h3 className="mt-5 text-[20px] font-semibold leading-snug text-[hsl(var(--ca-text))]">{title}</h3>
                <p className="mt-2.5 text-[17px] leading-relaxed text-[hsl(var(--ca-text-2))]">{text}</p>
              </li>
            </Reveal>
          ))}
        </ol>

        <Link
          to={user ? '/alerts' : '/auth?mode=signup'}
          className="group mt-10 inline-flex h-14 items-center gap-2 rounded-xl bg-[hsl(var(--ca-red))] px-7 text-[16px] font-semibold text-white transition hover:brightness-110"
        >
          {user ? 'Välj dina områden' : 'Skapa konto gratis'}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
};

export default HowItWorks;
