// Stripe webhook for Sparkle Candy Kingdom.
// Events: checkout.session.completed (links the Stripe customer to a player),
//         invoice.paid (extends access to the end of the paid period).
// Secret to set in Supabase: STRIPE_WEBHOOK_SECRET (the "whsec_..." signing secret of the webhook endpoint).
import { createClient } from "npm:@supabase/supabase-js@2";

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function verifyStripe(body: string, header: string, secret: string, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = parts["t"];
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length) return false;
  if (Math.abs(nowSec - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = toHex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${body}`)));
  return sigs.some((s) => safeEqual(s, mac));
}

export async function handle(req: Request, rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>, secret: string) {
  if (req.method !== "POST") return new Response("ok", { status: 200 });
  const body = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  if (!secret || !(await verifyStripe(body, sig, secret))) return new Response("bad signature", { status: 400 });

  const ev = JSON.parse(body);
  const obj = ev.data?.object ?? {};
  let res: { error: unknown } = { error: null };

  if (ev.type === "checkout.session.completed") {
    const ref = obj.client_reference_id;
    if (obj.customer && typeof ref === "string" && /^[0-9a-f-]{36}$/i.test(ref)) {
      res = await rpc("sparkle_link_customer", { p_customer: obj.customer, p_player: ref });
    }
  } else if (ev.type === "invoice.paid") {
    const line = obj.lines?.data?.[0];
    const end = line?.period?.end;
    if (obj.customer && end) {
      const plan = line?.price?.recurring?.interval ?? line?.plan?.interval ?? null;
      res = await rpc("sparkle_apply_invoice", { p_customer: obj.customer, p_period_end: new Date(end * 1000).toISOString(), p_plan: plan });
    }
  }
  if (res.error) return new Response("db error", { status: 500 }); // Stripe retries on 5xx
  return new Response("ok", { status: 200 });
}

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
Deno.serve((req) => handle(req, (fn, args) => sb.rpc(fn, args) as unknown as Promise<{ error: unknown }>, Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? ""));
