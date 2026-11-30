import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSEO } from '@/hooks/useSEO';
import LandingNav from '@/components/landing/LandingNav';
import Hero from '@/components/landing/Hero';
import MapPreview from '@/components/landing/MapPreview';
import Categories from '@/components/landing/Categories';
import LocalMonitoring from '@/components/landing/LocalMonitoring';
import CrimeTrends from '@/components/landing/CrimeTrends';
import PlatformGrid from '@/components/landing/PlatformGrid';
import FAQ from '@/components/landing/FAQ';
import FinalCTA from '@/components/landing/FinalCTA';
import LandingFooter from '@/components/landing/LandingFooter';
import StoryStatic from '@/components/landing/StoryStatic';
import { useLandingLive } from '@/components/landing/useLandingLive';
import InviteBanner from '@/components/InviteBanner';
import BlackWeekBanner, { BLACK_WEEK_BANNER_HEIGHT } from '@/components/BlackWeekBanner';
import { useBlackWeekBanner } from '@/hooks/useBlackWeekBanner';
import { INVITE_BANNER_HEIGHT, useInviteBanner } from '@/hooks/useInviteBanner';
import { useAuth } from '@/hooks/useAuth';
import { useStagedCount } from '@/hooks/useStagedCount';

// Below the fold and the only user of framer-motion, so keep it out of the initial bundle
const StickyStory = lazy(() => import('@/components/landing/StickyStory'));

// Keeps the Hero's #hur-det-fungerar link working while StickyStory loads
const StickyStoryPlaceholder = () => (
  <section id="hur-det-fungerar" className="relative min-h-[100svh] border-t border-[hsl(var(--ca-line))]" />
);

const Landing = () => {
  useSEO({
    title: 'CrimeAlert — Livekarta över polishändelser i Sverige',
    description:
      'Följ aktuella polisärenden, olyckor och samhällshändelser i realtid på en interaktiv karta. Sök kommun, filtrera kategori och få notiser.',
    canonical: 'https://crimealert.se/',
  });

  const location = useLocation();
  // Phones and tablets get the story as a plain list: scroll-driven animation of a large map
  // stutters there, and they skip downloading the animation library
  const [touch] = useState(
    () => typeof window !== 'undefined' && (window.matchMedia?.('(max-width: 767px), (pointer: coarse)').matches ?? false),
  );
  // One source of live events for the hero and the map preview
  const live = useLandingLive();
  const { user } = useAuth();
  // Signed in with friends left to invite: the invite offer takes the iPhone banner's place at the top
  const invite = useInviteBanner(Boolean(user));
  // Through 30 November the Black Week offer takes the top
  const blackWeek = useBlackWeekBanner();
  const bannerHeight = blackWeek.visible ? BLACK_WEEK_BANNER_HEIGHT : invite.visible ? INVITE_BANNER_HEIGHT : 0;
  const incident = new URLSearchParams(location.search).get('incident');
  // The parts below the first screen are drawn one at a time once the top is up (smoother on
  // phones); all at once when a link points into them (/#vanliga-fragor)
  const below = [
    // Phones get the story as a plain list, drawn with the rest; the computer's animated one
    // loads on its own (below)
    ...(touch ? [<StoryStatic key="story" />] : []),
    <MapPreview key="map" live={live} />,
    <Categories key="categories" />,
    <LocalMonitoring key="local" />,
    <CrimeTrends key="trends" />,
    <PlatformGrid key="platform" />,
    <FAQ key="faq" />,
    <FinalCTA key="cta" />,
  ];
  const shown = useStagedCount(below.length + 1, location.hash ? below.length + 1 : 0);

  useEffect(() => {
    document.documentElement.style.scrollBehavior = 'smooth';
    return () => {
      document.documentElement.style.scrollBehavior = '';
    };
  }, []);

  // Links from other pages to a section here (like /#vanliga-fragor): scroll there once the
  // sections above have taken their place
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 400);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  if (incident) return <Navigate to={`/karta${location.search}`} replace />;

  return (
    <div
      className="ca-dark min-h-screen antialiased"
      style={{ '--ca-banner-h': `${bannerHeight}px` } as React.CSSProperties}
    >
      <LandingNav
        banner={blackWeek.visible ? <BlackWeekBanner banner={blackWeek} /> : invite.visible ? <InviteBanner banner={invite} /> : null}
      />
      <main>
        <Hero live={live} />
        {!touch && (
          <Suspense fallback={<StickyStoryPlaceholder />}>
            <StickyStory />
          </Suspense>
        )}
        {below.slice(0, shown)}
      </main>
      {shown > below.length && <LandingFooter />}
    </div>
  );
};

export default Landing;
