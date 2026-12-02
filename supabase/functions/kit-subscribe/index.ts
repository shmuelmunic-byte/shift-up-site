// ════════════════════════════════════════════════════════════════════════
// Supabase Edge Function · kit-subscribe (S-271127-07, 2.12.2026)
// מעביר נרשם חדש מטבלת `subscribers` לרשימת Kit (API v4).
// מופעל ע"י Database Webhook (INSERT על public.subscribers), כמו notify-lead.
// אם אין KIT_API_KEY, מחזיר 200 ולא עושה כלום: הנרשם שמור בטבלה,
// ואפשר לסנכרן אחר כך (kit_synced_at is null = עוד לא עבר).
//
// סודות (supabase secrets set ...):
//   KIT_API_KEY     מפתח v4 מ-Kit → Settings → Developer
//   KIT_FORM_ID     (אופציונלי) מזהה הטופס ב-Kit, כדי שהנרשם ישויך אליו
//   KIT_TAG_ID      (אופציונלי) תגית "רשימת מייל אתר"
//   WEBHOOK_SECRET  (אופציונלי) כמו ב-notify-lead
// Kit API: הנרשם נוצר כ-Confirmed (בלי double opt-in), כי ההסכמה נאספה ותועדה אצלנו.
// ════════════════════════════════════════════════════════════════════════

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const KIT_API_KEY    = Deno.env.get("KIT_API_KEY") ?? "";
const KIT_FORM_ID    = Deno.env.get("KIT_FORM_ID") ?? "";
const KIT_TAG_ID     = Deno.env.get("KIT_TAG_ID") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const SB_URL         = Deno.env.get("SUPABASE_URL") ?? "";
const SB_SERVICE     = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const KIT = "https://api.kit.com/v4";
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

async function kit(path: string, body: unknown) {
  const r = await fetch(KIT + path, {
    method: "POST",
    headers: { "X-Kit-Api-Key": KIT_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

serve(async (req) => {
  if (WEBHOOK_SECRET && req.headers.get("x-webhook-secret") !== WEBHOOK_SECRET) {
    return json({ ok: false, error: "forbidden" }, 403);
  }
  const payload = await req.json().catch(() => ({}));
  const rec = payload.record ?? payload;
  const email = String(rec?.email ?? "").trim().toLowerCase();
  if (!email || rec?.marketing_opt_in !== true) return json({ ok: false, error: "no consented email" }, 400);
  if (!KIT_API_KEY) return json({ ok: true, skipped: "KIT_API_KEY not set, kept in subscribers" });

  const sb = SB_URL && SB_SERVICE ? createClient(SB_URL, SB_SERVICE) : null;
  try {
    const created = await kit("/subscribers", {
      email_address: email,
      ...(rec.first_name ? { first_name: String(rec.first_name).slice(0, 60) } : {}),
      fields: { consent_at: String(rec.consent_at ?? ""), consent_version: String(rec.consent_version ?? "") },
    });
    const subId = created?.subscriber?.id;
    if (KIT_FORM_ID) await kit(`/forms/${KIT_FORM_ID}/subscribers`, { email_address: email });
    if (KIT_TAG_ID && subId) await kit(`/tags/${KIT_TAG_ID}/subscribers/${subId}`, {});
    if (sb && rec.id) await sb.from("subscribers").update({ kit_synced_at: new Date().toISOString(), kit_error: null }).eq("id", rec.id);
    return json({ ok: true, kit_id: subId ?? null });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).slice(0, 500);
    if (sb && rec.id) await sb.from("subscribers").update({ kit_error: msg }).eq("id", rec.id);
    return json({ ok: false, error: msg }, 502);
  }
});
