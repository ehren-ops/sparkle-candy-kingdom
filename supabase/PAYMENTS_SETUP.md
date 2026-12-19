# Turning on payments

The paywall stays off, and the whole game stays free, until you paste Stripe links into `PAY` near the end of `index.html`.

Plans: $2.99 per month, or $30 for a full year paid up front. Free plan: Garden 1 in every world.

## One time setup in Stripe (start in test mode)

1. Create a Stripe account and turn on Stripe Tax if you want sales tax handled.
2. Products: add "Sparkle Dino Castle Monthly" ($2.99, recurring monthly) and "Sparkle Dino Castle Yearly" ($30, recurring yearly).
3. For each product, create a Payment Link. Turn on email collection. After payment, redirect to https://ehren-ops.github.io/sparkle-candy-kingdom/
4. Developers, Webhooks, add endpoint:
   `https://szsgxlbvleviuzobhuty.supabase.co/functions/v1/sparkle-stripe`
   Events: `checkout.session.completed` and `invoice.paid`. Copy the signing secret (starts with `whsec_`).
5. Supabase dashboard, Edge Functions, Secrets: add `STRIPE_WEBHOOK_SECRET` with that value.
6. In `index.html` set `const PAY={month:'<monthly link>',year:'<yearly link>'};` and push.
7. Test with a Stripe test card (4242 4242 4242 4242), then repeat in live mode with live links, a live webhook and its own secret.

Customers cancel from the Stripe receipt email or a Customer Portal link (Stripe, Settings, Billing, Customer portal). Access runs to the end of the paid period plus 2 days.

## Promo codes (full access for a number of days)

Each profile can use one promo code. Run in the Supabase SQL editor:

```sql
-- 10 single use codes worth 7 days
insert into sparkle.promos(code, days, max_uses, note)
select 'TRY-' || upper(substr(translate(encode(extensions.gen_random_bytes(6), 'hex'), '01lio', '23456'), 1, 6)), 7, 1, 'one week trial'
from generate_series(1, 10) returning code;

-- one code many people can use, until a date
insert into sparkle.promos(code, days, max_uses, expires_at, note) values ('SCHOOL30', 30, 500, '2027-06-30', 'class code');

-- see usage
select code, days, uses, max_uses, expires_at from sparkle.promos order by created_at desc;
```

## Refunds and manual access

Refunds in Stripe do not remove access automatically. To end access early:
`update sparkle.billing set paid_until = now() where customer = 'cus_...';`
To give a family free time: `update sparkle.players set promo_until = now() + interval '30 days' where name_key = 'their name';`
