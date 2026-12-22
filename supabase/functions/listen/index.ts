// Opens one finished story for whoever holds its link. The link's token is the permission; nothing can be listed.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { token } = await req.json();
    if (typeof token !== "string" || !/^[0-9a-f]{32}$/.test(token)) return json({ error: "Not found" }, 404);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await admin.rpc("shared_story", { p_token: token });
    if (error) throw error;
    if (!data) return json({ error: "Not found" }, 404);
    const paths = data.sections.map((s: any) => s.audio_path).filter(Boolean);
    if (paths.length) {
      const { data: urls } = await admin.storage.from("sections").createSignedUrls(paths, 3600);
      for (const s of data.sections) s.url = urls?.find((u: any) => u.path === s.audio_path)?.signedUrl ?? null;
    }
    return json(data);
  } catch (e) { console.error(e); return json({ error: "Something went wrong" }, 500); }
});
