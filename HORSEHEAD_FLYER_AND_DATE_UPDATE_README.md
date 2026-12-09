# Horsehead Christmas campaign — flyer and date refresh

This overlay updates the public campaign to use the organizer's new flyer and the revised schedule shown on it.

## Included changes

- Replaces `public/campaigns/horsehead-2026/flyer.jpg` with the updated flyer artwork.
- Updates the campaign page fallback copy from **December 13 / December 14** to **December 23 / December 24**.
- Adds a Supabase migration that updates the live campaign record:
  - **deadline / closes:** end of day **December 23, 2026** Central Time (`2026-12-24T06:00:00Z`)
  - **drawing date:** **December 24, 2026**
  - **deadline_approved:** `true`

## Apply

1. Extract this overlay into the Find A Place Booking repository.
2. Run the included Supabase migration.
3. Deploy the site.

## Notes

- The hosted Stripe ticket links remain unchanged.
- Normal Find A Place bookings and lodging checkout remain untouched.
- Because the campaign gate uses the database dates, applying the migration is required for the new dates to appear and for ticket sales to close on the new deadline.
