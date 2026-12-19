// Stripe webhook logic for Sparkle Dino Castle. Kept apart from index.ts so it can be tested without Deno.
// Events handled:
//   checkout.session.completed   links the Stripe customer to a player
//   invoice.paid                 extends access to the end of the paid period (plus 2 days)
//   charge.refunded              a FULL refund ends paid access now (partial refunds change nothing)
//   customer.subscription.deleted  ends access at the cancel time, never later than the paid period
//   charge.dispute.created       logged for the owner (the event has no customer, so access is not changed)
// Each event id is recorded, so a retry from Stripe never applies twice.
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

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data?: unknown; error: unknown }>;

export async function handle(req: Request, rpc: Rpc, secret: string, now = () => new Date()) {
  if (req.method !== "POST") return new Response("ok", { status: 200 });
  const body = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  if (!secret || !(await verifyStripe(body, sig, secret))) return new Response("bad signature", { status: 400 });

  const ev = JSON.parse(body);
  const obj = ev.data?.object ?? {};
  const seen = await rpc("sparkle_event_seen", { p_id: String(ev.id ?? "") });
  if (seen.error) return new Response("db error", { status: 500 });
  if (seen.data === true) return new Response("ok", { status: 200 });

  let res: { error: unknown } = { error: null };
  let note: string | null = null;
  const customer: string | null = typeof obj.customer === "string" ? obj.customer : null;

  if (ev.type === "checkout.session.completed") {
    const ref = obj.client_reference_id;
    if (customer && typeof ref === "string" && /^[0-9a-f-]{36}$/i.test(ref)) {
      res = await rpc("sparkle_link_customer", { p_customer: customer, p_player: ref });
    }
  } else if (ev.type === "invoice.paid") {
    const line = obj.lines?.data?.[0];
    const end = line?.period?.end;
    if (customer && end) {
      const days = (end - (line?.period?.start ?? end)) / 86400;
      const plan = line?.price?.recurring?.interval ?? line?.plan?.interval ?? (days > 200 ? "year" : "month");
      res = await rpc("sparkle_apply_invoice", { p_customer: customer, p_period_end: new Date(end * 1000).toISOString(), p_plan: plan });
    }
  } else if (ev.type === "charge.refunded") {
    if (customer && obj.refunded === true) {
      res = await rpc("sparkle_end_access", { p_customer: customer, p_until: now().toISOString() });
      note = "full refund, access ended";
    } else note = "partial refund, no change";
  } else if (ev.type === "customer.subscription.deleted") {
    if (customer) {
      const at = typeof obj.ended_at === "number" ? new Date(obj.ended_at * 1000) : now();
      res = await rpc("sparkle_end_access", { p_customer: customer, p_until: at.toISOString() });
      note = "subscription ended";
    }
  } else if (ev.type === "charge.dispute.created") {
    note = "dispute on charge " + String(obj.charge ?? "?") + ", review it in Stripe";
  }
  if (res.error) return new Response("db error", { status: 500 }); // Stripe retries on 5xx

  const logged = await rpc("sparkle_event_log", { p_id: String(ev.id ?? ""), p_type: String(ev.type ?? ""), p_customer: customer, p_note: note });
  if (logged.error) return new Response("db error", { status: 500 });
  return new Response("ok", { status: 200 });
}
