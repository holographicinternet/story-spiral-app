// Deletes the signed-in person's own account: their recordings and words leave every story, then the account goes.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "Not signed in" }, 401);
    const { action } = await req.json().catch(() => ({}));
    if (action !== "delete") return json({ error: "Nothing to do" }, 400);
    const e = await admin.rpc("erase_user", { p_user: user.id }); if (e.error) throw e.error;
    const d = await admin.auth.admin.deleteUser(user.id); if (d.error) throw d.error;
    return json({ ok: true });
  } catch (e) { console.error(e); return json({ error: "That didn't work. Try again in a moment." }, 500); }
});
