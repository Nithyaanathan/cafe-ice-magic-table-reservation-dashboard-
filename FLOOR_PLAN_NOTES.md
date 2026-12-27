# Café Ice Magic — Option 02: Interactive Floor Plan
This release implements the chosen Option 02 concept as a separate version, based on the previous fully functional Vercel upgrade. The desktop floor uses a dynamic, schematic seating map, not a picture of the actual café. The real table count, labels and capacities come from the configured database. No actual floor geometry was supplied. Staff can use all existing dashboard sections.
 
## Main changes
- Actual interactive tables: visual chairs, numbered/labelled tables, status badges, filter by availability and tap to open a table-specific detail sheet with relevant actions.
- Seat a walk-in, reserve a selected table, seat a reserved guest, finish an occupied table or edit settings using existing confirmation logic.
- Desktop service workspace with floor plan, upcoming-reservation timeline and quick actions.
- Mobile service workspace with touch-friendly two-column seating tiles, horizontal section navigation and stacked timeline/quick-action panels. An especially narrow phone uses one table per row.
- Brand-inspired dark espresso navigation, cream surfaces, cherry-red primary actions and gold detail. Status is always shown with text as well as colour. Fast feedback animations respect reduced-motion preferences.
- Unchanged database, authentication, booking rules, Sarvam endpoints, package dependencies and Vercel configuration. No account, paid service, database migration or deployment was changed.
 
## Run
Extract to a separate folder on Windows. Inside the extracted folder, run `npm.cmd start` then open http://localhost:3000. In local demo mode the records are fictional. Do not expose demo mode online. In production, keep your existing environment variables and database, and follow DEPLOY_VERCEL.md.
 
## Verification
All 18 automated tests pass: 13 previous integration tests and five new rendering/action tests. JavaScript syntax, HTML structure and source-file preservation were checked. The full Chromium visual/browser test is not verified because the local browser executable is missing and the installer could not download it. Check the actual layout in PC Chrome and mobile device emulation (or your phone) before pushing to your production repository.
 
The Sarvam integration is documented in docs/SARVAM_SETUP.md. It requires an authorized agent workspace, the live secure API URL and server-side tool key. The actual live connection, phone calls and database persistence between devices must be tested after deployment. A third-party automation subscription is not required if the built-in live API tool is available. Do not expose keys in chat, source code, logs, or public GitHub.

## Sarvam compatibility hotfix
The live Sarvam draft successfully read availability, but its Create Booking test supplied the confirmation as a string. This version normalizes exact lowercase "true" and "false" only on the authenticated Sarvam tool route for the confirmed, contact_consent and flexible flags. Domain validation remains strict: false, omitted, and other strings or values do not authorize a reservation. Staff routes remain unchanged. Added a regression test for string inputs, denied values, idempotent retry, and cancellation; all 19 automated tests passed.
To update an already extracted Option 02 copy, replace server.mjs with this version. Push the corrected source to the existing repo, then wait for the production Vercel deployment to say Ready. Reuse the same URL and existing SARVAM_TOOL_KEY in Sarvam; no new key or database change is needed. Retest the sample booking, confirm exactly one booking ID, then cancel the test.
