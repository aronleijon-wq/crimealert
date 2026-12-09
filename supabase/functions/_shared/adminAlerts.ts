// A daily e-mail to the owner at 22 (Swedish time): how many made an account that day, and who
// started Pro (admin-alerts). Each subscription is told about once (admin_alert_log); the first
// run only notes what is there, so the owner is not sent the whole history.

export interface NewPro {
  email: string;
  at: string | null;
  via: 'Webben' | 'Apple';
  /** "Provperiod" or "Betalar" */
  kind: 'Provperiod' | 'Betalar';
  plan: 'Månad' | 'År' | null;
}

/** The key in admin_alert_log for an account or a subscription */
export const alertKey = (kind: 'stripe' | 'apple', id: string) => `${kind}:${id}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The hour in Sweden, 0–23: the summary goes out at 22 */
export const swedishHour = (now: number) =>
  Number(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));

/** The day's summary: how many new accounts, and each new Pro. Sent also on a quiet day. */
export function dailyEmail(now: number, accounts: number, pros: NewPro[]): { subject: string; text: string; html: string } {
  const day = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long', day: 'numeric', month: 'long' });
  const subject = `CrimeAlert idag: ${plural(accounts, 'nytt konto', 'nya konton')}, ${pros.length ? plural(pros.length, 'ny Pro', 'nya Pro') : 'ingen ny Pro'}`;
  const proLine = (p: NewPro) => `${p.email} · ${p.kind}${p.plan ? `, ${p.plan.toLowerCase()}` : ''} · via ${p.via}${p.at ? ` · ${time(p.at)}` : ''}`;
  const text = [
    `Sammanfattning för ${day}`,
    `Nya konton sedan 00: ${accounts}`,
    pros.length ? `Ny Pro:\n${pros.map((p) => `- ${proLine(p)}`).join('\n')}` : 'Ny Pro: ingen',
    'Alla siffror finns på crimealert.se/admin.',
  ].join('\n\n');
  const stat = (label: string, value: string) =>
    `<td style="padding:14px 18px;border:1px solid #e5e5e5;border-radius:10px"><div style="font:12px Inter,Arial,sans-serif;color:#666">${label}</div><div style="font:700 26px Inter,Arial,sans-serif;color:#111">${value}</div></td>`;
  const html = `<div style="color:#111;font:14px/1.6 Inter,Arial,sans-serif">
<p style="margin:0 0 14px;color:#666">Sammanfattning för ${esc(day)}</p>
<table cellpadding="0" cellspacing="8" style="border-collapse:separate;margin-left:-8px"><tr>${stat('Nya konton sedan 00', String(accounts))}${stat('Ny Pro', String(pros.length))}</tr></table>
${pros.length ? `<h3 style="margin:18px 0 8px;font:600 15px Inter,Arial,sans-serif">Ny Pro</h3><ul style="margin:0;padding-left:18px">${pros.map((p) => `<li>${esc(proLine(p))}</li>`).join('')}</ul>` : ''}
<p style="margin-top:22px;font-size:13px;color:#666">Alla siffror finns på <a href="https://crimealert.se/admin">crimealert.se/admin</a>.</p></div>`;
  return { subject, text, html };
}

/** How a Stripe subscription that just began is described; null when it gives no Pro */
export function proFromStripe(sub: {
  status: string;
  created?: number | null;
  customer?: string | { email?: string | null; deleted?: boolean } | null;
  items: { data: { price: { recurring?: { interval: string } | null } }[] };
}): NewPro | null {
  const kind = sub.status === 'trialing' ? 'Provperiod' : sub.status === 'active' ? 'Betalar' : null;
  if (!kind) return null;
  const email = typeof sub.customer === 'object' && sub.customer && !sub.customer.deleted ? sub.customer.email ?? '' : '';
  const interval = sub.items.data[0]?.price.recurring?.interval;
  return {
    email: email || '(okänd e-post)',
    at: sub.created ? new Date(sub.created * 1000).toISOString() : null,
    via: 'Webben',
    kind,
    plan: interval === 'month' ? 'Månad' : interval === 'year' ? 'År' : null,
  };
}
