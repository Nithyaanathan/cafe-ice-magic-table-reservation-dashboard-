## Table Management update

Open **Table Management** in the sidebar (also available under Outlet setup). Add actual table labels and capacities, or bulk import. Production starts without sample tables. Use Edit to disable a table safely; existing active reservations must be resolved first. No database migration or new environment variables are required.

# Café Ice Magic — outlet operations dashboard
**UPORA | Single-outlet MVP | Local demo + Sarvam API-ready backend | v0.2**

A separate project based on the workflow of Brew Café. No changes were made to the existing GitHub repository. This project is not yet deployed to the real outlet, and Sarvam has not been connected.

## Vercel deployment

Follow [DEPLOY_VERCEL.md](DEPLOY_VERCEL.md) for Vercel, PostgreSQL and environment variable setup. The Vercel API requires a database and staff credentials.

## 1. Run the local demo on Windows

Install Node.js 22.13 or newer (Node 24 LTS recommended). Extract the ZIP, open PowerShell inside the `cafe-ice-magic` folder, and run:

```powershell
npm.cmd start
```

Open **http://localhost:3000** in Chrome or Edge. Keep PowerShell open. The local demo uses built-in SQLite and has no third-party runtime dependency. It creates `data/cafe.sqlite` automatically. The sample tables and menu are fictional, not Cafe Ice Magic's actual data.

For a different port:

```powershell
$env:PORT = "3001"
npm.cmd start
```

**Do not expose demo mode to the internet.** Its staff UI intentionally skips login to simplify local testing. The demo tool key is only for local testing.

## 2. How the staff actually use it

First day only:
1. Open **Outlet setup** and set the actual outlet name, opening/closing hours and standard seating duration.
2. Enter every table label and seating capacity. Use the new **Bulk import** option to paste table rows from a spreadsheet (one row: label, capacity). If replacing demo data, use a fresh production database instead of the demo database.
3. In **Menu**, add real menu items, categories, prices and descriptions, or bulk-import spreadsheet rows (name, category, price in rupees, optional description). Change item availability whenever needed.

Every day:
- Use **Check availability** to preview actual matching tables for the requested date, time, party size and duration.
- **Sarvam confirmed bookings automatically appear** under Reservations after the API is connected.
- A future reservation reserves that time range; it does not physically occupy the table right now.
- When a walk-in arrives, tap **Walk-in** and record the party, duration and assigned table.
- When a reserved customer arrives, tap **Seat**.
- When a customer leaves, tap **Finish visit**; the table becomes available.
- If a customer stays beyond the planned end time, staff see the table as occupied until they finish the visit. The system conservatively blocks immediate bookings for that table, but staff must manage future bookings and overruns.
- If no table is available and the caller consents to a callback, add them to the **Waitlist**. A matching table becoming available creates an alert in the dashboard. Staff contact the customer and confirm before converting to a reservation; automatic SMS/WhatsApp/calling is not implemented.
- Menu changes affect what the AI can offer. New orders appear in the order queue and staff advance them to preparing, ready, completed or cancelled.

There is no physical sensor or POS connection in this MVP. Staff must update walk-ins, arrival and departure. The software cannot independently know if a physical table is occupied. The live floor is always current; the date picker filters reservations and daily orders. Changes refresh every five seconds.

## 3. Features implemented
- Shared live table status and reservations, with separate reserved/occupied/available counts.
- Staff-facing availability preview (date, time, party size and seating duration).
- Single-outlet bulk setup (maximum 100 records per import), with validation and an all-or-nothing transaction.
- Opt-in waitlist with matching availability alerts and confirmed conversion to a booking.
- Best-fit assignment by seat count and time overlap, including concurrent call protection.
- Staff reservations, walk-ins, seating, cancellation, rescheduling and completion.
- Editable table list, capacity, menu, prices, availability and opening hours.
- Menu lookup and confirmed takeaway orders via Sarvam; staff can add dine-in/takeaway orders.
- Booking references; safe retry IDs to avoid duplicate creations.
- Separate tool authentication and staff password session in production mode.
- Mobile-friendly dashboard.
- Local SQLite demo plus an optional PostgreSQL adapter for Supabase (server-side).

Limits of this first version: one table per reservation; no automatic table combining, POS integration, payment, real telephony, WhatsApp, pickup-time scheduling, or production analytics. Large groups require staff review rather than a false booking. Same-day opening hours only. No real customer data was seeded.

## 4. Deploy the backend and connect Supabase
For real clients, use a persistent Node.js host (HTTPS), with the existing frontend and backend served from the same origin. For Supabase:

1. Create a dedicated Supabase project for this outlet. Do not use any live customer database until authorized.
2. In Supabase's Connect dialog, get the PostgreSQL connection string appropriate for your host (session pooler is often suitable for IPv4). Keep it server-side and use a protected connection.
3. Run `npm install` to install the optional `pg` dependency; do not upload credentials to GitHub.
4. Copy `.env.example` to `.env`. Set `DEMO_MODE=false`, `DATABASE_URL`, strong unique `STAFF_PASSWORD` (12+ chars), `SESSION_SECRET` and `SARVAM_TOOL_KEY` (32+ chars each). Set `HOST=0.0.0.0` only for your secured server behind HTTPS. The server creates tables in a dedicated `cafe_ice_magic` PostgreSQL schema, rather than the public Data API schema.
5. Start the server and open the HTTPS staff dashboard. No sample tables or menu items are seeded in production mode. Set up real tables, menu and hours before connecting Sarvam.
6. Test with fictional customer records and tools, then remove those records/restore a clean database before go-live. Configure backups, access controls, privacy notice and retention policy; use independent secrets and rotate them if shared.
7. Configure live Sarvam tools as documented in [docs/SARVAM_SETUP.md](docs/SARVAM_SETUP.md).

The PostgreSQL adapter is implemented but was not tested against a live Supabase account. No Supabase project, host or Sarvam subscription was purchased or configured. The local backend API tests passed. Eleven HTTP integration tests passed. A headless browser smoke test is included, but could not be executed in the current environment because Chromium was unavailable; run the UI smoke test or manually verify the dashboard in Chrome before rollout. See [docs/TESTING.md](docs/TESTING.md).
