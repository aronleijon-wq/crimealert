import { Link, useLocation } from 'react-router-dom';
import { Bell, BellRing } from 'lucide-react';
import { useEventFollow } from '@/hooks/useEventFollow';
import { signinUrl } from '@/lib/afterSignIn';
import { isNativeApp } from '@/lib/native';

/** Notifications aren't on in this browser, so a follow would bring nothing yet */
const webNotificationsOff = () =>
  !isNativeApp() && typeof window !== 'undefined' && (!('Notification' in window) || Notification.permission !== 'granted');

/**
 * Följ händelse: a notification when someone writes in the event's comments. For everyone with an
 * account; signed out it leads to signing in (and back here).
 */
const FollowButton = ({ incidentId, className = '' }: { incidentId: string; className?: string }) => {
  const { pathname, search } = useLocation();
  const { signedIn, ready, following, toggle, busy, error } = useEventFollow(incidentId);
  const Icon = following ? BellRing : Bell;
  const label = following ? 'Följer' : 'Följ';

  if (!signedIn) {
    return (
      <Link to={signinUrl(`${pathname}${search}`)} className={className} title="Få en notis när någon skriver">
        <Bell className="h-4 w-4" aria-hidden /> Följ
      </Link>
    );
  }

  return (
    <span className="contents">
      <button
        type="button"
        onClick={toggle}
        disabled={!ready || busy}
        aria-pressed={following}
        title={following ? 'Sluta följa' : 'Få en notis när någon skriver'}
        className={`${className} ${following ? '!border-[#0a84ff]/60 !text-[#0a84ff]' : ''} disabled:opacity-60`}
      >
        <Icon className={`h-4 w-4 ${following ? 'fill-[#0a84ff]/25' : ''}`} aria-hidden /> {label}
      </button>
      {following && webNotificationsOff() && (
        <span className="basis-full text-[12px] text-muted-foreground">
          Du följer händelsen. <Link to="/alerts" className="font-semibold text-primary hover:underline">Slå på notiser</Link> för att få veta när någon skriver.
        </span>
      )}
      {error && <span role="alert" className="basis-full text-[12px] text-destructive">{error}</span>}
    </span>
  );
};

export default FollowButton;
