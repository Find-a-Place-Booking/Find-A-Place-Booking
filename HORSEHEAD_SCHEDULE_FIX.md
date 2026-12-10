# Horsehead campaign schedule correction

The production campaign row was already corrected directly to `ends_at = 2026-12-24T06:00:00Z`, `drawing_date = 2026-12-24`, `deadline_approved = true`. No further database migration is needed for this overlay.

Extract the two source files into the repository and push. The public deadline displays the final day to enter (December 23 at midnight CT, end of day), rather than the midnight timestamp on December 24. The drawing displays December 24 before noon CT; this is an announced time window, not an automatic draw. The admin help text matches the new dates.

The existing cutoff remains database-driven and the existing payment routes, flyer, booking system and pricing are unchanged. Scott must deactivate both hosted Stripe links at midnight entering December 24 CT; directly shared hosted links remain outside the campaign gate.
