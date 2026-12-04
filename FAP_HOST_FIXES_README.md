# Find A Place — Host signup, sleeping arrangements and video reliability

Direct-replacement overlay for the production repository `Find-a-Place-Booking/Find-A-Place-Booking`. Extract at repository root, review the changed files and push normally. No install script or new package dependency.

## Changes
- Four public legal documents may be framed by the same origin only; the rest of the site continues to deny framing.
- The existing bed quantity component is now available under Location & capacity in the host property editor. The stored detailed configuration loads on edit and saves through the existing authorized listing-save transaction with a unit identity guard and the existing stale-editor revision guard. Legacy listings can retain their total without choosing quantities. The public stay page already renders saved detailed quantities.
- Video validation recognizes generic MIME labels for supported MP4/M4V/WebM file names. Larger supported uploads use resumable 6 MiB chunks, show confirmed progress and retry transient interruptions. Existing private storage, 75 MiB and 60-second restrictions, guest photo fallback and authorization are retained. MOV and HEVC are not transcoded; use H.264 MP4 for broad playback compatibility. The replacement/removal path checks the stored media path to reduce stale-tab conflicts. Ambiguous DB write outcomes retain the uploaded object rather than risk deleting an object referenced by a committed row.

## Database
The additive `host_editor_bed_configuration` migration was applied via Supabase on December 4, 2026. The included idempotent SQL is for repository tracking and other environments. No existing property data was rewritten. Read-only verification confirmed 79 units, 9 detailed configurations, 0 inconsistent totals and an active unit and revision guard. Do not re-run manually on production unless needed to reconcile migration history.

## QA
11 targeted Node tests passed, and the standalone upload helper passed strict TypeScript type checking. All changed TS/TSX files passed transpile syntax checks. SQL function transformation compiled in a rollback test before applying the additive migration, and its presence was verified afterward. The complete repository and its installed dependencies could not be cloned into this environment, so a full Next.js build, logged-in browser flow, real video upload and public playback were not executed. Run `npm run typecheck`, `npm run build`, and `node --test tests/fap-host-media-beds.test.cjs` in the complete repository before deploying.

After deploy, confirm four agreement documents render on a fresh signup page, edit a test listing's bed quantities and reload the editor and public page, upload a supported MP4 larger than 6 MiB on a mobile connection and verify progress/playback/replacement, then verify the original photo fallback. Do not use a live customer's property as a destructive test fixture.
