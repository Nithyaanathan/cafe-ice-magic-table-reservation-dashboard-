# Deploy to Vercel

This project serves the dashboard publicly and protects staff data and actions with a staff login. The API requires PostgreSQL on Vercel. Local demo mode remains available with npm start.

## 1. Prepare PostgreSQL
Create a Supabase project (or another PostgreSQL database). Copy its server-side PostgreSQL connection URI. For Supabase, the session pooler connection is often suitable when direct IPv6 access is unavailable. The database user needs permission to create the cafe_ice_magic schema and its tables. Use the provider's secure connection settings.

## 2. Upload to GitHub
Extract this ZIP. Upload the contents of cafe-ice-magic to the repository root, including hidden files. The root must contain package.json, vercel.json, api/, public/, server.mjs, db.mjs and domain.mjs. If you keep the enclosing folder, set Vercel's Root Directory to cafe-ice-magic instead. Never commit .env, credentials or node_modules.

## 3. Import into Vercel
Import the GitHub repository as a new project. Choose Other for the framework if prompted. Set Node.js to 22.x. Leave Build Command and Output Directory at their defaults. Set the Root Directory as described above.

## 4. Set environment variables
In Project Settings > Environment Variables, add the following for each environment you deploy to.

| Name | Value |
| --- | --- |
| DATABASE_URL | Your PostgreSQL connection URI |
| STAFF_PASSWORD | A unique password with at least 12 characters |
| SESSION_SECRET | A random secret with at least 32 characters |
| SARVAM_TOOL_KEY | A different random secret with at least 32 characters |

Generate each random secret separately in PowerShell with Node installed

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Keep these values private. Do not put them in GitHub or in public frontend code. The Vercel entry point always uses production mode. You do not need HOST, PORT, SQL_PATH or DEMO_MODE for Vercel.

## 5. Deploy and verify
Deploy, or redeploy after changing environment variables. Open the deployment URL and sign in with STAFF_PASSWORD. Check /api/health for an OK response with database PostgreSQL and demo false. Set the outlet hours, tables and menu in the dashboard. Production starts without sample tables or menu items.

If the dashboard shows 503, check Function logs and confirm the variables are present in the deployment environment. If the page shows 404, check the Root Directory and that vercel.json, api/index.mjs and public/index.html were committed. If database initialization fails, check the URI, database permissions and connection settings.

## 6. Connect Sarvam
Follow docs/SARVAM_SETUP.md using your HTTPS deployment domain and SARVAM_TOOL_KEY as the bearer token. Test with fictional data before connecting real calls. Live Sarvam telephony and the database account are not configured by this ZIP.

## Verification
Run npm ci and npm test locally. The automated tests cover the local API and the Vercel adapter using an in-memory SQLite database. A live Vercel deployment and PostgreSQL connection still require verification in your accounts.
