# December promotion and operations release — review notes

Base repository examined: `Find-a-Place-Booking/Find-A-Place-Booking`, commit `94919ccd08e838fe6f072f6e83bf72cfa4919f16` (December 4). GitHub read access worked, but branch creation returned 403; no main branch or live deployment was changed. The overlay contains complete replacement files and new files, not a patch script.

## Deployment sequence
1. Extract at repository root. Review the diff against your current working tree (do not overwrite intervening local edits).
2. Run `npm run typecheck`, `npm run qa:build`, and `npm run qa:webapp` using the repository's configured fixtures. Run `node --test tests/december-operations.test.cjs`.
3. Check Vercel preview on desktop and mobile: homepage category disclosure; `/deals` and its social preview; host rates → Gift cards; admin overview → Needs attention and Operations manual; host Help & FAQ → Check listing.
4. Test as host, unrelated host, support admin and operations admin; verify server permission checks. Use a test promotion and approved test recipient for email. Verify that the promo is recognized in checkout without touching live reservations. Test admin gate and publication on a designated test property only. Do not send live guest or host test emails without permission.
5. Deploy only after the full build and preview pass. No new schema migration or environment variable is required for the included implementation. Gift email uses the existing Resend config and internal alert recipients (fallback to the technical admin mailbox).

## Implemented
- `/deals` dynamically uses the same introductory offer eligibility and non-RV/campsite filter as homepage; partners first. Homepage shows four previews and links to the full collection. Existing featured partner grids, map, search, events and managed content retained. All 11 original search filter values preserved; six visible, five in native keyboard-accessible disclosure.
- Host promotional certificate designer for existing valid codes; printable PNG/PDF via browser print, recipient/message/three templates, copy booking URL and code, explicit email button. No new stored value or checkout calculation. Code selection uses existing authenticated host pricing RPC, additional manager authorization; only published properties, active non-exhausted non-expired non-FAP25 codes. Fixed-dollar certificates require a minimum lodging amount strictly above the discount, and 100% discounts are excluded pending zero-charge testing. Email is accepted by provider, not guaranteed delivered; idempotency key limits immediate duplicate sends for a code. Card style is local, not stored; no arbitrary third-party email addresses. Guests manually enter code at checkout; no promotional query-string autofill. A shared certificate does not reserve a redemption, and a saved code may subsequently be changed by its owner. Existing checkout remains authoritative.
- Admin operations queue reads `admin_property_publication_issues` rather than guessing. `admin_finish_and_publish_listing` is already deployed, role restricted, checks readiness again and logs changes. Separate guarded live-checkout preparation is offered only if that flag is the sole remaining issue; no auto publication. Paused/rejected/archived excluded from onboarding outreach. Reminder opens a draft in the administrator's email client, not a scheduled send. Existing notification delivery table requires a reservation ID, so do not misuse it for host onboarding. An automated cadence needs a separate durable host-reminder ledger, consent/opt-out, dedupe and staging delivery verification; not included.
- Internal searchable operations manual and account-specific listing diagnostics within existing Host Help & FAQ; no second assistant overlay, model calls, or autonomous actions.

## Read-only production database findings
Observed at audit: 64 published, 10 drafts, 2 paused, 3 archived; 26 eligible introductory-offer records before excluding RV/campsites. The live RPC checks publication, active unit, opt-in, FAP25 percent, usage limit, confirmed bookings and unexpired pending reservations. Database publication checks require valid full address, active primary unit, capacity, specific cancellation wording, positive rate, at least one photo, appropriate calendar choice and healthy external sync where selected, live Stripe charges and payouts, live checkout enablement, host tax certification and cleared state. The admin function checks personally accepted host agreement and authority for linked onboarding drafts. Tennessee remains explicitly blocked by the readiness RPC pending occupancy-tax readiness. Do not remove any guards to accelerate publication.

## Policy reconciliation — internal, NOT approved for publication
Sources supplied: Expanded Master Terms (15 October working draft, highlighted review copy October 21), 21-item decision crosswalk (11 October). They expressly distinguish approved drafting direction from legal/publication approval. Current database policy versions observed: guest terms and cancellation `2026-09-22-v6`, privacy `2026-09-22-v3`, host agreement `2026-11-05-v7`. Repository uses managed copy, so code defaults are not conclusive evidence of rendered production copy. Preserve snapshots and version tracking. No legal draft has been copied into public routes.

| Crosswalk | Current review / action |
|---|---|
| 01 Marketplace | Keep independent host / booking and payment routing role; preserve nonwaivable duties. |
| 02 Authority/safety | Retain independent host obligations; do not imply routine inspections. Confirm liability wording with counsel. |
| 03 Evidence | Verify checkout policy acceptance and exact reservation snapshot retrieval. Existing tables exist but event-level tests still required. |
| 04 Identity | October draft describes Stripe Identity; current privacy source still references it. Verify actual guest flow before revising, distinguish Stripe host KYC from guest verification. |
| 05 Commission | Repository host terms specify 7% standard and assigned 5% partner rate; preview separates commissionable lodging. Confirm exact discount/fee/refund computation with actual booking and fee ledger. |
| 06 Payouts | Current host agreement defaults say processor controls ordinary bank deposit timing; October alternatives of earliest 13 days before versus after check-in are not final. Obtain founder confirmation and test current processor behavior. |
| 07 Cancellation | October draft describes >14 days and <=14 days standard; current repository uses host-specific terms and non-refundable platform commission. Do not reinstate an earlier cutoff automatically. Confirm final policy and payment behavior. |
| 08 Chargebacks | Validate evidence deadlines, processor handling and no duplicate recoupment before promising. |
| 09 Indemnity | Counsel-only wording; no unapproved expansion. |
| 10 Liability | Cap and carveouts not approved; no invented amount. |
| 11 No booking guarantee | Preserve no guarantee of ranking, bookings or income. |
| 12 Content license | Confirm ownership, narrow marketing license, takedown and retention process. |
| 13 Data | Limit access to reservation fulfillment/support; verify data flows, vendor terms and lawful retention. |
| 14 IP | Keep developer ownership separate; confirm legal restrictions and exceptions. |
| 15 Account security | Verify reauthentication and payout destination notifications; do not promise untested holds or alerts. |
| 16 Integration | Verify provider-specific mapping, failure and duplicate booking handling. |
| 17 Availability | Preserve reasonable recovery and nonwaivable obligations; no uninterrupted-service guarantee. |
| 18 Diversion | Narrow intentional diversion only; preserve independent channels, proof and response process. Counsel approval required. |
| 19 Amendments | Proposed 45-day runway and 30/14/7/3 reminders require implementation/approval. Do not pause existing bookings or PMS channels. |
| 20 Disputes | Separate platform claims from ordinary host–guest disputes; arbitration, venue and waivers remain counsel decisions. |
| 21 Damage | No platform-funded damage guarantee or insurance. Preserve host responsibility and mandatory law. |

Required before releasing revised terms: confirmed legal entity/notice address/jurisdiction, founder decision on payout and cancellation, exact commission basis, counsel review of indemnity/liability/arbitration/privacy, acceptance and reminder QA, and reconciliation of all 31 operational documents/templates. Specifically test partial/full/failed/canceled refund labels and payout failure wording flagged in the master. Proposed promotional certificate clause for legal review: complimentary host-funded lodging discounts, no cash value or prepaid balance, existing code terms and availability govern, taxes/fees separately disclosed; no unauthorized stacking, refund/cancellation terms govern, and mandatory rights unaffected. Review any giveaway rules separately. Do not publish until approved.

## PriceLabs
Official partner API: https://developers.pricelabs.co/integration-api/api-reference/overview and https://developers.pricelabs.co/integration-api/api-reference/development/integration-guide. For a multi-host OTA, use the Integration API, not a single-account customer key. It requires partner credentials and both outbound listing/calendar/reservation synchronization and inbound pricing/restriction callbacks. Before coding production callbacks, obtain partner approval and payload/auth contract, map stable external IDs per unit, define date/currency and minimum stay precedence, verify idempotency and reject cross-tenant writes; stage-test pricing vs host specials/promo and existing booking snapshots. No fake integration or live pricing writes included.

Influencer/affiliate program explicitly deferred. No live DB writes, deploys, policy activation or email sends occurred during preparation.

## Local QA result
Nine Node tests passed, including actual promotion eligibility cases (active, exhausted, expired, protected intro codes, percentage and fixed amount), static checks of the filter values, route presence, guarded admin and email code, and TypeScript/TSX transpilation. This is not a full project typecheck or integration/browser test. GitHub connector verified the original linked admin, host, payment, calendar and pricing routes exist. The sandbox cannot resolve github.com to clone the private repository and has no installed Chromium executable, so real responsive screenshots, end-to-end payment, live publishing, email provider and full build tests remain release gates.
