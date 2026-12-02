// Numbers per day, never names or e-mail addresses: new accounts, trials and paying customers that
// began, cancellations, and how many pay, how many are in a trial and the MRR at each day's end
// (_shared/dailyStats.ts). Two uses:
// - An admin asks for the days ({ days?: number }, up to 365). Only for admins.
// - The Monday schedule ({ mode: "weekly" }, migration 20261202090000_weekly_admin_report) mails the
//   owner a short summary of last week, once a week, on Mondays in Sweden. An admin can send it to
//   the owner at once with { mode: "weekly", test: true }.
// The mail goes to CrimeAlert's contact address (kontakt@crimealert.se, as in src/lib/company.ts),
// or ADMIN_REPORT_EMAIL when that secret is set, through Resend (RESEND_API_KEY).
import { createClient } from "npm:@supabase/supabase-js@2.97.0";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { fetchAppleBilling, type AppStoreKey } from "../_shared/appStore.ts";
import { fromApple, stripeMonthlyMinor, type StripeSubLike } from "../_shared/revenue.ts";
import { dailyStats, isMondayInSweden, lastWeek, weeklyReportEmail, type StatSub } from "../_shared/dailyStats.ts";
import { weekKey } from "../_shared/weeklySummary.ts";
import { RESEND_API } from "../_shared/newsletter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Db = ReturnType<typeof createClient>;

/** Where the Monday report goes: CrimeAlert's public contact address */
const REPORT_TO = "kontakt@crimealert.se";

/** When each account was made, and nothing else about it */
async function accountTimes(db: Db): Promise<number[]> {
  const out: number[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) out.push(Date.parse(u.created_at));
    if (data.users.length < 1000) break;
  }
  return out;
}

/** Every subscription, from Stripe (all of them) and Apple (those that give Pro now), as numbers */
async function subscriptions(db: Db, now: number, notes: string[]): Promise<StatSub[]> {
  const subs: StatSub[] = [];
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (stripeKey) {
    try {
      const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
      for await (const sub of stripe.subscriptions.list({ status: "all", limit: 100, expand: ["data.discounts"] })) {
        if (sub.status === "incomplete" || sub.status === "incomplete_expired") continue;
        const { monthlyMinor, currency } = stripeMonthlyMinor(sub as unknown as StripeSubLike);
        const start = sub.start_date ?? sub.created;
        subs.push({
          start: start * 1000,
          trialEnd: sub.trial_start && sub.trial_end ? sub.trial_end * 1000 : null,
          end: sub.ended_at ? sub.ended_at * 1000 : null,
          canceledAt: sub.canceled_at ? sub.canceled_at * 1000 : null,
          monthlyMinor: currency === "sek" ? monthlyMinor : 0,
        });
      }
    } catch (e) {
      console.error("admin-stats stripe:", e instanceof Error ? e.message : e);
      notes.push("Kunde inte läsa Stripe just nu, så webbens prenumerationer saknas.");
    }
  } else notes.push("Stripe-nyckeln saknas.");

  const { data: appleRows } = await db.from("apple_subscriptions").select("original_transaction_id")
    .eq("environment", "production").gt("expires_at", new Date(now).toISOString());
  const issuerId = Deno.env.get("APPSTORE_ISSUER_ID");
  const keyId = Deno.env.get("APPSTORE_KEY_ID");
  const privateKey = Deno.env.get("APPSTORE_PRIVATE_KEY");
  if (issuerId && keyId && privateKey) {
    const key: AppStoreKey = { issuerId, keyId, privateKey };
    const results = await Promise.allSettled((appleRows ?? []).map((r) => fetchAppleBilling(r.original_transaction_id, "production", key, now)));
    let failed = 0;
    for (const r of results) {
      if (r.status === "rejected") { failed += 1; continue; }
      const b = r.value;
      const rev = b && fromApple(b);
      if (!b || !rev || !b.startedAt) continue;
      subs.push({
        start: Date.parse(b.startedAt),
        trialEnd: b.freeTrial && b.expiresAt ? Date.parse(b.expiresAt) : null,
        end: null,
        // Apple does not say when auto-renew was turned off
        canceledAt: null,
        monthlyMinor: rev.currency === "sek" ? rev.monthlyMinor : 0,
      });
    }
    if (failed) notes.push(`${failed} Apple-prenumerationer kunde inte läsas just nu.`);
  } else if (appleRows?.length) notes.push("Apples nycklar saknas, så köp i appen räknas inte.");
  return subs;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({})) as { mode?: string; test?: boolean; days?: number };
  const now = Date.now();

  // An admin, or no one (the schedule calls with the public key)
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: userData } = await db.auth.getUser(token);
  const caller = userData?.user;
  const isAdmin = caller
    ? Boolean((await db.from("user_roles").select("role").eq("user_id", caller.id).eq("role", "admin").maybeSingle()).data)
    : false;

  if (body.mode === "weekly") {
    const test = Boolean(body.test);
    if (test && !isAdmin) return json({ error: "Bara för admin" }, 403);
    if (!test && !isMondayInSweden(now)) return json({ sent: false, reason: "not_monday" });
    const to = Deno.env.get("ADMIN_REPORT_EMAIL") || REPORT_TO;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ sent: false, reason: "RESEND_API_KEY saknas" });
    const logKey = `weekly-report:${weekKey(now)}`;
    if (!test) {
      const { data: told } = await db.from("admin_alert_log").select("key").eq("key", logKey).maybeSingle();
      if (told) return json({ sent: false, reason: "already_sent" });
    }
    const notes: string[] = [];
    const days = dailyStats(await accountTimes(db), await subscriptions(db, now, notes), now, 21);
    const week = lastWeek(days, now);
    if (!week) return json({ sent: false, reason: "no_week" }, 500);
    const mail = weeklyReportEmail(week, notes);
    const res = await fetch(`${RESEND_API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: Deno.env.get("ADMIN_ALERT_FROM") || "CrimeAlert <notiser@crimealert.se>", to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
    });
    if (!res.ok) {
      console.error("[admin-stats] Resend", res.status, (await res.text()).slice(0, 300));
      return json({ sent: false, reason: "resend_failed" }, 502);
    }
    if (!test) await db.from("admin_alert_log").upsert({ key: logKey }, { onConflict: "key", ignoreDuplicates: true });
    return json({ sent: true, week: week.week });
  }

  if (!caller) return json({ error: "Inte inloggad" }, 401);
  if (!isAdmin) return json({ error: "Bara för admin" }, 403);
  const count = Math.min(365, Math.max(1, Math.round(Number(body.days) || 30)));
  const notes: string[] = [];
  const days = dailyStats(await accountTimes(db), await subscriptions(db, now, notes), now, count);
  return json({
    generated_at: new Date(now).toISOString(),
    notes: [
      ...notes,
      "Pro räknar betalande prenumerationer på webben och i appen. Pro från inbjudningar och gratis Pro räknas inte.",
      "Från appen finns bara prenumerationer som gäller nu, så bakåt i tiden saknas de som har slutat.",
    ],
    days,
  });
});
