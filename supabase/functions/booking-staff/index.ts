// Booking-only customer service accounts for M14 Force.
// Only a clock-in admin (profiles.role = 'admin') can call this. It never touches clock-in users:
// it creates new sign-ins, and only changes or removes users listed in bk_staff.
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
const mail = (phone: string) => `${phone}@m14force.app`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    const { data: me } = await sb.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
    if (me?.role !== "admin") return json({ error: "forbidden" }, 403);

    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const staffRow = async (id: string) =>
      (await sb.from("bk_staff").select("user_id").eq("user_id", id).maybeSingle()).data;

    if (action === "list") {
      const { data, error } = await sb.from("bk_staff").select("user_id,name,phone,active,created_at").order("created_at");
      return error ? json({ error: "list", detail: error.message }, 400) : json({ staff: data });
    }
    if (action === "create") {
      const phone = normPhone(body.phone);
      const name = String(body.name ?? "").trim().slice(0, 60);
      const password = String(body.password ?? "");
      if (!name) return json({ error: "name" }, 400);
      if (!phone) return json({ error: "phone" }, 400);
      if (password.length < 6) return json({ error: "password" }, 400);
      const { data, error } = await sb.auth.admin.createUser({ email: mail(phone), password, email_confirm: true });
      if (error || !data?.user) {
        const exists = /already|registered|exists/i.test(error?.message ?? "");
        return json({ error: exists ? "exists" : "create", detail: error?.message }, 400);
      }
      const { error: e2 } = await sb.from("bk_staff").insert({ user_id: data.user.id, name, phone });
      if (e2) {
        await sb.auth.admin.deleteUser(data.user.id);
        return json({ error: /duplicate/i.test(e2.message) ? "exists" : "create", detail: e2.message }, 400);
      }
      return json({ id: data.user.id });
    }
    const id = String(body.id ?? "");
    if (!id || !(await staffRow(id))) return json({ error: "not_staff" }, 400);
    if (action === "password") {
      const password = String(body.password ?? "");
      if (password.length < 6) return json({ error: "password" }, 400);
      const { error } = await sb.auth.admin.updateUserById(id, { password });
      return error ? json({ error: "update", detail: error.message }, 400) : json({ ok: true });
    }
    if (action === "remove") {
      const { error } = await sb.auth.admin.deleteUser(id); // bk_staff row goes with it (on delete cascade)
      return error ? json({ error: "delete", detail: error.message }, 400) : json({ ok: true });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    return json({ error: "server", detail: String((e as Error)?.message ?? e) }, 500);
  }
});
