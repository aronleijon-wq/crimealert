// What the plans give and cost, in one place for everything that tells it: the website and the app
// (components/account/plans), the server (premium, police-events, ask-crimealert) and the e-mails
// (lifecycleEmails). Change a price, a limit or what Pro gives here and they all follow.
// No imports, so both the website and the edge functions can use it.

/** Must match the active prices in Stripe (create-checkout charges whatever is active there) */
export const MONTHLY_KR = 19;
export const YEARLY_KR = 199;

/** Free accounts see Polisen's events, on the map and as notifications, this many minutes late */
export const FREE_DELAY_MINUTES = 15;

/** Kommuner a free account may watch (notification_preferences, guarded in the database too); Pro has no limit */
export const FREE_KOMMUN_LIMIT = 2;

/** Fråga AI: questions a day without Pro, and with Pro (a roof so no one can run up the cost) */
export const FREE_QUESTIONS_PER_DAY = 1;
/** "1 fråga", "3 frågor" */
export const questionsText = (n: number) => `${n} ${n === 1 ? 'fråga' : 'frågor'}`;
export const PRO_QUESTIONS_PER_DAY = 10;
/** Pro's first questions each day get the larger model (Sonnet); Premium (coming) is to get 5 */
export const PRO_BETTER_PER_DAY = 3;

/** Invite a friend (migration 20261107090000_invites.sql, kept by the database): days of Pro per friend, for up to this many friends */
export const INVITE_DAYS = 7;
export const INVITE_MAX_FRIENDS = 8;

/** Days of Pro a first-time subscriber gets before the first payment, usually (0 turns the trial off) */
export const NORMAL_TRIAL_DAYS = 7;
/** During Black Week, through 30 November 2026 (Swedish time), a month instead */
export const BLACK_WEEK_TRIAL_DAYS = 30;
export const BLACK_WEEK_ENDS = Date.parse('2026-12-01T00:00:00+01:00');
export const isBlackWeek = (now = Date.now()) => now < BLACK_WEEK_ENDS;
/** From the night before the last day of Black Week (Monday 30 November 2026) the offer is called Cyber Monday */
export const CYBER_MONDAY_STARTS = Date.parse('2026-11-29T00:00:00+01:00');
/** What the offer is called on the site and in the app: "Black Week", on its last day "Cyber Monday" */
export const offerName = (now = Date.now()) => (now >= CYBER_MONDAY_STARTS && now < BLACK_WEEK_ENDS ? '🚨CYBER MONDAY🚨' : 'Black Week');
/** Days of Pro a first-time subscriber gets before the first payment, at `now` */
export const trialDays = (now = Date.now()) => (isBlackWeek(now) ? BLACK_WEEK_TRIAL_DAYS : NORMAL_TRIAL_DAYS);
/** Whether Pro is offered with a free trial at `now` */
export const hasTrial = (now = Date.now()) => trialDays(now) > 0;

export type ProFeatureKey = 'live' | 'push' | 'kommuner' | 'description' | 'details' | 'reported' | 'analysis' | 'export' | 'ask' | 'noAds';

/** What Pro adds, as the code gates it (police-events, send-push-notifications, IncidentDetail, Analysis, ExportData, ask-crimealert; reported: the database, migration 20261209090000) */
export const PRO_FEATURE_TEXTS: { key: ProFeatureKey; text: string; short: string }[] = [
  { key: 'live', text: `Polisens händelser direkt, utan ${FREE_DELAY_MINUTES} minuters fördröjning`, short: `Händelser direkt, utan ${FREE_DELAY_MINUTES} min väntan` },
  { key: 'push', text: 'Notiser direkt när något händer i dina kommuner', short: 'Notiser direkt i dina kommuner' },
  { key: 'kommuner', text: `Bevaka fler än ${FREE_KOMMUN_LIMIT} kommuner`, short: `Fler än ${FREE_KOMMUN_LIMIT} kommuner` },
  { key: 'description', text: 'Hela beskrivningen av varje händelse', short: 'Hela beskrivningen av varje händelse' },
  { key: 'details', text: 'Risknivå, status, Polisens kategori och platsens precision', short: 'Risknivå, status och kategori' },
  { key: 'reported', text: 'Alla anmälda brott per kommun, månad för månad, inte bara Polisens publicerade händelser', short: 'Alla anmälda brott per kommun' },
  { key: 'analysis', text: 'Analys och statistik per kommun, upp till 60 dagar bakåt', short: 'Analys och statistik, 60 dagar bakåt' },
  { key: 'export', text: 'Export till PDF och CSV', short: 'Export till PDF och CSV' },
  { key: 'ask', text: `Fråga AI ${questionsText(PRO_QUESTIONS_PER_DAY)} per dag, med utförligare svar (${questionsText(FREE_QUESTIONS_PER_DAY)} per dag utan Pro)`, short: `Fråga AI ${questionsText(PRO_QUESTIONS_PER_DAY)} per dag` },
];
/** When the free plan shows ads, Pro also promises none */
export const NO_ADS_FEATURE = { key: 'noAds' as const, text: 'Ingen reklam', short: 'Ingen reklam' };

/** Premium, coming (Prisplan and the app's Pro page show it with "Anmäl intresse"): planned price and what it adds to Pro */
export const PREMIUM_MONTHLY_KR = 39;
/** Premium starts with a free trial too */
export const PREMIUM_TRIAL_DAYS = 7;
export const PREMIUM_FEATURE_TEXTS: string[] = [
  'Analys runt din adress, med valfri radie',
  '12 månaders historik och jämförelse med i fjol',
  'Fler utförliga svar från Fråga AI',
  'Månadsrapport för din kommun som PDF',
  'Premium-märke i chattarna',
];

