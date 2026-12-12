# Find A Place Booking — Linked Rental Configurations V2
## Staging integration report — December 11, 2026

**Decision:** database-side integration is substantially verified; production activation is not certified. This package contains the same V2 implementation with updated verification evidence. No production code, migration, booking, calendar, tax setting, or Stripe account has been changed.

### Staging baseline recovery
- Authorized Supabase branch `rental-configurations-qa` (project ref `ezzniaoircmusvwrctqb`), no production data copied. Base compute $0.01344/hour (about $0.32/day).
- Automated migration replay failed at September 23 because an earlier homepage-priority migration existed in the repository but was absent from recorded production history. Replayed missing prerequisites, later recorded migrations, and standalone repository SQL on staging only. Omitted a production-account-specific seed; restored exact current production function definitions where historical rewrite guards did not match. Mirrored the existing guest fee rollout flag on staging to replay its historical policy migration.
- Verified all 1,237 production public-schema column contracts (name/type/nullability) were present on staging; all 257 public function bodies matched after CRLF normalization; effective EXECUTE permissions for anon/authenticated/service_role matched all 257; all 20 V2 hash-pinned baseline functions matched exactly. Restored six missing/changed production triggers and removed five historical staging-only triggers, excluding QA triggers.
- Installed core V2 components and then the remaining function definitions, guards, search RPC, and exact hash-pinned rewrite block. All 20 guarded rewrites executed successfully. Three new guard triggers are enabled. This was a staged installation in multiple steps, not a byte-for-byte execution of the entire archive SQL as a single transaction from a fresh clone. The Supabase branch dashboard still reports MIGRATIONS_FAILED from its original provisioning; the database itself is active and was manually recovered. The branch is not a guarantee of all data, indexes, configuration, or runtime parity.

### Actual staging test results
| Area | Result |
|---|---|
| Actual taxed guest hold RPC (TEST), fee/tax totals, sibling overlap rejection, independent booking, search exclusion, payment claim, simulated payment confirmation, reservation block, sibling availability, separate rates | 10/10 |
| Genuine simultaneous taxed guest hold transactions (two observed PostgreSQL sessions) | 3/3 |
| Persisted results: winning hold 1, losing hold 0, unrelated hold 1 | 3/3 |
| Actual ResNexus mapping/import RPC, unsynced and healthy readiness, mutual imported blocks, unrelated resource isolation, unresolved peer windows and checkout rejection, sync error, general/provider-specific iCal export | 13/13 |
| **New staging integration assertions** | **29/29 successful** |

The simultaneous guest hold test observed distinct PostgreSQL processes and a real shared advisory lock. The losing sibling transaction received SQLSTATE 55P03. The unrelated same-organization booking succeeded while the lock was held. Both the winning and independent holds persisted; no losing hold persisted. All payments were database TEST-mode simulations with synthetic merchant/payment references, not Stripe API calls or real charges. ResNexus import tests used synthetic snapshots through the actual database functions, not a login to the provider. The temporary concurrency job was unscheduled; guest checkout and new linking are disabled on staging. Earlier component tests recorded 38 successful checks; the new integration assertions are reported separately because some scenarios overlap.

### Other checks
- Local archive integrity, Python installer tests (5/5), Node helper tests (9/9), and three new TypeScript/TSX transpilation syntax checks passed again. No complete TypeScript typecheck or Next.js production build.
- Main commit remains `8d0b49d06e446ebe5c03adcc5e2726de0c8fa53a`; all ten modified original source blob hashes match the installer pins. GitHub branch creation continues to fail with HTTP 403; local git cannot resolve github.com. No application or worker deployment was made.
- Lifecycle batch attempted actual release, restore, and reservation-change RPCs. The overlapping change was correctly rejected with “The requested dates are no longer available.” The test harness expected a different wording, so its transaction aborted; the corrected batch could not execute. Do not count the batch as a pass. Complete lifecycle/refund/expiration tests remain required.
- Production membership table and shared availability view remain absent. No QA fixtures exist on production. Staging still contains synthetic test fixtures; checkout and linking are disabled and no temporary QA job remains.

### Remaining release gates — CLOSED
1. Full application build (`npm ci`, `npm run typecheck`, `npm run qa:build`, `npm run qa:webapp`, `npm run build`) and worker build on an authorized checkout/preview. Run actual UI, API and PostgREST permission/schema-cache checks. Run security/performance advisors on staging and verify indexes and table permissions.
2. Execute the exact migration file as one transaction from an exact clean baseline. Then exercise activation and lifecycle, payment conflict/recovery/refunds, and rollback. Database simulation is not a live Stripe test; use Stripe test credentials only.
3. For Fancy Hill, confirm the three discovered Whitetail resources: master Crystal Ridge (mapped), WITH BUNKROOM (unmapped), WITHOUT Bunkroom (unmapped). The V2 implementation supports one distinct ResNexus resource per listing, so an independently bookable third alias must be accounted for before using it with these listings. There were no recorded verified hints or active unresolved windows for these three resources in the read-only inspection; this does not prove aliases are mutually exclusive or empty. Verify outbound synchronization into the PMS as well. Do not remap the existing published listing or certify the new draft’s taxes automatically.
4. Only after certification: migrate production with new linking disabled, deploy application and worker, smoke-test unlinked paths, explicitly activate, then link Renea’s existing listings. Do not remove existing shared groups or roll back to an unaware application once groups exist.

**Cost note:** staging is retained for remaining tests and continues accruing the authorized hourly charge. The production site and database remain untouched.
