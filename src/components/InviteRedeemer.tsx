import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { accountInvite, forgetInvite, INVITE_DAYS, keepInviteOnAccount, pendingInvite, redeemInvite, redeemIsFinal } from '@/lib/invite';

/**
 * Uses a friend's code once there is an account with a confirmed e-mail: at sign-in, and at
 * every start until then. The code comes from this device (remembered from the link,
 * pages/Inbjudan) or from the account itself (saved at sign-up, pages/Auth), so it counts also
 * when the link was opened in another browser than the one the e-mail is confirmed in, or in the
 * app. A code only on this device is saved on the account at once, for the same reason. Draws
 * nothing.
 */
const InviteRedeemer = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const tried = useRef<string | null>(null);
  // The invite page uses the code itself, and shows the answer
  const onInvitePage = pathname.startsWith('/inbjudan/');

  useEffect(() => {
    if (!user || onInvitePage) return;
    const onDevice = pendingInvite();
    const onAccount = accountInvite(user);
    const code = onDevice ?? onAccount;
    if (!code) return;
    // Once per account and start; a new e-mail confirmation comes with a new start or sign-in
    const key = `${user.id}:${code}:${user.email_confirmed_at ?? ''}`;
    if (tried.current === key) return;
    tried.current = key;
    redeemInvite(code).then((result) => {
      if (redeemIsFinal(result)) {
        forgetInvite();
        if (onAccount) void keepInviteOnAccount(null);
      } else if (onDevice && onAccount !== onDevice) {
        // Not yet (the e-mail isn't confirmed): the account keeps it for wherever that happens
        void keepInviteOnAccount(onDevice);
      }
      if (result === 'ok') {
        toast({ title: 'Välkommen till CrimeAlert', description: `Du och din vän har fått ${INVITE_DAYS} dagar Pro var. Under Profil hittar du en egen länk att bjuda in med.` });
      }
    });
  }, [user, onInvitePage]);

  return null;
};

export default InviteRedeemer;
