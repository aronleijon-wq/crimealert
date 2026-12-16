// Every account for the admin page's "Användare och rapporter" (components/admin/UsersPanel):
// e-mail, the name shown with comments, when it was made and last signed in, how many citizen
// reports and comments it has written, and whether it is shut out from writing (posting_bans).
// Only for signed-in admins (user_roles). The admin page itself shuts out, lets back in and
// deletes reports; the database's rules allow admins that (migration 20261020200000_moderation).
import { createClient } from "npm:@supabase/supabase-js@2.97.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Db = ReturnType<typeof createClient>;

/** Every row of a table's few columns, a thousand at a time */
async function readAll<T>(db: Db, table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return rows;
  }
}

const countBy = (rows: { user_id: string | null }[]) => {
  const counts = new Map<string, number>();
  for (const r of rows) if (r.user_id) counts.set(r.user_id, (counts.get(r.user_id) ?? 0) + 1);
  return counts;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user: caller } } = await db.auth.getUser(token);
    if (!caller) return json({ error: "Logga in" }, 401);
    const { data: role } = await db.from("user_roles").select("role").eq("user_id", caller.id).eq("role", "admin").maybeSingle();
    if (!role) return json({ error: "Bara för admin" }, 403);

    const users: { id: string; email?: string | null; created_at: string; last_sign_in_at?: string | null }[] = [];
    for (let page = 1; ; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      users.push(...data.users);
      if (data.users.length < 1000) break;
    }
    const [profiles, reports, comments, bans] = await Promise.all([
      readAll<{ id: string; display_name: string | null }>(db, "profiles", "id, display_name"),
      readAll<{ user_id: string | null }>(db, "community_reports", "user_id"),
      readAll<{ user_id: string | null }>(db, "incident_comments", "user_id"),
      readAll<{ user_id: string; created_at: string }>(db, "posting_bans", "user_id, created_at"),
    ]);
    const nameOf = new Map(profiles.map((p) => [p.id, (p.display_name ?? "").trim() || null]));
    const reportCount = countBy(reports);
    const commentCount = countBy(comments);
    const bannedAt = new Map(bans.map((b) => [b.user_id, b.created_at]));

    const list = users
      .map((u) => ({
        id: u.id,
        email: u.email ?? "",
        name: nameOf.get(u.id) ?? null,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
        reports: reportCount.get(u.id) ?? 0,
        comments: commentCount.get(u.id) ?? 0,
        banned_at: bannedAt.get(u.id) ?? null,
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return json({ users: list });
  } catch (e) {
    console.error("[admin-users]", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
