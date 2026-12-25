# Verification
Run `npm test` with Node 22.13+.

Covered by automated HTTP integration tests with a real SQLite test database:
- Demo initialisation and authentication
- Time-window and party-size availability
- Explicit confirmation and duplicate request prevention
- Parallel booking conflict handling
- Booking change/cancellation
- Staff walk-in and seat release
- Editable menu, order prices calculated by server, order status
- Production-mode staff login and separation of staff/tool authorization
- Invalid dates and times
- Atomic bulk setup and updates
- Authenticated staff availability preview
- Waitlist consent, table release alerts and confirmed conversion
- Actual HTML/JavaScript HTTP entry point

Optional browser smoke test:
```powershell
npm install --no-save playwright
npx playwright install chromium
node tests/ui-smoke.cjs
```
If using an installed Chromium binary instead, set CHROMIUM_PATH to its executable. The test creates a temporary local database, opens the staff dashboard using a headless browser, creates and cancels a fictional reservation, adds a menu item and order, then checks the mobile viewport. It writes screenshots outside the project folder. Browser execution was blocked on the build computer by a missing Chromium binary; the cloud browser couldn't reach the local test server. The test is supplied for rerunning in a suitable environment.

Local API checks do not prove live Sarvam calls, live Supabase persistence or production reliability. Run the Sarvam checklist and verify the database connection and UI before granting real customer access.
