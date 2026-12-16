import Link from "next/link";
import { AdminShell } from "@/components/AdminShell";
import { getAdminContext, hasAnyAdminRole } from "@/lib/admin/context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Technical manual", robots: { index: false, follow: false, noarchive: true, nocache: true } };

const chapters = [
  {
    "title": "Architecture and service ownership",
    "blocks": [
      {
        "heading": "Web application",
        "body": "The marketplace, host portal and admin portal run in the same Next.js App Router application. GitHub repository: Find-a-Place-Booking/Find-A-Place-Booking, default branch main. Vercel hosts the web application and its scheduled HTTP routes. The canonical public website is https://www.findaplacebooking.com."
      },
      {
        "heading": "Data and external services",
        "body": "Supabase provides PostgreSQL, Auth and Storage. Stripe Connect processes direct charges on host connected accounts. Resend delivers transactional email. Mapbox provides mapping and geocoding; Cloudflare Turnstile protects supported public checkout actions. The independent ResNexus worker is a Node.js/Playwright service intended for Railway, separate from the Vercel web application."
      },
      {
        "heading": "Integration boundaries",
        "body": "Browser → Next.js pages and APIs → Supabase; checkout API → Stripe connected account → signed webhook → Supabase confirmation → Resend. Calendar cron → iCal/ThinkReservations → Supabase availability. ResNexus worker → external calendar resources → Supabase synchronization RPCs. Public pages read published inventory; the database enforces reservations and access. The incoming maintainer must confirm production deployment, DNS, billing ownership and worker configuration in the provider dashboards."
      }
    ],
    "refs": [
      "package.json",
      "next.config.ts",
      "vercel.json",
      ".env.example",
      "resnexus-worker/Dockerfile"
    ]
  },
  {
    "title": "Repository, build and development",
    "blocks": [
      {
        "heading": "Code layout",
        "body": "app/ contains public, host and admin routes, API handlers and server actions. components/ contains UI; lib/ contains domain logic and service adapters. supabase/ contains SQL and migration artifacts. resnexus-worker/ is an independently built service. package.json declares Next.js 16.4.6, React 19.2.0, Supabase JS 2.114.0 and Stripe 22.4.0 in the inspected revision."
      },
      {
        "heading": "Local setup",
        "body": "Clone the repository; use the Node version supported by the deployment and package lock. Run npm ci. Populate .env.local with staging credentials following .env.example; never commit it. Run npm run dev, npm run typecheck, npm run qa:build, npm run qa:webapp and npm run build. The build/dev/typecheck scripts invoke scripts/fap-prepare-build.cjs. In resnexus-worker/, install its dependencies and run npm run check."
      },
      {
        "heading": "Documentation history",
        "body": "The existing root README describes the linked rental configurations release candidate, not a complete platform install. Consult STAGING-INTEGRATION-REPORT.md and actual migrations, current code, and deployed revision before using historical release instructions."
      }
    ],
    "refs": [
      "package.json",
      "README.md",
      "STAGING-INTEGRATION-REPORT.md",
      "resnexus-worker/package.json"
    ]
  },
  {
    "title": "Supabase data model",
    "blocks": [
      {
        "heading": "Accounts and inventory",
        "body": "organizations owns property and payment relationships. organization_members links profiles and organizations. properties represents the listing/business record and property_units represents bookable inventory. property_images, property_videos, unit_amenities, unit_policies, unit_rate_settings, unit_rate_rules, unit_fees, unit_custom_fees, unit_add_ons, unit_stay_rules and unit_booking_day_rules store listing-specific settings. Storage references are not interchangeable with public URLs."
      },
      {
        "heading": "Reservations and operations",
        "body": "reservations carries the unit, reservation status, payment status, rate and policy snapshots. availability_blocks stores inventory restrictions; rental_configuration_members and rental_configuration_availability represent shared inventory. payments, refunds, reservation_payouts, financial_ledger_entries and processor_events retain financial state. notification_deliveries, reservation_events, audit_logs and booking_attempt_events support operations."
      },
      {
        "heading": "Schema maintenance",
        "body": "Use the migration history and PostgreSQL catalog to confirm exact foreign keys, constraints, RLS policies, grants, triggers, RPC signatures and view definitions. On the inspected production database, all 102 ordinary public-schema tables had RLS enabled; this is not evidence that every individual policy is correct. Never update a booking, balance or publication status directly to bypass its transaction. Run migrations in staging, record changes in source, and check schema cache and role execution."
      }
    ],
    "refs": [
      "organizations",
      "organization_members",
      "properties",
      "property_units",
      "reservations",
      "availability_blocks",
      "payments",
      "processor_events",
      "financial_ledger_entries"
    ]
  },
  {
    "title": "Authentication, roles and security",
    "blocks": [
      {
        "heading": "Auth clients",
        "body": "lib/supabase/config.ts resolves NEXT_PUBLIC_SUPABASE_URL plus NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, falling back to NEXT_PUBLIC_SUPABASE_ANON_KEY. lib/supabase/server.ts creates the cookie-scoped client and retries transient read requests once, not mutations. lib/supabase/admin.ts creates a privileged server-only client using SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY."
      },
      {
        "heading": "Authorization",
        "body": "The proxy matcher covers /host and /admin. getAdminContext verifies a Supabase Auth subject, matching profile, active admin_users record and admin_role_assignments. Roles are SUPER_ADMIN, FINANCE_ADMIN, OPERATIONS_ADMIN, PARTNER_ADMIN and SUPPORT. Host organization membership and database RLS must be verified before accessing or mutating tenant data. A page-level permission check is not a substitute for authorization in every server action and API."
      },
      {
        "heading": "Security controls",
        "body": "Turnstile protects the checkout security check. Guest access tokens are signed server-side using BOOKING_GUEST_TOKEN_SECRET. Stripe webhooks use signed raw payloads. Private calendar feeds, access codes, customer data, PMS credentials and service keys must not be logged or exposed. next.config.ts defines frame, content-type, referrer and permission headers. Test anonymous, host, other-host and admin access after authorization changes."
      }
    ],
    "refs": [
      "proxy.ts",
      "lib/supabase/config.ts",
      "lib/supabase/server.ts",
      "lib/supabase/admin.ts",
      "lib/admin/context.ts",
      "lib/payments/booking-runtime.ts",
      "next.config.ts"
    ]
  },
  {
    "title": "Host onboarding and publication",
    "blocks": [
      {
        "heading": "Draft lifecycle",
        "body": "host_onboarding_drafts stores progress, property linkage and accepted agreement evidence. Host and admin publish actions use guarded database functions rather than direct status changes. Required inputs include core listing information, active unit, photos, rates, capacity, cancellation terms, address, calendar readiness, tax certification and payment readiness. Review the current readiness result instead of guessing what a host lacks."
      },
      {
        "heading": "Property configuration",
        "body": "Host dashboard → Properties → Edit property. Independent listing records have their own rates, photos, taxes, guest email rules, policies and nearby experiences. Archived records must not be confused with published listings. Hosts must accept applicable agreements themselves. The admin operations queue provides readiness diagnostics and manual reminders."
      },
      {
        "heading": "Administration",
        "body": "/admin/operations contains the unfinished listing workflow. /admin/hosts provides account lookup and /admin/properties provides listing review. Do not publish by directly editing properties.status or copy another listing’s tax certification."
      }
    ],
    "refs": [
      "host_onboarding_drafts",
      "host_terms_acceptances",
      "host_publish_property_acknowledged",
      "admin_finish_and_publish_listing",
      "property_nearby_experiences",
      "/admin/operations"
    ]
  },
  {
    "title": "Public search, maps and SEO",
    "blocks": [
      {
        "heading": "Discovery",
        "body": "/stays loads published inventory via getPublishedProperties, normalizes search radius, applies nearby destination search, collection filters and partner ordering. The collection keys in app/stays/page.tsx include Cabin, Hot tub, Luxury stays, Unique stays, Buffalo National River, Sleeps 8+, RV Site, Waterfront, Pet friendly, ATV access, Budget Friendly and 2+ bedrooms."
      },
      {
        "heading": "Ranking and map logic",
        "body": "Partner priority and introductory offer sorting do not override publication or availability eligibility. Keep public map coordinates separate from private street-address data. Mapbox supplies mapping and geocoding; confirm tokens and domain restrictions in the provider dashboard."
      },
      {
        "heading": "SEO",
        "body": "Keep listing slugs, slug history, canonical routes, metadata and managed copy consistent. Preserve category query keys so external social posts continue to resolve. Test public pages and date-filtered results after changing listing queries."
      }
    ],
    "refs": [
      "app/stays/page.tsx",
      "lib/public/listings.ts",
      "lib/public/nearby-destination-search.ts",
      "lib/public/partner-priority.ts",
      "lib/public/buffalo-river-discovery.ts",
      "listing_slug_history"
    ]
  },
  {
    "title": "Booking engine and concurrency",
    "blocks": [
      {
        "heading": "Availability and hold",
        "body": "/api/booking/availability reads date blocks, shared inventory and applicable stay rules. /api/booking/hold validates the security check, calendar readiness and booking-day rules and invokes create_guest_taxed_reservation_hold. Dates use check-in inclusive/check-out exclusive overlap semantics. A browser calendar is not the final authority; database transaction checks protect actual inventory."
      },
      {
        "heading": "Payment and confirmation",
        "body": "/api/booking/payment-intent checks guest verification and policy readiness, external/shared inventory and payment account readiness before claiming a payment and creating the Stripe intent. /api/stripe/webhook verifies the event and invokes confirm_reservation_payment on successful payment. Reservation records and payment records must be reconciled together."
      },
      {
        "heading": "Abandonment and overlap",
        "body": "service_expire_abandoned_holds releases expired inventory through guarded database logic. Test two concurrent guests attempting overlapping dates, a hold against a new external import, cancellation, change requests and confirmation racing with calendar updates. Never retry a charge just because the browser or network timed out."
      }
    ],
    "refs": [
      "app/api/booking/availability/route.ts",
      "app/api/booking/hold/route.ts",
      "app/api/booking/payment-intent/route.ts",
      "app/api/stripe/webhook/route.ts",
      "create_guest_taxed_reservation_hold",
      "confirm_reservation_payment",
      "service_expire_abandoned_holds"
    ]
  },
  {
    "title": "Stripe Connect and financial routing",
    "blocks": [
      {
        "heading": "Account structure",
        "body": "Host payment accounts are represented by payment_accounts and payment_account_assignments. The host connected account is the merchant account for direct charges. createDirectPaymentIntent uses Stripe PaymentIntents with stripeAccount set to the connected account and application_fee_amount when applicable. It uses a stable payment-record idempotency key. The platform is not an escrow service."
      },
      {
        "heading": "Commission and processing",
        "body": "Reservation records preserve commission tier, base and rate. Observed configured tiers are STANDARD_7 = 700 bps (7%) and PARTNER_5 = 500 bps (5%). Application fee totals can contain additional configured components, including processing adjustments, and must not be treated as commission alone. payments separately records processor fee actuals, host/platform shares and credits. Review current fee rollout and saved reservation totals before changing fees."
      },
      {
        "heading": "Environment separation",
        "body": "STRIPE_SECRET_KEY and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY must both be TEST or both LIVE. Payment accounts and reservation/payment rows are environment-scoped. The live checkout dependency gate requires Turnstile, Resend, site URL, cron, webhook, fee and guest-token configuration. Confirm charges_enabled and payouts_enabled on the connected account; inspect live/test settings in Stripe before making changes."
      }
    ],
    "refs": [
      "lib/payments/stripe-checkout.ts",
      "lib/payments/booking-runtime.ts",
      "payment_accounts",
      "payment_account_assignments",
      "reservations",
      "payments",
      "fap_guest_fee_rollout"
    ]
  },
  {
    "title": "Stripe webhooks, refunds, disputes and payouts",
    "blocks": [
      {
        "heading": "Webhook setup",
        "body": "Configure Stripe platform and connected-account event destinations to the applicable /api/stripe/webhook endpoint. STRIPE_WEBHOOK_SECRET and STRIPE_CONNECT_WEBHOOK_SECRET are signing secrets. The handler verifies raw signatures, persists processor_events and processes account/capability updates, payment_intent.succeeded/failed, refund events, dispute events and supported host subscription events. Compare environment, amount, currency and account against the reservation/payment record."
      },
      {
        "heading": "Refunds",
        "body": "Connected refunds use the host account and stable refund-record idempotency keys. The inspected helper sets refund_application_fee false; application-fee reconciliation is handled separately. record_refund_result and record_application_fee_refund_result track distinct outcomes. The refund cron reconciles pending refunds. Respect the reservation’s accepted policy and actual provider state; never issue a duplicate refund."
      },
      {
        "heading": "Payouts and reconciliation",
        "body": "reservation_payouts tracks eligibility and provider status; eligibility is not a guarantee of the host’s bank settlement date. Verify Stripe connected-account balance/payout configuration, actual payout, payment and ledger records. The existence of payout functions does not prove a scheduled payout process is active. Confirm the current provider configuration before promising payout dates or editing the workflow."
      }
    ],
    "refs": [
      "app/api/stripe/webhook/route.ts",
      "lib/payments/stripe-checkout.ts",
      "app/api/cron/refunds/route.ts",
      "processor_events",
      "refunds",
      "reservation_payouts",
      "financial_ledger_entries"
    ]
  },
  {
    "title": "Pricing, taxes, policies and promotions",
    "blocks": [
      {
        "heading": "Price inputs",
        "body": "Nightly rates, date-specific rules, minimum stay, booking-day rules, cleaning fees, pet/custom fees, add-ons and promotions are independent inputs. Calculate using the authoritative quote/hold path, not a browser-only total. Preserve the reservation’s stored monetary snapshot when host settings change."
      },
      {
        "heading": "Tax model",
        "body": "property_tax_profiles, property_tax_lines, tax_rules and tax_rule assignments describe certified property configuration; the booking flow stores tax results. Hosts are responsible for their applicable lodging tax obligations under the platform model. Confirm the current tax ledger, payment routing and remittance behavior before changing or representing tax handling. Do not overwrite old tax snapshots or reuse certifications."
      },
      {
        "heading": "Policies and promotions",
        "body": "platform_policy_versions, host_terms_acceptances and reservation_policy_acceptances record versioned acceptance. Changes to website policy copy must not retroactively rewrite reservations. Promotion codes and promotion_reservations govern redemption; verify expiry, scope and use limit. /deals is an introductory offers collection, separate from the normal promo workflow."
      }
    ],
    "refs": [
      "unit_rate_settings",
      "unit_rate_rules",
      "unit_custom_fees",
      "unit_add_ons",
      "property_tax_profiles",
      "property_tax_lines",
      "tax_rules",
      "tax_ledger_entries",
      "tax_remittances",
      "reservation_policy_acceptances",
      "promotion_codes",
      "promotion_reservations"
    ]
  },
  {
    "title": "iCal and ThinkReservations calendar integrations",
    "blocks": [
      {
        "heading": "Import path",
        "body": "The Vercel calendar-sync route loads active ICAL and ThinkReservations PMS_API connections, applies the last-attempt cutoff and calls the relevant sync adapter. CALENDAR_SYNC_INTERVAL_MINUTES defaults to 15 in source. Imported blocks are scoped by unit and connection; calendar_sync_runs records attempts."
      },
      {
        "heading": "Export path",
        "body": "Calendar export tokens represent private unit feed access. Import and export are separate directions; confirm both in the PMS/channel before describing a connection as two-way. An iCal feed does not inherently push a new booking into a PMS as a full reservation."
      },
      {
        "heading": "Troubleshooting",
        "body": "Inspect the authoritative upstream resource, correct unit mapping, provider connection, last successful attempt and date coverage. Compare a known blocked date in upstream and marketplace calendars. Do not delete external blocks to force a booking. Linked inventory requires every relevant sibling resource to be represented; unsupported combinations must not be enabled without tests."
      }
    ],
    "refs": [
      "app/api/cron/calendar-sync/route.ts",
      "lib/calendar/sync-ical.ts",
      "lib/calendar/sync-thinkreservations.ts",
      "calendar_connections",
      "calendar_export_tokens",
      "calendar_sync_runs"
    ]
  },
  {
    "title": "ResNexus browser worker",
    "blocks": [
      {
        "heading": "Independent service",
        "body": "resnexus-worker is a Node.js ESM service with Playwright 1.55.0, using mcr.microsoft.com/playwright:v1.55.0-noble. npm start loads the watchdog and worker; npm run check validates key worker modules. Railway is the intended deployment service; the actual service identifier, deployed revision and environment values must be checked in its dashboard."
      },
      {
        "heading": "Data flow",
        "body": "The worker polls for leased browser accounts, processes mapped external resources and applies an account snapshot through service_apply_resnexus_browser_account_sync. resnexus_browser_accounts, resnexus_resource_mappings, resnexus_account_runs and resnexus_unresolved_windows record mapping and synchronization state. Failures are recorded rather than silently treating unknown inventory as available."
      },
      {
        "heading": "Configuration and operations",
        "body": "The worker reads SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and PMS_CREDENTIAL_ENCRYPTION_KEY. The same credential-encryption key must be preserved between compatible application/worker releases. Source defaults include 20-second polling, 600-second lease, 730-day lookahead and 7-day lookback; live variables may override. Check worker health/logs, last success, challenge state and correct resource coverage. Browser imports do not prove booking write-back."
      }
    ],
    "refs": [
      "resnexus-worker/package.json",
      "resnexus-worker/Dockerfile",
      "resnexus-worker/src/index.mjs",
      "resnexus-worker/src/crypto.mjs",
      "resnexus_resource_mappings",
      "resnexus_account_runs"
    ]
  },
  {
    "title": "Linked rental configurations",
    "blocks": [
      {
        "heading": "Inventory groups",
        "body": "rental_configuration_members links unit_id to inventory_id and organization_id. rental_configuration_availability and service_rental_configuration_ranges expose shared availability. A single physical rental can have alternate listing configurations while keeping separate rates, fees, capacity, photos, taxes and reservation records."
      },
      {
        "heading": "Consistency",
        "body": "Availability, hold, payment and confirmation paths must enforce sibling overlap. For external calendars, independently map and verify the relevant resources. A missing or unverified mapping is not proof of availability. Use the guarded link_rental_configurations and unlink_rental_configuration functions rather than manual row changes."
      },
      {
        "heading": "Release constraints",
        "body": "The production schema contains the shared view and relevant v2 functions. The repository includes a historical staged candidate with stated limitations for shared iCal/PMS imports. Verify actual runtime permissions, supported provider combinations, concurrent hold tests and deployed worker revision before expanding the feature. Do not roll back to a non-linked-aware application while groups exist."
      }
    ],
    "refs": [
      "lib/calendar/rental-configurations.ts",
      "rental_configuration_members",
      "rental_configuration_availability",
      "service_rental_configuration_ranges",
      "link_rental_configurations",
      "unlink_rental_configuration",
      "README.md"
    ]
  },
  {
    "title": "Email delivery and recovery",
    "blocks": [
      {
        "heading": "Delivery service",
        "body": "Resend is the transactional email provider. lib/notifications/transactional-email.ts formats branded messages, tracks delivery and retries through notification_deliveries. The record stores type, status, attempts, provider ID and stored content. SENT means the provider accepted the message, not necessarily inbox delivery. Booking and relevant payment messages also generate platform operational copies."
      },
      {
        "heading": "Host emails",
        "body": "host_guest_email_rules is property-scoped. Before-check-in and after-checkout schedules use the property’s local time and saved instructions. /host/guest-emails exposes per-property configuration. Reservation-specific access details must not be copied or logged. The host-automation cron evaluates due guest emails."
      },
      {
        "heading": "Recovery and gaps",
        "body": "The notifications cron retries failed delivery records and onboarding feedback emails. Checkout recovery and booking recovery are separate guest workflows. Manual unfinished-host outreach is available under /admin/operations. The onboarding-reminders module adds a separate service-role-only queue and delivery ledger, enabled only by HOST_ONBOARDING_REMINDERS_ENABLED=true after migration and verification. It excludes converted drafts and non-actionable listings; owner email confirmation is checked before dispatch. Four stages are spaced at 1, 3, 7 and 14 days, with subsequent intervals measured from the last accepted email. /admin/onboarding-reminders supports preview, pause and manual next reminder. Ambiguous delivery outcomes require reconciliation rather than automatic replay. A centralized consent-aware marketing contact list remains separate and is not implemented by this module."
      }
    ],
    "refs": [
      "lib/notifications/transactional-email.ts",
      "lib/notifications/host-guest-automations.ts",
      "app/api/cron/notifications/route.ts",
      "app/api/cron/host-automation/route.ts",
      "notification_deliveries",
      "host_guest_email_rules",
      "/admin/notification-health"
    ]
  },
  {
    "title": "Guest and host web apps",
    "blocks": [
      {
        "heading": "Host application",
        "body": "The host web app is available at /host/mobile. host_mobile_access stores organization entitlement and subscription-related state. The host portal and guest marketplace remain distinct permission boundaries; mobile UI cannot be the only enforcement mechanism."
      },
      {
        "heading": "Subscription behavior",
        "body": "lib/payments/host-mobile-billing.ts defines mobileAppEnabled and a mobileBillingEnabled function that returns false in the inspected revision. Subscription event handlers and partner renewal reconciliation exist; do not describe paid mobile subscriptions as active without a verified later release. Partner verification is independent from lodging payment records."
      },
      {
        "heading": "Release updates",
        "body": "next.config.ts emits NEXT_PUBLIC_FAP_WEBAPP_RELEASE based on deployment identity. Test installed app updates, navigation, sign-in/out, unauthorized access, mobile calendar and property workflows when deploying. Verify actual manifest and service-worker paths from the deployed app before modifying them."
      }
    ],
    "refs": [
      "lib/payments/host-mobile-billing.ts",
      "lib/payments/host-app-events.ts",
      "app/api/cron/host-mobile-billing/route.ts",
      "next.config.ts",
      "host_mobile_access"
    ]
  },
  {
    "title": "Scheduled jobs and background processing",
    "blocks": [
      {
        "heading": "Vercel schedule (UTC)",
        "body": "/api/cron/calendar-sync — */15 * * * * — iCal/ThinkReservations and expired hold cleanup.\n/api/cron/notifications — 5,20,35,50 * * * * — failed notification and onboarding feedback retry.\n/api/cron/checkout-recovery — */5 * * * * — unfinished checkout recovery.\n/api/cron/host-automation — */5 * * * * — scheduled guest emails.\n/api/cron/booking-recovery — 12,27,42,57 * * * * — booking recovery.\n/api/cron/refunds — 10,25,40,55 * * * * — pending refund reconciliation.\n/api/cron/host-mobile-billing — 0 * * * * — partner subscription renewal cleanup.\n/api/cron/indexnow — 43 8 * * * — search index submission schedule.\n/api/cron/onboarding-reminders — 30 15 * * * — bounded host reminder dispatch when enabled."
      },
      {
        "heading": "Authorization and monitoring",
        "body": "Protected cron routes compare the Authorization bearer header against CRON_SECRET. Vercel configuration declares schedules; provider logs establish actual execution. The ResNexus worker polls independently. Inspect invocation logs and database results before rerunning jobs; never invoke a mutating job against production merely as a connectivity test."
      }
    ],
    "refs": [
      "vercel.json",
      "app/api/cron/calendar-sync/route.ts",
      "app/api/cron/notifications/route.ts",
      "app/api/cron/host-automation/route.ts",
      "app/api/cron/refunds/route.ts",
      "app/api/cron/checkout-recovery/route.ts",
      "app/api/cron/host-mobile-billing/route.ts"
    ]
  },
  {
    "title": "Configuration register — variable names only",
    "blocks": [
      {
        "heading": "Core and Supabase",
        "body": "NEXT_PUBLIC_APP_ENV, NEXT_PUBLIC_SITE_URL, BOOKING_CHECKOUT_ENABLED, BOOKING_GUEST_TOKEN_SECRET, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY), SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY). Guest token secret must be at least 32 characters; rotate only with a plan for existing access links."
      },
      {
        "heading": "Stripe",
        "body": "STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_CONNECT_WEBHOOK_SECRET, STRIPE_CONNECT_CLIENT_ID, STRIPE_PROCESSING_RATE_BPS, STRIPE_PROCESSING_FIXED_CENTS. Keep account secrets and webhook signing secrets server-side. Review environment-specific mobile billing keys in source before enabling those features."
      },
      {
        "heading": "Email",
        "body": "RESEND_API_KEY, RESEND_INBOUND_API_KEY, EMAIL_DOMAIN, EMAIL_FROM_BOOKINGS, EMAIL_FROM_SUPPORT, EMAIL_FROM_SYSTEM, EMAIL_PLATFORM_NAME, EMAIL_INTERNAL_ALERT_TO, RESEND_WEBHOOK_SECRET, RESNEXUS_INBOUND_DOMAIN. Confirm sender verification, DNS and any active inbound routes before transferring provider ownership."
      },
      {
        "heading": "Security and maps",
        "body": "NEXT_PUBLIC_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, TURNSTILE_EXPECTED_HOSTNAME, NEXT_PUBLIC_MAPBOX_TOKEN, MAPBOX_GEOCODING_TOKEN. Browser-designated keys must be appropriately restricted. Never expose server secrets through NEXT_PUBLIC variables."
      },
      {
        "heading": "Calendars, cron and worker",
        "body": "Application: CRON_SECRET, CALENDAR_SYNC_INTERVAL_MINUTES, PMS_SYNC_LOOKAHEAD_DAYS, PMS_CREDENTIAL_ENCRYPTION_KEY. Worker: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PMS_CREDENTIAL_ENCRYPTION_KEY, RESNEXUS_WORKER_ID, RESNEXUS_POLL_SECONDS, RESNEXUS_LEASE_SECONDS, RESNEXUS_SYNC_LOOKAHEAD_DAYS, RESNEXUS_SYNC_LOOKBACK_DAYS, RESNEXUS_MAX_CALENDAR_PAGES, RESNEXUS_HEADLESS, PORT."
      },
      {
        "heading": "Configuration procedure",
        "body": "The listed names come from .env.example and inspected source, not a live export. Review current process.env references for optional and newer keys. Maintain a private register of service owners, environments, secret locations and rotation procedures. Do not place secret values, private URLs or account IDs in the public GitHub repository or this manual."
      }
    ],
    "refs": [
      ".env.example",
      "lib/supabase/config.ts",
      "lib/payments/booking-runtime.ts",
      "resnexus-worker/src/index.mjs",
      "resnexus-worker/src/crypto.mjs"
    ]
  },
  {
    "title": "Deployment and release procedure",
    "blocks": [
      {
        "heading": "Before release",
        "body": "Check current production commit and branch, deployment project, staging database and Stripe TEST credentials. Review source diff and all migrations. Run npm ci, typecheck, qa:build, qa:webapp, build and the worker check where applicable. Exercise relevant integration tests with test accounts and non-real guest contacts. Check row-level authorization and financial idempotency."
      },
      {
        "heading": "Release ordering",
        "body": "Apply reviewed compatible database prerequisites first when needed, then deploy the application and worker, verify schema visibility and smoke test, then activate gated functionality. Use Vercel production deployment status and actual domain assignment as evidence. Do not apply a schema change merely to deploy documentation."
      },
      {
        "heading": "Rollback",
        "body": "Use a prior compatible Vercel deployment and matching worker revision. Assess database compatibility before rollback; do not remove existing linked inventory support or memberships while active groups exist. Database rollback cannot undo a captured charge, refund or sent email; reconcile external effects first. Record the release, reason, commit and verification outcome."
      }
    ],
    "refs": [
      "package.json",
      "vercel.json",
      "README.md",
      "STAGING-INTEGRATION-REPORT.md"
    ]
  },
  {
    "title": "Quality assurance and regression checklist",
    "blocks": [
      {
        "heading": "Public and host",
        "body": "Verify published search and category URLs, partner ordering, map and availability, property photos, rates and fees, host login/permissions, onboarding, tax certification and publication. Check desktop/mobile, guest and host app navigation and portal access boundaries."
      },
      {
        "heading": "Booking and money",
        "body": "Exercise valid and invalid dates, overlapping holds, expired holds, external calendar blocks, fee/tax totals, guest verification, policy acceptance, Stripe TEST connected-account payment, webhook replay, failure/cancellation/refund and ledger reconciliation. Verify expected email delivery once and check that duplicate sends or payments are prevented."
      },
      {
        "heading": "Operations and recovery",
        "body": "Verify provider sync health, manual holds, linked inventory, retry behavior, email status, admin reports, security and error logs. Use a staging database for destructive and concurrency tests. Record passed, failed and untested items; a successful build is not an end-to-end certification."
      }
    ],
    "refs": [
      "package.json",
      "README.md",
      "/admin/booking-health",
      "/admin/notification-health",
      "/admin/calendars",
      "/admin/operations"
    ]
  },
  {
    "title": "Troubleshooting and disaster recovery",
    "blocks": [
      {
        "heading": "Booking or money incident",
        "body": "Correlate booking_attempts, booking_attempt_events, reservations, payments and processor_events. Confirm the connected Stripe account, environment, payment intent and charge status. Reconcile before replaying any operation. For a refund, inspect both refund state and application-fee state."
      },
      {
        "heading": "Calendar or email incident",
        "body": "Compare upstream calendar and exact resource mapping to current availability blocks and shared groups; restrict affected inventory if freshness cannot be established. Check calendar_sync_runs or ResNexus account runs. For email, check notification_deliveries, provider message ID and Resend delivery/bounce logs. Do not treat provider acceptance as inbox delivery."
      },
      {
        "heading": "Recovery procedure",
        "body": "Maintain verified backups of PostgreSQL and storage, versioned source, secure credential inventory and a tested restore procedure. Confirm retention and recovery objectives in provider dashboards. Restore in isolated staging first, validate permissions and storage, reconcile Stripe, calendars and email state, then reopen production only after checks. Avoid replaying irreversible external actions."
      }
    ],
    "refs": [
      "/admin/booking-health",
      "/admin/notification-health",
      "/admin/calendars",
      "/admin/audit",
      "booking_attempts",
      "processor_events",
      "notification_deliveries"
    ]
  },
  {
    "title": "Ownership transfer and verification register",
    "blocks": [
      {
        "heading": "Required access",
        "body": "Incoming maintainer needs appropriately scoped named access to GitHub, Vercel, Supabase, Stripe, Resend, Railway, DNS/domain registrar, Mapbox and Cloudflare. Verify billing ownership and recovery contacts; transfer secrets through a private secret manager, not the repository. Document the actual production project identifiers in a restricted account inventory separate from public source."
      },
      {
        "heading": "Verified scope",
        "body": "This revision is based on repository source and read-only production database schema inspection dated December 15, 2026. The database contains shared-rental functions/view and the stated commission tiers. Actual Vercel project settings, Railway deployment settings, live Stripe/Resend dashboards, DNS settings, backup retention, complete RLS policy behavior and end-to-end provider execution were not independently confirmed. Validate these before an ownership transfer."
      },
      {
        "heading": "Maintenance",
        "body": "Update this manual with each significant architecture, fee, integration, database or release change. Preserve the source revision and date of verification. Unfinished host onboarding automation and centralized consent-aware email management remain separate development tasks. Historical release-candidate notes are not current deployment certification."
      }
    ],
    "refs": [
      "GitHub main",
      ".env.example",
      "vercel.json",
      "provider dashboards",
      "database migration history"
    ]
  }
] as const;

export default async function TechnicalManual({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const context = await getAdminContext();
  if (!hasAnyAdminRole(context, ["SUPER_ADMIN", "OPERATIONS_ADMIN"])) {
    return <AdminShell active="technical-manual" eyebrow="Internal reference" title="Technical manual" context={context}><section className="panel"><p>Technical documentation requires Super Admin or Operations Admin access.</p><Link href="/admin/manual">Operations manual</Link></section></AdminShell>;
  }
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const visible = chapters.map((chapter, index) => ({ chapter, index })).filter(({ chapter }) => JSON.stringify(chapter).toLowerCase().includes(query.toLowerCase()));
  return <AdminShell active="technical-manual" eyebrow="Engineering reference · December 15, 2026" title="Platform technical manual" context={context}>
    <section className="panel">
      <p>System architecture, implementation references, configuration and maintenance procedures for Find A Place Booking. This reference contains no credential values.</p>
      <p><Link href="/admin/manual">Operations manual</Link> · <Link href="/admin/operations">Operations queue</Link></p>
      <form action="/admin/technical-manual" method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ display: "grid", gap: 6, flex: "1 1 220px" }}>Search technical manual<input name="q" maxLength={200} defaultValue={query} placeholder="Stripe, calendar, database…" style={{ padding: 12, borderRadius: 8, border: "1px solid #a9b6ae" }} /></label>
        <button className="button button-small" type="submit">Search</button>{query ? <Link href="/admin/technical-manual">Clear search</Link> : null}
      </form>
      <p>{visible.length} of {chapters.length} chapters</p>
      <nav aria-label="Technical manual chapters" style={{ display: "grid", gap: 8 }}>{visible.map(({ chapter, index }) => <a key={index} href={"#chapter-" + (index + 1)}>{index + 1}. {chapter.title}</a>)}</nav>
    </section>
    {visible.map(({ chapter, index }) => <section key={index} id={"chapter-" + (index + 1)} className="panel" style={{ scrollMarginTop: 24 }}>
      <h2>{index + 1}. {chapter.title}</h2>
      {chapter.blocks.map((block) => <div key={block.heading}><h3 style={{ fontSize: "1rem", marginTop: 18 }}>{block.heading}</h3><p style={{ lineHeight: 1.75, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{block.body}</p></div>)}
      <details style={{ marginTop: 16 }}><summary>Implementation references</summary><ul>{chapter.refs.map((ref) => <li key={ref} style={{ overflowWrap: "anywhere" }}><code>{ref}</code></li>)}</ul></details>
    </section>)}
    {!visible.length ? <section className="panel"><p>No matching chapters. Try a shorter term.</p></section> : null}
  </AdminShell>;
}
