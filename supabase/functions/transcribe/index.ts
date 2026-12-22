// Writes out a recording made on the web with OpenAI, only if that person has said yes to it.
// (The iPhone app never calls this: it writes recordings out on the phone.)
// The OpenAI key lives only in this project's secrets (OPENAI_API_KEY).
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "Not signed in" }, 401);
    const { path } = await req.json();
    // recordings are stored as <story>/<user>/<file>; only your own can be sent
    if (typeof path !== "string" || path.split("/")[1] !== user.id) return json({ error: "Not your recording" }, 403);
    const { data: me } = await admin.from("profiles").select("voice_ok,banned_at").eq("user_id", user.id).maybeSingle();
    if (!me || me.banned_at) return json({ error: "This account can't be used" }, 403);
    if (!me.voice_ok) return json({ error: "You've chosen to type your own words" }, 403);
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return json({ error: "Transcription isn't set up yet" }, 503);
    const { data: within } = await admin.rpc("bump_usage", { p_user: user.id, p_what: "transcribe", p_cap: 40 });
    if (!within) return json({ error: "That's a lot of recordings for one day" }, 429);
    const { data: blob, error } = await admin.storage.from("sections").download(path);
    if (error || !blob) return json({ error: "Recording not found" }, 404);
    const ext = (path.split(".").pop() || "webm").toLowerCase(), form = new FormData();
    form.append("file", new File([blob], `audio.${ext}`, { type: blob.type || "audio/webm" }));
    form.append("model", "whisper-1"); form.append("response_format", "verbose_json"); form.append("timestamp_granularities[]", "segment");
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
    if (!r.ok) { console.error(r.status, (await r.text()).slice(0, 300)); return json({ error: "the writing-out service didn't answer" }, 502); }
    const out = await r.json(), round = (n: number) => Math.round(n * 100) / 100;
    return json({ text: String(out.text ?? "").trim(), segments: (out.segments ?? []).map((s: any) => ({ t: round(s.start), d: round(s.end - s.start), text: String(s.text).trim() })), duration: out.duration ?? null });
  } catch (e) { console.error(e); return json({ error: "Something went wrong" }, 500); }
});
