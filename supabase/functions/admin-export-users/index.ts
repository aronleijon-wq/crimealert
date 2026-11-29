import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.97.0";
import { FREE_PREMIUM_EMAILS, proUntilActive } from "../_shared/premium.ts";

// Body { filter: "no_pro" }: only accounts without Pro now (for an offer mail), and never those
// who said no to e-mails (email_optouts). Pro = pro_status (Stripe, Apple and invites, as
// check-subscription keeps it), an active Apple subscription, or the free Pro list.
async function proUserIds(db: ReturnType<typeof createClient>, now: number): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from("pro_status").select("user_id, pro_until").range(from, from + 999);
    for (const r of (data ?? []) as { user_id: string; pro_until: string | null }[]) if (proUntilActive(r.pro_until, now)) ids.add(r.user_id);
    if (!data || data.length < 1000) break;
  }
  const { data: apple } = await db.from("apple_subscriptions").select("user_id").gt("expires_at", new Date(now).toISOString());
  for (const r of (apple ?? []) as { user_id: string }[]) ids.add(r.user_id);
  return ids;
}

async function optedOutIds(db: ReturnType<typeof createClient>): Promise<Set<string>> {
  const { data, error } = await db.from("email_optouts").select("user_id");
  // Before the lifecycle e-mails' migration the table is not there: nobody has opted out then
  return new Set(error ? [] : ((data ?? []) as { user_id: string }[]).map((r) => r.user_id));
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    // Verify caller is admin via user_roles table
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user: caller }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !caller) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleData) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const noPro = body?.filter === "no_pro";
    const now = Date.now();
    const [pro, optedOut] = noPro ? await Promise.all([proUserIds(supabaseAdmin, now), optedOutIds(supabaseAdmin)]) : [new Set<string>(), new Set<string>()];

    // Fetch all users using pagination
    const allUsers: { email: string; created_at: string }[] = [];
    let page = 1;
    const perPage = 1000;

    while (true) {
      const { data: { users }, error } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });

      if (error) throw error;
      if (!users || users.length === 0) break;

      for (const u of users) {
        if (u.email && !(noPro && (pro.has(u.id) || optedOut.has(u.id) || FREE_PREMIUM_EMAILS.includes(u.email.toLowerCase())))) {
          allUsers.push({
            email: u.email,
            created_at: u.created_at,
          });
        }
      }

      if (users.length < perPage) break;
      page++;
    }

    // Build CSV
    const csvLines = ["email,created_at"];
    for (const u of allUsers) {
      csvLines.push(`${u.email},${u.created_at}`);
    }

    return new Response(JSON.stringify({ users: allUsers, csv: csvLines.join("\n"), total: allUsers.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("admin-export-users error:", err);
    return new Response(JSON.stringify({ error: "Ett serverfel inträffade" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
