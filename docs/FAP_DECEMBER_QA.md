# December 7 QA follow-up

Use this complete overlay instead of the earlier December ZIP. This is not a deployed build.

## Changes made in the QA pass
- Gift certificate export uses measured text blocks, top-aligned text and vertical centering; fixes discount/property-name crowding. Long URLs and text wrap inside the card.
- Full-width stacked actions on small phones; no horizontal overflow in the component harness.
- Certificate copy says limited uses rather than claiming an exact unreserved count from the redemption count alone.
- Added seven executable server-action tests with mocked authenticated context, RPCs and email provider; original nine tests still pass.

## Evidence and limits
- 16/16 Node regression tests passed (syntax, promo logic, route wiring, mocked server-action permission and failure tests).
- Chromium component harness at 1280, 390 and 320 pixels: six primary/eleven expanded filters, URL encoding, gift inputs and preview, theme switching, image download, discount selection, mock email response and manual search/empty state. Actual component code with local React 16 and a test-only state shim, mock Next links/server action, and substitute global shell styles. No real Next.js build or production CSS verification. PDF printing and real clipboard/email delivery not verified.
- Read-only production DB: 64 published, 10 draft, 2 paused, 3 archived; 26 intro offer records before lodging-type exclusion; eight active non-intro promo codes. Required RPCs exist. No production writes.
- Public homepage still showed old promo layout; new deals page could not be accessed via web retrieval. Host/admin authenticated sessions unavailable. No payment, reservation, email, publication, or legal policy was triggered.
- Vercel deployment lookup unavailable to connected account; direct live browser networking unavailable. Run full repository typecheck/build and signed-in preview verification before production.

## URLs after overlay deployment
- https://www.findaplacebooking.com/
- https://www.findaplacebooking.com/deals
- https://www.findaplacebooking.com/host/rates (choose own property, create ordinary promotion, Gift cards)
- /host/rates/[slug]/gift-card (replace with own property slug)
- https://www.findaplacebooking.com/host/help
- https://www.findaplacebooking.com/admin/operations
- https://www.findaplacebooking.com/admin/manual
- https://www.findaplacebooking.com/sitemap.xml

## Remaining scope and checks
Gift certificates use existing codes; users manually enter the code at checkout. Design currently supports three themes and message/recipient, not custom uploaded images/logos/colors or persisted designs. Email sends HTML/text, not a PNG/PDF attachment; same-day provider idempotency is per host and promo. Admin reminder drafts open a mail client; no auto-send yet. Host diagnostics only cover submission issues, not the complete admin publication checks. No PriceLabs connection or legal terms activation; influencer work deferred. Full booking redemption, concurrency, authentication, email delivery, publishing, actual CSS and responsive integration require preview verification. Do not test by making a live paid reservation or publishing an unapproved listing.
