// Runs from the database's clock. Takes no input: it sends turn alerts that are waiting and deletes recordings that
// were taken away. Calling it when nothing is waiting does nothing.
// Alerts need secrets: APNS_KEY (.p8 text), APNS_KEY_ID, APNS_TEAM_ID for iPhones; RESEND_API_KEY and MAIL_FROM for email.
import { createClient } from "npm:@supabase/supabase-js@2";
const env = (k: string) => Deno.env.get(k) ?? "";
const WEB = "https://holographicinternet.github.io/story-spiral-app/", BUNDLE = "games.infinite.storyspiral";
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const html = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
async function apnsJwt() {
  const der = Uint8Array.from(atob(env("APNS_KEY").replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(JSON.stringify({ alg: "ES256", kid: env("APNS_KEY_ID") })) + "." + b64u(JSON.stringify({ iss: env("APNS_TEAM_ID"), iat: Math.floor(Date.now() / 1000) }));
  return head + "." + b64u(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head))));
}
Deno.serve(async () => {
  try {
    const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
    const { data: turns, error } = await admin.rpc("take_outbox"); if (error) throw error;
    const jwt = env("APNS_KEY") && turns?.length ? await apnsJwt() : null;
    for (const t of turns ?? []) {
      const body = `“${t.title}” has come round to you.`; let reached = false;
      for (const d of jwt ? t.devices : []) {
        try {
          const r = await fetch(`https://api.${d.sandbox ? "sandbox." : ""}push.apple.com/3/device/${d.token}`, { method: "POST",
            headers: { authorization: `bearer ${jwt}`, "apns-topic": BUNDLE, "apns-push-type": "alert", "apns-collapse-id": t.story_id },
            body: JSON.stringify({ aps: { alert: { title: "It’s your turn", body }, sound: "default", "thread-id": t.story_id }, link: `#/s/${t.story_id}` }) });
          if (r.ok) reached = true; else { const why = await r.text(); if (r.status === 410 || /BadDeviceToken|Unregistered/.test(why)) await admin.rpc("drop_device", { p_token: d.token }); else console.error("apns", r.status, why); }
        } catch (e) { console.error("apns", e); }
      }
      if (!reached && t.email && env("RESEND_API_KEY")) {
        const link = `${WEB}#/s/${t.story_id}`;
        const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: env("MAIL_FROM"), to: t.email, subject: `It’s your turn in “${t.title}”`,
            html: `<p>${html(body)}</p><p>Listen to where the last voice left it, then carry it on.</p><p><a href="${link}">Take your turn</a></p><p style="color:#777;font-size:13px">From your circle “${html(t.circle)}” in Story Spiral. To stop these emails, open Story Spiral and tap your name.</p>` }) });
        if (!r.ok) console.error("email", r.status, await r.text());
      }
    }
    const { data: trash } = await admin.rpc("list_trash");
    if (trash?.length) { const r = await admin.storage.from("sections").remove(trash); if (!r.error) await admin.rpc("empty_trash", { p_paths: trash }); else console.error(r.error); }
    return new Response("ok");
  } catch (e) { console.error(e); return new Response("error", { status: 500 }); }
});
