// A reminder on the map and in the feed for signed-in website visitors who do not yet get
// notifications (lib/setupNudge): choose an area, turn notifications on, or get the app on an
// iPhone. FirstSteps sends a new account without an area to the notification page, once.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BellRing, MapPin, Smartphone, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { APP_STORE_URL } from '@/lib/appStoreLink';
import { isNativeApp } from '@/lib/native';
import { getDevicePushInfo } from '@/lib/push';
import {
  chooseNudge, dueForFirstSteps, isPaused, markFirstSteps, NUDGE_TEXT, pauseNudge, type Nudge, type PushPermission,
} from '@/lib/setupNudge';

/** Whether the account watches a kommun or a place; null while not known */
async function hasArea(userId: string): Promise<boolean | null> {
  const [kommuner, places] = await Promise.all([
    supabase.from('notification_preferences').select('kommun', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('watch_places').select('id', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  if (kommuner.error || places.error) return null;
  return (kommuner.count ?? 0) + (places.count ?? 0) > 0;
}

const permission = (): PushPermission =>
  typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported';

function useSetupNudge() {
  const { user } = useAuth();
  const [nudge, setNudge] = useState<Nudge | null>(null);
  useEffect(() => {
    setNudge(null);
    if (!user || isNativeApp()) return;
    let live = true;
    hasArea(user.id).then((area) => {
      if (!live || area === null) return;
      const { isIos, isStandalone } = getDevicePushInfo();
      const next = chooseNudge({ hasArea: area, iphone: isIos, standalone: isStandalone, permission: permission() });
      setNudge(next && !isPaused(next) ? next : null);
    }).catch(() => { /* no reminder */ });
    return () => { live = false; };
  }, [user]);
  const dismiss = () => {
    if (nudge) pauseNudge(nudge);
    setNudge(null);
  };
  return { nudge, dismiss };
}

const ICONS = { area: MapPin, push: BellRing, app: Smartphone };

const Action = ({ nudge, className }: { nudge: Nudge; className: string }) =>
  nudge === 'app'
    ? <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className={className}>{NUDGE_TEXT.app.cta}</a>
    : <Link to="/alerts" className={className}>{NUDGE_TEXT[nudge].cta}</Link>;

const CTA = 'inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90';

/** "bar": over the bottom of the map, with room kept for it; "card": at the top of a list */
const SetupNudge = ({ variant }: { variant: 'bar' | 'card' }) => {
  const { nudge, dismiss } = useSetupNudge();
  if (!nudge) return null;
  const Icon = ICONS[nudge];
  const { title, text } = NUDGE_TEXT[nudge];
  const close = (
    <button type="button" onClick={dismiss} aria-label="Inte nu" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:text-foreground">
      <X className="h-4 w-4" />
    </button>
  );

  if (variant === 'card') {
    return (
      <section className="mb-4 flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-3 sm:p-4" aria-live="polite">
        <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-sm">
          <span className="block font-semibold text-foreground">{title}</span>
          <span className="block text-xs text-muted-foreground">{text}</span>
        </p>
        <Action nudge={nudge} className={CTA} />
        {close}
      </section>
    );
  }

  return (
    <>
      <div className="h-[calc(3.9rem+env(safe-area-inset-bottom,0px))] shrink-0" aria-hidden />
      <div className="fixed bottom-0 left-0 right-0 z-[1100] flex items-center gap-3 border-t border-border bg-card/95 px-4 py-2.5 backdrop-blur" style={{ paddingBottom: 'calc(0.625rem + env(safe-area-inset-bottom, 0px))' }} aria-live="polite">
        <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-xs leading-snug">
          <span className="block font-semibold text-foreground">{title}</span>
          <span className="block truncate text-muted-foreground">{text}</span>
        </p>
        <Action nudge={nudge} className={CTA} />
        {close}
      </div>
    </>
  );
};

/** A new account without an area goes to the notification page once, from the start page or the map */
export const FirstSteps = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user || isNativeApp() || !dueForFirstSteps({ userId: user.id, createdAt: user.created_at, path: pathname })) return;
    markFirstSteps(user.id);
    hasArea(user.id).then((area) => {
      // Only if the visitor is still where they were (ReturnAfterSignIn may have taken them on)
      if (area === false && window.location.pathname === pathname) navigate('/alerts?valkommen=1');
    }).catch(() => { /* stay */ });
  }, [user, pathname, navigate]);
  return null;
};

export default SetupNudge;
