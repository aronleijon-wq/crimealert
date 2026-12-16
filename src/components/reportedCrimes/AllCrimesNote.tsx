import { Link } from 'react-router-dom';
import { ChevronRight, Info } from 'lucide-react';
import { useIsPremium } from '@/hooks/useIsPremium';
import { isNativeApp } from '@/lib/native';

/**
 * Under the numbers of a chosen kommun on Analys and Brottsatlas, which count the events Polisen
 * publishes: one small line that those are only some of the crimes, with the way to all reported
 * crimes (/anmalda-brott). Not in the app, where they are in the Analys tab itself.
 */
const AllCrimesNote = ({ className = '' }: { className?: string }) => {
  const { isPremium } = useIsPremium();
  if (isNativeApp()) return null;
  return (
    <p className={`flex items-start gap-1.5 border-t border-white/[0.08] pt-3 text-[13px] leading-snug text-[rgba(235,235,245,0.6)] ${className}`}>
      <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        Bara en del av brotten, de händelser Polisen publicerar.{' '}
        <Link to="/anmalda-brott" className="inline-flex items-center whitespace-nowrap font-semibold text-[#0a84ff] hover:underline">
          {isPremium ? 'Alla anmälda brott' : 'Se alla anmälda brott'}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </span>
    </p>
  );
};

export default AllCrimesNote;
