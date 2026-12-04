# Find A Place Booking — checkout reliability overlay

Based on production repository main commit `7d07adbc7095eb44d272346cf9672a15fedc8543` (December 4, 2026). Replacement files are relative to the repository root. Extract into the root, allow matching files to be replaced, review the changes, and run the normal GitHub/Vercel build. No database migration, env changes, calendar edits, fee changes, or Stripe changes are required by this overlay. The previous host/media update is not replaced.

## Changes

- Request a fresh single-use Cloudflare Turnstile token at reservation submission, not while the guest is still filling out checkout. Prevent duplicate hold submissions; permit retries after a failed challenge or script load. Keep live server-side security verification in place.
- Distinguish expired/reused token, security configuration, action, hostname and provider failures in the existing booking error telemetry. No raw token or secret is included in the guest error.
- Save the signed checkout URL only in the current tab while the hold is valid. Show a Continue your reservation button when guests return to the property's page. The existing server still validates the signed token and booking status. Clear local recovery state on confirmed or explicitly released checkout; preserve it when an exit request fails. This does not extend or remove inventory holds.
- Keep the reservation form mounted during a fresh submission after an expired resume. On an ambiguous recovery failure, show a retry option instead of encouraging a duplicate booking. Preserve Next.js history state while updating the checkout URL.
- Avoid putting the Reserve button back into a permanent checking state when the date picker emits the same date range.

## Validation performed

15 focused Node regression tests passed, including simulated security token success, duplicate submission, stale callback, rejection, timeout, blocked storage, same-origin/expiry validation, checkout wiring and mocked server-side verification. The new standalone TypeScript modules pass strict typechecking. All replacement TS/TSX files pass TypeScript syntax transpilation. The four replaced existing checkout components (other than the rewritten widget) and server verification source were checked against their GitHub blob hashes before edits.

## Before production deployment

Run `node --test tests/booking-security-resume.test.cjs`, `npm run typecheck` and `npm run build` in the complete repository. Test a preview with approved test payment credentials: iPhone Safari and desktop Chrome; slow form entry, retry after an expired/failed security check, double-click, go back to a stay during an active hold, resume and cancel/expire it, and complete a test reservation. Ensure another browser cannot bypass a hold, and confirm that a blocked/rejected challenge does not create one. Verify the exact production Turnstile expected hostname and configured site/secret keys; do not use test keys in live mode.

## Remaining checks

The production GitHub integration returned HTTP 403 for both tree and branch creation. Vercel production logs and direct Stripe access were unavailable. No deployment or full repository build was performed here. The precise Cloudflare rejection reason for the historical checkout failures remains unknown; fresh token handling addresses a concrete risk, but a key/hostname mismatch would still need an environment correction. Availability 403s in the examined 30-day window were crawler/headless traffic, so firewall rules were left untouched. Inquiry notification delivery is not durably tracked in the existing schema; a separate outbox/retry improvement and provider delivery review are recommended. No guest emails were sent and no live reservations were edited.
