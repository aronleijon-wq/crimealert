// Hands the database out, a page at a time, to the weekly backup on GitHub (.github/workflows/
// backup.yml, docs/backup.md): Lovable Cloud has no connection string, so the copy is made through
// here. Only with the BACKUP_TOKEN secret (sent as x-backup-token); everyone else gets 401.
//   ?list=1                    → the tables there are
//   ?table=<name>&page=<n>     → up to 1000 rows of a table (tables.ts), page 0 first
//   ?table=auth_users&page=<n> → the accounts (id, e-mail, dates, metadata), 1000 a page
import { createClient } from "npm:@supabase/supabase-js@2.97.0";
import { BACKUP_TABLES } from "./tables.ts";

const PAGE = 1000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** The same length and the same bytes, compared without stopping early */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("BACKUP_TOKEN") ?? "";
  if (secret.length < 24) return json({ error: "BACKUP_TOKEN saknas" }, 503);
  if (!sameSecret(req.headers.get("x-backup-token") ?? "", secret)) return json({ error: "unauthorized" }, 401);

  const url = new URL(req.url);
  if (url.searchParams.has("list")) return json({ tables: [...Object.keys(BACKUP_TABLES), "auth_users"] });

  const table = url.searchParams.get("table") ?? "";
  const page = Math.max(0, Math.floor(Number(url.searchParams.get("page") ?? "0")) || 0);
  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  if (table === "auth_users") {
    const { data, error } = await db.auth.admin.listUsers({ page: page + 1, perPage: PAGE });
    if (error) return json({ error: error.message }, 500);
    const rows = data.users.map((u) => ({
      id: u.id, email: u.email, phone: u.phone, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at,
      email_confirmed_at: u.email_confirmed_at, app_metadata: u.app_metadata, user_metadata: u.user_metadata,
    }));
    return json({ rows, more: rows.length === PAGE });
  }

  const order = BACKUP_TABLES[table];
  if (!order) return json({ error: "unknown table" }, 400);
  let query = db.from(table).select("*");
  for (const column of order) query = query.order(column, { ascending: true, nullsFirst: true });
  const { data, error } = await query.range(page * PAGE, page * PAGE + PAGE - 1);
  if (error) return json({ error: error.message }, 500);
  return json({ rows: data ?? [], more: (data?.length ?? 0) === PAGE });
});
