# Lango Pro: the paid subscription

A monthly subscription paid on Stripe's own page. It is **off** until it is turned on with the settings below:
without them nothing is locked and nothing about Pro is shown.

## The offer (all of it is in `src/lib/plan.ts`)

| | Free plan | Lango Pro |
| --- | --- | --- |
| Price | 0 | `EXPO_PUBLIC_PRO_PRICE_USD` a month (default 20) |
| Recordings | 3 a day (`FREE_RECORDINGS_PER_DAY`) | no limit |
| Practice of your own mistakes, records, progress | yes | yes |
| Rehearsal as a call | no (text rehearsal is free) | yes |
| Live Coach | no | yes |

Every new person gets `EXPO_PUBLIC_PRO_TRIAL_DAYS` days (default 7) with everything open, without a card and
without an account. People who already use Lango get the same days, counted from the first time they open
the app after the paywall is turned on. Santa stays free.

## Turning it on

1. Make a Stripe account. In Stripe, turn on the **customer portal** (Settings, Billing, Customer portal),
   or "Manage or cancel" cannot open.
2. In Vercel, add these settings and deploy again:
   - `STRIPE_SECRET_KEY`: the secret key from Stripe (start with the test key, `sk_test_...`).
   - `EXPO_PUBLIC_PAYWALL=on`: shows Pro in the app and applies the free plan's limits.
   - Optional: `EXPO_PUBLIC_PRO_PRICE_USD` (for example `19.99`) and `EXPO_PUBLIC_PRO_TRIAL_DAYS`.
3. In Stripe, add a webhook to `https://<the site>/api/account` for the events
   `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`.
   No signing secret is needed: Lango uses only the id of a notice and reads the event again from Stripe
   with its own key, so a made-up notice changes nothing.

Accounts must be working (`AUTH_SECRET` and the Upstash store), because a subscription belongs to an account.

Changing the price changes it for new subscribers. People who already pay keep their price until it is
changed for them in Stripe.

## How it works

- `src/lib/plan.ts`: the rules (pure, tested in `tests/plan.test.ts`).
- `src/lib/planState.ts`: what this device knows. It is read from the device when the app opens. The server's
  answer arrives with the account sync that already runs for signed-in people, after a payment, and from
  "Check again". Opening a page never asks the server.
- `src/components/ProScreen.tsx` (`/pro`): the page. Its code loads only when it opens.
- The locks are one line each, inside the tap: `mayUse('record' | 'call' | 'live')` in
  `src/app/(tabs)/practice.tsx`, `src/app/(tabs)/talk.tsx`, `src/components/CallScreen.tsx` and
  `src/lib/useLiveSwitch.ts`.
- `api/_lib/billing.js`, reached through `api/account.js` (the hosting plan allows twelve functions): checkout,
  confirmation, the portal, notices from Stripe, and stopping the subscription when an account is deleted.

## Known limits

- The limits are checked on the device, not on the server. Someone who clears the site's data gets the free
  days again, and the AI endpoints do not ask for a subscription. A counter per account on the server is the
  next step before real money depends on it.
- Payment is on the website only. The phone store apps would need Apple's and Google's purchase systems, so
  there the paywall stays off.
- Nothing here was run against the real Stripe. `tests/plan.test.ts` and `scripts/e2e/pro.cjs` use a fake.
  Before the first sale: one real purchase, one cancellation and one failed card with Stripe's test key.
- No taxes, no yearly plan, no coupons, no refunds from inside the app (refunds are done in Stripe).
