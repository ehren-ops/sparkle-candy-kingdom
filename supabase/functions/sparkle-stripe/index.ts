// Stripe webhook for Sparkle Dino Castle. Logic is in handler.ts.
// Secret to set in Supabase: STRIPE_WEBHOOK_SECRET (the "whsec_..." signing secret of the webhook endpoint).
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, type Rpc } from "./handler.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
Deno.serve((req) => handle(req, ((fn, args) => sb.rpc(fn, args)) as unknown as Rpc, Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? ""));
