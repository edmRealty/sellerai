# Deploy notes — branch `finish-product-p0p1` (2026-10-22)

Scope: P0 security + truthful valuation + complete online seller path.
Built offline against 96d910e; `next build` was NOT run in the authoring
environment — run it before deploying.

## 1. Before deploying (one-time, production)
1. Run the new migration `supabase/migrations/20261022000000_p0_security.sql`
   (Supabase SQL editor or `supabase db push`). It closes the seller→admin
   role-escalation hole, locks listing ownership, and whitelists seller event
   types. Verify afterwards as a seller account:
   `update profiles set role='admin' where id = auth.uid();` → must FAIL.
2. Set env vars (EB environment):
   - `ESIGN_SECRET` — long random string (>=16 chars). REQUIRED: on-screen
     Consumer Notice signing now fails closed without it (the hardcoded
     fallback secret is removed — the repo is public, so also ROTATE if the
     old default was ever live).
   - `ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET / ZOHO_REFRESH_TOKEN /
     ZOHO_ACCOUNT_ID / ZOHO_FROM_ADDRESS / CONSUMER_NOTICE_AGENT_EMAIL` —
     already used for signed-CN delivery; now also power `/api/notify`
     (Listing Agreement requests, problem reports, document flags, lead
     paint). Recipient is always server-side.
   - `RENTCAST_API_KEY` — enables live comps/AVM in `/api/valuation`
     (pay-per-use). Without it, valuations are clearly labeled modeled
     estimates and show no comp cards.
   - Remove/ignore `NEXT_PUBLIC_GEMINI_API_KEY` (no longer read; a
     NEXT_PUBLIC key would ship to browsers — rotate if one was ever set).
3. Google Maps browser key: restrict by HTTP referrer in Google Cloud
   (`/api/config`, which leaked the server key, is deleted).

## 2. What changed (summary)
Security: role-escalation migration; nuke-user and config routes deleted;
ESIGN_SECRET fail-closed + malformed-token crash fix; consumer-notice/start
now requires a session, binds tokens to the session email, verifies listing
ownership, HTML-escapes email content; admin user lookups page past 1,000
users; provider calls get timeouts and Grok gets a rate-limit guard.

Valuation: RentCast AVM + comparables (residential) is the only comp source;
AI models give labeled value *opinions* only — no invented comps, no invented
sold dates, no fabricated neighbor addresses, and the hidden 1.25× markup is
gone. No live data → clearly labeled modeled estimate, zero comp cards. The
30-second fake "MLS scan" theater and scripted log lines are removed; the
report renders as plain text (XSS sink closed).

Workflow: seller info → email verification (OTP) → Consumer Notice → listing
agreement details → dual agency → lead paint → wait. The listing-details
dead-end is fixed: "Generate and send to Agent" now records the request,
notifies the office via `/api/notify` (Zoho), and continues; failures tell
the seller to call 215-885-7600 instead of "try again" loops. The
seller-visible "Agent: approve after CN complete" and "Mark as signed
(Agent)" bypass buttons are removed. Problem reports, document flags and
lead-paint notices now really deliver (authenticated, fixed recipient).

Polish: "Benny Hen" everywhere; fee copy unified at 5% (helper text no longer
claims "2% vs standard 3%"); unverifiable security marketing ("GovCloud",
"End-to-End Encryption", "bank standards") replaced with accurate statements;
typed-signature accessibility fallback + "Open PDF in new tab" on the CN
step; intro button no longer locked behind the typewriter animation;
/dashboard/profile loses the public Admin Tools panel and the fake save
delay; `/version` reports v42; autocomplete is rate-limited.

## 3. Behavior changes to know about
- On-screen CN signing requires a verified (OTP) session AND ESIGN_SECRET.
  In local prototype mode (no Supabase env) inline signing is disabled by
  design — it signs nothing real there anyway.
- `/api/valuation` no longer returns `manusEstimate`, rental comps, market
  snapshots or replacement examples (all were AI-invented); fields are kept
  as null/[] for client compatibility. Commercial/industrial/lot are modeled
  estimates pending a real CRE data source.
- Existing local caches invalidate automatically (cache version bumps).

## 4. Verify after deploy (10 minutes)
1. `GET /version` → {"version":"v42"}.
2. `GET /api/config` → 404.
3. Malformed token: `/api/consumer-notice/token?token=a.b` → 400 JSON (not 500).
4. Anonymous `POST /api/consumer-notice/start` → 401.
5. Demo address through valuation: no 30s wait; result says either "live
   comparable data (RentCast)" with real comps, or "modeled estimate" with
   no comp cards; numbers match rangeLow/high (no silent markup).
6. Full seller run: seller info → OTP email arrives → verify → sign CN on
   screen → signed PDF lands in the agent mailbox → listing-details →
   "Generate and send to Agent" → notification email arrives → dual agency →
   lead paint → wait screen. Agent portal approve-listing releases the wait.
7. As a seller account, confirm the role-escalation UPDATE fails (step 1.1).
8. Problem report from the menu (while verified) → email arrives.

## 5. Known gaps left for the next phase (by design, see plan)
- Listing Agreement itself is signed via zipForm/Authentisign out-of-band;
  in-app LA e-sign is Phase-next.
- Commercial/industrial comps need a real CRE data source.
- Rate limits/caches are per-instance (fine on one EB instance).
- The dashboard remains basic (status strip + tasks); the full timeline
  dashboard is in the improvement plan.
