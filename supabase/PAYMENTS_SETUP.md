# Turning on payments

The paywall stays off, and the whole game stays free, until you paste Stripe links into `PAY` near the end of `index.html`.

Plans: $2.99 per month, or $30 for a full year paid up front. Free plan: Garden 1 in every world.

## Try it in test mode first (no tax, no effect on other visitors)

Open `https://ehren-ops.github.io/sparkle-candy-kingdom/?paytest=1` on one device. That device now sees the paywall wired to the Stripe test links. Pay with card 4242 4242 4242 4242, any future date, any CVC. Open `?paytest=0` to switch it off. Everyone else keeps the free game.

## One time setup in Stripe (start in test mode)

1. Create a Stripe account and turn on Stripe Tax if you want sales tax handled.
2. Products: add "Sparkle Dino Castle Monthly" ($2.99, recurring monthly) and "Sparkle Dino Castle Yearly" ($30, recurring yearly).
3. For each product, create a Payment Link. Turn on email collection. After payment, redirect to https://ehren-ops.github.io/sparkle-candy-kingdom/
4. Developers, Webhooks, add endpoint:
   `https://szsgxlbvleviuzobhuty.supabase.co/functions/v1/sparkle-stripe`
   Events: `checkout.session.completed`, `invoice.paid`, `charge.refunded`, `customer.subscription.deleted` and `charge.dispute.created`. Copy the signing secret (starts with `whsec_`).
5. Supabase dashboard, Edge Functions, Secrets: add `STRIPE_WEBHOOK_SECRET` with that value.
6. In `index.html` set `const PAY={month:'<monthly link>',year:'<yearly link>'};` and push.
7. Test with a Stripe test card (4242 4242 4242 4242), then repeat in live mode with live links, a live webhook and its own secret.

Refunds, cancellations and disputes:
- A full refund ends paid access right away. A partial refund changes nothing.
- A cancel at the end of the period keeps access to the end of what they paid for. An immediate cancel ends access then.
- A dispute (chargeback) is written to `sparkle.stripe_events` with a note. Stripe does not say which customer it was, so open the charge in Stripe, then end access by hand if you want: `select public.sparkle_end_access('cus_xxx', now())`.
- Every Stripe event id is recorded in `sparkle.stripe_events`, so a retry never applies twice. Read it with `select * from sparkle.stripe_events order by at desc`.
- Stripe's own money side (the refund itself, fees, tax) is done in the Stripe dashboard.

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

## Before go-live: new account backend

The email and password accounts go on a separate Supabase account, because the shared org is at its two free project limit and a second org needs a paid plan. Steps for the owner:

1. Sign up at supabase.com with the new email.
2. Create a Free project named "Sparkle Dino Castle" (East US, Ohio).
3. Create an access token (Account, Access Tokens) and give it through the secure credential form, never in chat.
4. Move that project to Pro before real users arrive, since free projects pause after about a week idle.
5. Move accounts: copy `sparkle.players` (email in `name_key`, bcrypt hash in `code_hash`) into the new project's `auth.users` with the hash as `encrypted_password`, and the `kids` rows keyed to the new user id. Turn on Supabase Auth emails for password reset, then drop the `sparkle_change_password` function.

## Go-live items still open

- Support email: choose the address, then set `email` in `legal.js` (it fills the privacy and terms pages) and use it in the password reset help text. Parents need it for deletion requests and forgotten passwords until reset by email works.
- Business legal name, PO Box number and ZIP in `legal.js`.
- New Supabase account for accounts and password reset by email (steps above).
