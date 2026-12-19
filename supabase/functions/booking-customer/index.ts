// Customer sign-up for the M14 Force booking site.
// Customer accounts use their own sign-in address (<phone>@customer.m14force.app) and the bk_customers table,
// so they never mix with staff (bk_staff) or clock-in (profiles) accounts.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const normPhone = (p: unknown) => {
  let d = String(p ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "6" + d;
  return d.length >= 9 && d.length <= 15 ? d : null;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => ({}));
    if (body?.action !== "signup") return json({ error: "action" }, 400);
    const phone = normPhone(body.phone);
    const name = String(body.name ?? "").trim().slice(0, 120);
    const email = String(body.email ?? "").trim().slice(0, 160) || null;
    const password = String(body.password ?? "");
    if (!name) return json({ error: "name" }, 400);
    if (!phone) return json({ error: "phone" }, 400);
    if (password.length < 6 || password.length > 72) return json({ error: "password" }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "email" }, 400);
    // Simple brake on mass sign-ups.
    const since = new Date(Date.now() - 10 * 60e3).toISOString();
    const { count } = await sb.from("bk_customers").select("user_id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) >= 30) return json({ error: "busy" }, 429);
    const { data, error } = await sb.auth.admin.createUser({
      email: `${phone}@customer.m14force.app`, password, email_confirm: true, user_metadata: { kind: "customer" },
    });
    if (error || !data?.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? "");
      return json({ error: exists ? "exists" : "create" }, 400);
    }
    const { error: e2 } = await sb.from("bk_customers").insert({ user_id: data.user.id, name, phone, email, marketing_ok: body.marketing_ok === true });
    if (e2) {
      await sb.auth.admin.deleteUser(data.user.id);
      return json({ error: /duplicate/i.test(e2.message) ? "exists" : "create" }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    return json({ error: "server" }, 500);
  }
});
