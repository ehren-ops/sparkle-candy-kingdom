// Sparkle Dino Castle: signs a short lived access token after checking the name and code.
// The page checks the signature with the public key, so an edited local copy cannot grant access.
// The private key is made on first use and kept in sparkle.keys (service role only).
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SRK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TOKEN_DAYS = 7;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function rpc(fn: string, args: unknown) {
  const r = await fetch(URL_ + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SRK, Authorization: 'Bearer ' + SRK, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error('rpc ' + fn + ' ' + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const b64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  u.forEach((c) => (s += String.fromCharCode(c)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));

async function getKey() {
  let k = await rpc('sparkle_key_get', {});
  if (k && k.id) return k;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const id = 'k' + Date.now().toString(36);
  await rpc('sparkle_key_put', { p_id: id, p_public: { ...pub, kid: id, alg: 'ES256', use: 'sig' }, p_private: priv });
  k = await rpc('sparkle_key_get', {});
  return k;
}

function clientIp(req: Request) {
  const h = req.headers;
  const v = h.get('cf-connecting-ip') || h.get('x-real-ip') || (h.get('x-forwarded-for') || '').split(',')[0].trim();
  return v || null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    if (req.method === 'GET') {
      const k = await getKey();
      return json({ keys: [k.public] });
    }
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    const body = await req.json().catch(() => ({}));
    const st = await rpc('sparkle_status_ip', { p_name: String(body.name ?? ''), p_code: String(body.code ?? ''), p_ip: clientIp(req) });
    if (!st || !st.ok) return json(st ?? { ok: false, error: 'failed' });
    if (!st.active) return json(st);
    const k = await getKey();
    const priv = await crypto.subtle.importKey('jwk', k.private, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const now = Math.floor(Date.now() / 1000);
    const until = Math.floor(new Date(st.until).getTime() / 1000);
    const head = enc({ alg: 'ES256', typ: 'JWT', kid: k.id });
    const pay = enc({ sub: st.id, until, src: st.source, iat: now, exp: Math.min(until, now + TOKEN_DAYS * 86400) });
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, new TextEncoder().encode(head + '.' + pay));
    return json({ ...st, token: head + '.' + pay + '.' + b64u(sig) });
  } catch (e) {
    return json({ ok: false, error: 'server' }, 500);
  }
});
