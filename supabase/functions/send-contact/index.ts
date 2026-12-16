import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

/** Messages a whole hour may bring in, from everyone together */
const MAX_PER_HOUR = 30;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { name, email, message } = await req.json();

    // Server-side validation
    if (typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string') {
      return new Response(JSON.stringify({ error: "Invalid field types" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const trimName = name.trim().slice(0, 100);
    const trimEmail = email.trim().slice(0, 255);
    const trimMessage = message.trim().slice(0, 1000);

    if (!trimName || !trimEmail || !trimMessage) {
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Basic email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimEmail)) {
      return new Response(JSON.stringify({ error: "Invalid email" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Anyone can send, so a flood is stopped: at most MAX_PER_HOUR messages an hour in all, and
    // one a minute from the same address
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const minuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
    const [{ count: lastHour }, { count: sameSender }] = await Promise.all([
      supabaseAdmin.from("contact_messages").select("id", { count: "exact", head: true }).gte("created_at", hourAgo),
      supabaseAdmin.from("contact_messages").select("id", { count: "exact", head: true }).eq("email", trimEmail).gte("created_at", minuteAgo),
    ]);
    if ((lastHour ?? 0) >= MAX_PER_HOUR || (sameSender ?? 0) > 0) {
      return new Response(JSON.stringify({ error: "För många meddelanden just nu. Försök igen om en stund." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error } = await supabaseAdmin
      .from("contact_messages")
      .insert({ name: trimName, email: trimEmail, message: trimMessage });

    if (error) {
      console.error("Insert error:", error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Unexpected error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
