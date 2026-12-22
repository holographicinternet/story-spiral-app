// Deletes the signed-in person's own account: their recordings and words leave every story, then the account goes.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
// Apple asks that deleting an account also ends its Sign in with Apple. The app sends a fresh code from Apple; we swap it
// for a token and revoke that. Needs secrets APPLE_KEY (.p8 text), APPLE_KEY_ID, APNS_TEAM_ID; APNS_KEY and APNS_KEY_ID
// do instead when one key covers both services.
const env = (k: string) => Deno.env.get(k) ?? "", BUNDLE = "games.infinite.storyspiral";
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function appleSecret() {
  const pem = env("APPLE_KEY") || env("APNS_KEY"), kid = env("APPLE_KEY") ? env("APPLE_KEY_ID") : env("APNS_KEY_ID"), now = Math.floor(Date.now() / 1000);
  if (!pem) throw new Error("no Apple key set");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(JSON.stringify({ alg: "ES256", kid })) + "." + b64u(JSON.stringify({ iss: env("APNS_TEAM_ID"), iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: BUNDLE }));
  return head + "." + b64u(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head))));
}
async function leaveApple(code: string) {
  const client_secret = await appleSecret();
  const post = (path: string, o: Record<string, string>) => fetch(`https://appleid.apple.com/auth/${path}`, { method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: BUNDLE, client_secret, ...o }) });
  const r = await post("token", { code, grant_type: "authorization_code" }), t = await r.json();
  if (!t.refresh_token) throw new Error(`Apple token ${r.status} ${t.error ?? ""}`);
  const v = await post("revoke", { token: t.refresh_token, token_type_hint: "refresh_token" });
  if (!v.ok) throw new Error(`Apple revoke ${v.status}`);
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "Not signed in" }, 401);
    const { action, apple_code } = await req.json().catch(() => ({}));
    if (action !== "delete") return json({ error: "Nothing to do" }, 400);
    // a hiccup at Apple must never stop someone deleting their account
    if (typeof apple_code === "string" && apple_code) await leaveApple(apple_code).catch((e) => console.error("apple", e));
    const e = await admin.rpc("erase_user", { p_user: user.id }); if (e.error) throw e.error;
    const d = await admin.auth.admin.deleteUser(user.id); if (d.error) throw d.error;
    return json({ ok: true });
  } catch (e) { console.error(e); return json({ error: "That didn't work. Try again in a moment." }, 500); }
});
