import { useEffect, useState } from 'react';
import { TRIAL_DAYS } from '@/components/account/plans';
import { MONTHLY_KR } from '../../supabase/functions/_shared/planFacts';
import { useTrialOffer } from '@/hooks/useTrialOffer';
import { appleTrial, periodLabel } from '@/lib/appStore';
import { canSellPro, isNativeApp } from '@/lib/native';

export interface ProOffer {
  /** Pro can be bought here (on the web, or in an app version with the App Store) */
  canBuy: boolean;
  /** The button: "Prova Pro gratis i 7 dagar" while a trial is offered, else "Uppgradera till Pro" */
  cta: string;
  /** The line under it: what it costs after, and that it can be cancelled any time */
  note: string;
  trial: boolean;
}

/**
 * What every paywall says (PremiumGate, ProLock, HistoryPanel, Fråga AI, comments, the event page):
 * the free trial first, when there is one, and that it can be cancelled. On the web the trial is
 * Stripe's (planFacts, check-subscription); in the app it is Apple's, for this Apple ID.
 */
export function useProOffer(): ProOffer {
  const webTrial = useTrialOffer();
  const app = isNativeApp();
  const [appTrial, setAppTrial] = useState<string | null>(null);
  useEffect(() => {
    if (!app) return;
    let live = true;
    appleTrial().then((t) => { if (live) setAppTrial(t); }).catch(() => {});
    return () => { live = false; };
  }, [app]);

  const canBuy = canSellPro();
  if (app) {
    return appTrial
      ? { canBuy, trial: true, cta: `Prova Pro gratis i ${periodLabel(appTrial, true)}`, note: 'Avsluta när du vill i App Store. Avslutar du innan provperioden är slut kostar det ingenting.' }
      : { canBuy, trial: false, cta: 'Se CrimeAlert Pro', note: 'Avsluta när du vill i App Store.' };
  }
  return webTrial
    ? { canBuy, trial: true, cta: `Prova Pro gratis i ${TRIAL_DAYS} dagar`, note: `Gratis i ${TRIAL_DAYS} dagar, sedan ${MONTHLY_KR} kr i månaden. Avsluta när du vill. Avslutar du innan dag ${TRIAL_DAYS} kostar det ingenting.` }
    : { canBuy, trial: false, cta: 'Uppgradera till Pro', note: `Från ${MONTHLY_KR} kr i månaden. Avsluta när du vill.` };
}
