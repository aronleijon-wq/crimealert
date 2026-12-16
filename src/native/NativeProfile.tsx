import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, FileText, Gift, Info, LogIn, Mail, MessageSquareHeart, MessagesSquare, Shield, Star, UserRound } from 'lucide-react';
import BlockedUsers from '@/components/account/BlockedUsers';
import DeleteAccount from '@/components/account/DeleteAccount';
import { planLabel } from '@/components/account/plans';
import { CONTACT_EMAIL } from '@/components/landing/faqItems';
import { useAuth } from '@/hooks/useAuth';
import { useIsPremium } from '@/hooks/useIsPremium';
import { useSEO } from '@/hooks/useSEO';
import { canSellPro, hasAppDesign13 } from '@/lib/native';
import { supabase } from '@/integrations/supabase/client';
import { BLOCKED_WORDS_MESSAGE, hasBlockedWords, isBlockedWordsError } from '@/lib/moderation';
import { APP_STORE_REVIEW_URL } from '@/lib/appStoreLink';
import { TRUSTPILOT_REVIEW_URL } from '@/lib/trustpilot';
import { Row, Screen, Section } from './ui';
import FeedbackSheet from './FeedbackSheet';
import { readNudges, saveNudges } from './nudges';
import ProCard from './ProCard';
import PlacesSection from './PlacesSection';
import { useWatchPlaces } from '@/hooks/useWatchPlaces';
import { useMyContributions } from '@/hooks/useMyContributions';
import { INVITE_DAYS } from '@/lib/invite';

/** "Pro t.o.m. 2026-12-01" → "t.o.m. 2026-12-01", "Provperiod t.o.m. …" → "provperiod t.o.m. …", plain "Pro" → nothing */
const proPlan = (label: string) => label.replace(/^Pro ?/, '').replace(/^Provperiod/, 'provperiod') || undefined;

/** Changing the name shown with comments, as an iOS alert with a text field */
const NameSheet = ({ userId, current, onDone }: { userId: string; current: string; onDone: (name: string | null) => void }) => {
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const name = draft.trim().slice(0, 30);
    if (!name) return;
    if (hasBlockedWords(name)) { setError(BLOCKED_WORDS_MESSAGE); return; }
    setSaving(true);
    const { error: e } = await supabase.from('profiles').upsert({ id: userId, display_name: name });
    setSaving(false);
    if (e) { setError(isBlockedWordsError(e) ? BLOCKED_WORDS_MESSAGE : 'Kunde inte spara. Försök igen.'); return; }
    onDone(name);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Användarnamn" className="ios fixed inset-0 z-[3000] flex items-center justify-center bg-black/50 px-12">
      <div className="w-full max-w-[270px] overflow-hidden rounded-[14px] bg-[#2c2c2e]/95 text-center backdrop-blur-xl">
        <div className="px-4 pb-4 pt-5">
          <p className="text-[17px] font-semibold">Användarnamn</p>
          <p className="mt-1 text-[13px] text-white/80">Visas vid dina kommentarer.</p>
          <input autoFocus value={draft} maxLength={30} onChange={(e) => { setDraft(e.target.value); setError(null); }} onKeyDown={(e) => e.key === 'Enter' && save()} className="mt-3 h-8 w-full rounded-[7px] border border-white/10 bg-[#1c1c1e] px-2 text-[15px] text-white outline-none" />
          {error && <p className="mt-2 text-[13px] text-[#ff453a]">{error}</p>}
        </div>
        <div className="flex border-t border-white/15">
          <button type="button" onClick={() => onDone(null)} className="h-11 flex-1 border-r border-white/15 text-[17px] text-[#ff453a]">Avbryt</button>
          <button type="button" onClick={save} disabled={saving || !draft.trim()} className="h-11 flex-1 text-[17px] font-semibold text-[#ff453a] disabled:opacity-50">Spara</button>
        </div>
      </div>
    </div>
  );
};

// The username, remembered on this device: the profile shows it at once on every visit instead
// of the e-mail's name for the moment the profile takes to load
const NAME_KEY = (userId: string) => `ca-profile-name:${userId}`;
const rememberedName = (userId: string): string | null => {
  try { return localStorage.getItem(NAME_KEY(userId)); } catch { return null; }
};
const rememberName = (userId: string, name: string) => {
  try { localStorage.setItem(NAME_KEY(userId), name); } catch { /* private mode: loads each time */ }
};

/** Profil in the iPhone app: the account and settings, as in the Settings app. */
const NativeProfile = () => {
  useSEO({ title: 'Profil | CrimeAlert', description: 'Ditt konto.', noindex: true });
  const navigate = useNavigate();
  const { user, subscription, signOut } = useAuth();
  const { isPremium } = useIsPremium();
  // Null until known: then the name line stays empty rather than showing another name first
  const [name, setName] = useState<string | null>(() => (user ? rememberedName(user.id) : null));
  const [editing, setEditing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const watch = useWatchPlaces();
  const mine = useMyContributions(user?.id);

  useEffect(() => {
    if (!user) return;
    setName(rememberedName(user.id));
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle().then(({ data, error }) => {
      if (error) { setName((n) => n ?? ''); return; }
      const found = data?.display_name ?? '';
      rememberName(user.id, found);
      setName(found);
    });
  }, [user]);

  const leave = async () => {
    setSigningOut(true);
    try { await signOut(); } finally { setSigningOut(false); }
    navigate('/karta');
  };

  const about = (
    <>
      <Section header="Hjälp">
        <Row icon={MessageSquareHeart} label="Tyck till" detail="Vad ska vi göra bättre?" onClick={() => setFeedback(true)} />
        <Row icon={Mail} label="Kontakta oss" href={`mailto:${CONTACT_EMAIL}?subject=CrimeAlert`} />
        <Row icon={Star} label="Betygsätt i App Store" detail="Hjälper fler att hitta appen" href={APP_STORE_REVIEW_URL} />
        <Row icon={Star} label="Omdöme på Trustpilot" href={TRUSTPILOT_REVIEW_URL} />
      </Section>
      <Section header="Om CrimeAlert">
        <Row icon={Info} label="Om oss" to="/om-oss" />
        <Row icon={FileText} label="Användarvillkor" to="/villkor" />
        <Row icon={Shield} label="Sekretesspolicy" to="/sekretesspolicy" />
      </Section>
      {feedback && (
        <FeedbackSheet onClose={() => setFeedback(false)} onSent={() => saveNudges({ ...readNudges(), feedbackSentAt: Date.now() })} />
      )}
    </>
  );

  if (!user) {
    return (
      <Screen title="Profil">
        <Section footer="Med ett gratis konto väljer du kommuner att bevaka och får notiser.">
          <Row icon={LogIn} label="Logga in eller skapa konto" to="/auth" />
        </Section>
        {/* Notiser is here whether signed in or not; without an account it says what one gives */}
        <Section header="Notiser">
          <Row icon={Bell} label="Notiser" detail="Få veta när något händer där du bor" to="/alerts" />
        </Section>
        <ProCard isPremium={false} canBuy={canSellPro()} />
        {about}
      </Screen>
    );
  }

  const shown = name === null ? '' : name || user.email?.split('@')[0] || 'Ditt konto';

  return (
    <Screen title="Profil">
      <Section>
        <div className="flex items-center gap-3.5 px-4 py-3">
          <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-[#ff453a] text-[26px] font-semibold text-white">
            {shown.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[20px] font-semibold">{shown || '\u00a0'}</span>
            <span className="block truncate text-[15px] text-[rgba(235,235,245,0.6)]">{user.email}</span>
            {isPremium && (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[rgba(255,214,10,0.4)] bg-[rgba(255,214,10,0.12)] px-2 py-0.5 text-[12px] font-semibold text-[#ffd60a]">
                <Star className="h-3 w-3 fill-current" aria-hidden />CrimeAlert Pro
              </span>
            )}
          </span>
        </div>
        {/* What they have added, once there is something: reports, photos, comments */}
        {mine && mine.reports + mine.comments > 0 && (
          <div className="grid grid-cols-3 border-t border-[rgba(84,84,88,0.65)]">
            {([['Rapporter', mine.reports], ['Foton', mine.photos], ['Kommentarer', mine.comments]] as const).map(([label, n], i) => (
              <div key={label} className={`py-3 text-center ${i ? 'border-l border-[rgba(84,84,88,0.65)]' : ''}`}>
                <span className="block text-[20px] font-semibold tabular-nums">{n}</span>
                <span className="block text-[13px] text-[rgba(235,235,245,0.6)]">{label}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <ProCard isPremium={isPremium} plan={isPremium ? proPlan(planLabel(true, subscription)) : undefined} canBuy={canSellPro()} />

      {/* Home, work, school with their distances: the same as on Notiser, here at hand */}
      <PlacesSection isPremium={isPremium} watch={watch} />
      {/* From app version 1.3 (NativeInvite) */}
      {hasAppDesign13() && (
        <Section>
          <Row icon={Gift} label="Bjud in vänner" detail={`${INVITE_DAYS} dagar Pro till er båda`} to="/bjud-in" />
        </Section>
      )}

      {/* From 1.3 Notiser is no longer a tab of its own (screens.ts) */}
      {hasAppDesign13() && (
        <Section header="Notiser">
          <Row icon={Bell} label="Notiser" detail="Kommuner, platser och vad du vill veta" to="/alerts" />
          <Row icon={MessagesSquare} label="Chattar" detail="Prata med grannarna i din kommun" to="/chattar" />
        </Section>
      )}

      <Section header="Konto">
        <Row icon={UserRound} label="Användarnamn" value={name === null ? '' : name || 'Inget'} onClick={() => setEditing(true)} />
      </Section>

      <Section header="Integritet">
        <BlockedUsers userId={user.id} />
      </Section>

      {about}

      <Section>
        <Row label={signingOut ? 'Loggar ut…' : 'Logga ut'} destructive center onClick={leave} />
      </Section>
      <div className="mt-6"><DeleteAccount /></div>

      {editing && <NameSheet userId={user.id} current={name ?? ''} onDone={(n) => { if (n !== null) { setName(n); rememberName(user.id, n); } setEditing(false); }} />}
    </Screen>
  );
};

export default NativeProfile;
