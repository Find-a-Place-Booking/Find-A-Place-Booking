# Find A Place Booking — Linked Rental Configurations v2
## Quality-control report | December 11, 2026

**Decision: staging candidate only; production release gate closed.** The original candidate's account-wide locking and malformed readiness expression have been replaced. Additional review found a payment-intent sibling-calendar omission and cleanup/worker contention risks; the revised package addresses these with targeted reads, conditional locks and bounded retries. Production has not been changed.

### Changes and risk assessment

| Area | Revision | Remaining risk / release evidence |
|---|---|---|
| Existing unlinked inventory | Retains unit-level locks and single-unit conflicts; no account-wide shared lock | Measure query overhead; verify unlinked regressions on staging |
| Linked checkout | Group-only non-waiting lock; peer date checks at hold, pre-payment, confirmation and change; database block guard | Real two-session and Stripe test-mode transactions required |
| Cancellation/expired holds | Original lock for block cancellation/deletion, preserving global cleanup | Verify complete cancellation/refund/expiry workflows |
| ResNexus | Existing resource mappings stay separate; group readiness and unresolved ranges; bounded worker retry | Verify all external resources, worker lease/retry, and outbound calendar behavior |
| Search/calendar | Linked dates displayed; fallback only when unlinked or verified legacy schema | Test read-path latency, pagination, and schema-cache behavior on staging |
| Stripe payment confirmation | Bounded retry only for exact rolled-back linked lock failure; existing error handling retained | Verify test-mode webhook idempotency and reconciliation; no fee/payout changes |
| Access/lifecycle | Same-org authorization, RLS, secure view, guarded unlink and transfer | Execute role tests and security advisors on staging |
| Other integrations | Initial linked scope manual + ResNexus only; unlinked iCal/other PMS remain in place | Additional providers require sibling live refresh before linking support |

### Executed checks

- 5 local Python tests passed: installer dry run/application on synthetic source snippets, refusal on changed source or conflicting new file, SQL lexical balance and safety markers.
- 9 Node mock tests passed: missing-schema handling, legacy-version probe, cache-staleness refusal, membership results, deduplication/chunking, permission/error handling and separate privileged probe.
- 3 new TypeScript files passed syntax transpilation, not full repository type checking.
- 14 readiness cases and 12 overlap/hold-grace cases passed as read-only synthetic SQL SELECT fixtures on PostgreSQL 17.6. These do not install the proposed functions.
- All 20 pinned production function versions and lock-pattern counts matched. Main source base matched `8d0b49d06e446ebe5c03adcc5e2726de0c8fa53a`.
- Production has no new inventory table/view. The 12-person Whitetail listing was still published and its ResNexus mapping healthy; the four-person listing was still an unmapped draft.

### Blockers and decisions

No FAP staging branch exists in the connected account, there is no local PostgreSQL server or full app checkout/dependencies, and GitHub write access had returned 403. Therefore no full database migration execution, two-session checkout, full Next.js/worker build, Stripe test payment, real provider integration test, role/permission execution or performance/load test has been completed. No production activation has been attempted. The 40 passed checks are local/synthetic, not 40 end-to-end tests.

Whitetail's third ResNexus resource must be accounted for: existing 12-person listing maps to master Crystal Ridge; ResNexus also advertises WITH and WITHOUT bunkroom. Do not assume a master resource reflects all bookings. If the third independently bookable resource is absent from the two calendars' union, the connector needs further extension. Tax certification for the four-person listing remains separate.

### Release sequence

Stage and build the source; apply the disabled SQL to an isolated clone; verify both website and worker; enable only in staging; run the rollback fixture and actual concurrency/payment/provider regression matrix; verify RLS/advisors and performance. After all gates pass, migrate production disabled, deploy app and worker, smoke-test, then explicitly enable. Disable new link/unlink operations without removing existing group safeguards if necessary.
