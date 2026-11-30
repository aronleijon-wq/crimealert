import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, MessagesSquare } from 'lucide-react';
import CommentThread from '@/components/feed/CommentThread';
import { useAuth } from '@/hooks/useAuth';
import { signinUrl, signupUrl } from '@/lib/afterSignIn';
import FollowButton from '@/components/community/FollowButton';

interface DiscussionProps {
  /** The thread: an event's id, or "kommun:nacka" (kommunThreadId) for a kommun's discussion */
  threadId: string;
  title: string;
  intro: string;
  /** Scroll here when the page opens, as a reply notification asks (?chatt=1) */
  focus?: boolean;
  /** A way on, last in the card: the kommun's own discussion */
  more?: { to: string; label: ReactNode };
  /** Show "Följ" in the header (an event's comments) */
  follow?: boolean;
}

/** What a conversation looks like, for those not signed in: shapes, no one's words */
const PREVIEW = [
  { color: '#ff9f0a', w: '78%' },
  { color: '#0a84ff', w: '56%' },
  { color: '#30d158', w: '66%' },
];

/**
 * Comments under an event or in a kommun's discussion. The same comments, moderation and reply
 * notifications as in the feed; reading them needs an account, so those signed out see the shape
 * of a conversation and the way in (back to this spot after signing in).
 */
const Discussion = ({ threadId, title, intro, focus = false, more, follow = false }: DiscussionProps) => {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const [count, setCount] = useState<number | null>(null);
  const here = `${pathname}${search}#chatt`;

  useEffect(() => {
    if (focus) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);

  return (
    <section
      ref={ref}
      id="chatt"
      className="mt-10 scroll-mt-4 overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card"
      aria-labelledby={`${threadId}-chatt`}
    >
      <div className="flex items-center gap-3 px-4 pb-1 pt-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <MessagesSquare className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${threadId}-chatt`} className="flex items-center gap-2 text-[17px] font-bold leading-tight text-foreground">
            {title}
            {count ? <span className="rounded-full bg-[hsl(var(--ca-panel-2))] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-muted-foreground">{count}</span> : null}
          </h2>
          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{intro}</p>
        </div>
        {follow && (
          <div className="flex shrink-0 flex-wrap justify-end">
            <FollowButton
              incidentId={threadId}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[hsl(var(--ca-line-strong))] px-3.5 text-[13px] font-semibold text-foreground transition hover:border-primary/50"
            />
          </div>
        )}
      </div>

      <div className="px-4 pb-4">
        {user ? (
          <CommentThread itemId={threadId} onCountChange={setCount} />
        ) : (
          <div className="relative mt-3 overflow-hidden rounded-xl border border-[hsl(var(--ca-line))] bg-[hsl(var(--ca-panel-2))]">
            <ul className="space-y-4 px-4 py-5 opacity-90 blur-[2.5px]" aria-hidden>
              {PREVIEW.map((p) => (
                <li key={p.w} className="flex items-center gap-2.5">
                  <span className="h-8 w-8 shrink-0 rounded-full" style={{ background: p.color }} />
                  <span className="flex-1 space-y-1.5">
                    <span className="block h-2.5 w-20 rounded-full bg-foreground/40" />
                    <span className="block h-2.5 rounded-full bg-foreground/20" style={{ width: p.w }} />
                  </span>
                </li>
              ))}
            </ul>
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/55 px-5 text-center">
              <p className="text-[15px] font-semibold text-foreground">Var med i samtalet</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">Läs vad grannarna såg och skriv själv. Gratis.</p>
              <Link
                to={signupUrl(here)}
                className="mt-3 inline-flex h-10 items-center rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition active:scale-[0.97]"
              >
                Skapa konto
              </Link>
              <Link to={signinUrl(here)} className="mt-2 text-[13px] text-muted-foreground">
                Har du konto? <span className="font-semibold text-foreground underline underline-offset-2">Logga in</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {more && (
        <Link
          to={more.to}
          className="flex items-center gap-3 border-t border-[hsl(var(--ca-line))] px-4 py-3.5 text-[14px] font-medium text-foreground transition hover:bg-[hsl(var(--ca-panel-2))]"
        >
          <span className="min-w-0 flex-1">{more.label}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      )}
    </section>
  );
};

export default Discussion;
