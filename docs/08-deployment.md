# 08 — Deployment (MongoDB Atlas + Render + Vercel)

> **Status:** v1.0 (T29). Everything is done in the providers' websites. No CLI is needed. All three services have free tiers that are enough for a demo.

| Part | Host | Why |
|---|---|---|
| Database | **MongoDB Atlas** (M0 free cluster) | Already the target database (CLAUDE.md). Replica set, so the partial unique index and concurrency tests hold. |
| API (`backend/`) | **Render** (Web Service) | Runs a long-lived Node process. The in-memory rate limiter needs one (security design §5). |
| Web app (`frontend/`) | **Vercel** | First-party Next.js hosting. |

Work through the steps in order: the API needs the database, and the web app needs the API's URL at build time. Replace `<…>` placeholders with your own values, and keep a note of each value as you go.

## 1. Push the code to GitHub

Render and Vercel deploy from a Git repository. Push this repository to GitHub (a private repository is fine). Both services ask for access to it when you connect it.

## 2. MongoDB Atlas

1. Sign in at **https://cloud.mongodb.com** → **Create** a cluster → choose **M0 (Free)**, any region close to your Render region → **Create Deployment**.
2. In the dialog that follows, **create a database user**: choose a username and click **Autogenerate Secure Password**. Copy the password now.
3. Left menu **Security → Network Access → Add IP Address → Allow Access from Anywhere** (`0.0.0.0/0`) → **Confirm**.
   Render's free tier has no fixed outgoing IP addresses, so the IP list can't be narrowed. Access is still protected by the database user's password and TLS. Keep the password strong.
4. Left menu **Database → Clusters → Connect → Drivers**. Copy the connection string. It looks like
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority&appName=…`
5. Edit it in a text editor:
   - put your password in place of `<password>`. If it contains characters such as `@ : / ? # %`, URL-encode them (for example `@` → `%40`);
   - add the database name **`lesstaxi`** after `.mongodb.net/`, so it reads `….mongodb.net/lesstaxi?retryWrites=…`.

   This is your **`MONGODB_URI`**. It is a secret. Only paste it into Render.

You don't create collections or indexes by hand. The API builds every index at startup and refuses to start if it can't.

## 3. API on Render

1. Sign in at **https://dashboard.render.com** → **New → Web Service** → connect GitHub and pick this repository.
2. Fill in the form:

   | Field | Value |
   |---|---|
   | Name | e.g. `lesstaxi-api` (this becomes `https://lesstaxi-api.onrender.com`, or a name with a suffix if it's taken) |
   | Language | Node |
   | Branch | `main` |
   | Root Directory | *(leave empty: the repo root, because it is an npm workspace)* |
   | Build Command | `npm ci --include=dev && npm run build -w backend` |
   | Start Command | **first deploy only:** `npm run seed:admin -w backend && npm run start -w backend` (see step 5) |
   | Instance Type | Free |

   `--include=dev` is needed because `NODE_ENV=production` would otherwise skip the TypeScript compiler, and the seed script runs through `tsx`.

3. **Environment Variables** (same form, or later under **Environment**). Add each one:

   | Key | Value |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | the string from step 2.5 |
   | `JWT_SECRET` | click **Generate** (Render creates a long random value) |
   | `CORS_ORIGIN` | `https://<your-vercel-project>.vercel.app`. You choose the Vercel project name in step 4; if Vercel gives you a different URL, come back and fix this value. No trailing slash. |
   | `TRUST_PROXY` | `1` (Render runs one proxy in front of the service; without this every visitor looks like the same IP to the login rate limiter) |
   | `APP_TIMEZONE` | `Asia/Kolkata` (or your company's IANA timezone) |
   | `BCRYPT_COST` | `12` |
   | `SEED_ADMIN_EMAIL` | the first admin's email |
   | `SEED_ADMIN_PASSWORD` | a strong temporary password (8–72 characters, at least one letter and one digit) |
   | `SEED_ADMIN_CODE` | e.g. `LT-0001` |
   | `SEED_ADMIN_NAME` | e.g. `System Administrator` |

   `PORT` is set by Render itself. Don't add it.

4. Open **Advanced** → set **Health Check Path** to `/api/v1/health` → **Deploy Web Service**.
5. Watch the **Logs** tab. A good first deploy shows `Admin created: …` from the seed script, then `db.indexes_ready` and `server.started`. The seed script is idempotent: on later restarts it prints *"An active admin already exists. Nothing was changed."*
6. Check the API: open `https://<your-render-service>.onrender.com/api/v1/health` in the browser. You should see `{"data":{"status":"ok","db":"up",…}}`.

If the deploy fails, the log says why. *Invalid environment configuration* lists each bad variable, and *Server selection timed out* means the Atlas network access or `MONGODB_URI` is wrong (README → Troubleshooting).

## 4. Web app on Vercel

1. Sign in at **https://vercel.com** → **Add New… → Project** → import this repository.
2. Configure the project:

   | Field | Value |
   |---|---|
   | Project Name | e.g. `lesstaxi-hr` (gives `https://lesstaxi-hr.vercel.app`, the value `CORS_ORIGIN` must match) |
   | Framework Preset | Next.js (detected) |
   | Root Directory | **`frontend`** (click **Edit** and select it) |
   | Build / Output / Install commands | leave the defaults. Vercel detects the npm workspace and installs from the repo root. |

3. **Environment Variables:**

   | Key | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://<your-render-service>.onrender.com/api/v1` |
   | `NEXT_PUBLIC_APP_TIMEZONE` | the same value as the API's `APP_TIMEZONE` |

   Both are built into the page bundle (and `NEXT_PUBLIC_API_URL` into the Content-Security-Policy), so **changing them later needs a redeploy** (**Deployments → ⋯ → Redeploy**). Never put secrets in `NEXT_PUBLIC_*` variables.

4. **Deploy.** When it finishes, note the production URL shown on the project page (**Domains**).
5. If that URL isn't exactly what you put in `CORS_ORIGIN`, go to Render → your service → **Environment**, correct `CORS_ORIGIN`, and **Save Changes** (Render redeploys by itself).

## 5. First sign-in and clean-up

1. Open the Vercel URL and sign in with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
2. Change the password right away with **Change password** at the bottom of the sidebar (on phones, in the ☰ menu).
3. In Render → your service:
   - **Settings → Start Command** → change it to `npm run start -w backend` → **Save Changes**;
   - **Environment** → delete `SEED_ADMIN_PASSWORD` (and the other `SEED_ADMIN_*` keys) → **Save Changes**.

   The order matters. While the start command still runs the seed script, removing the variables would make the script fail and stop the service from starting.

4. Create employees from **Employees → New employee**.

The demo data script (`seed:demo`, T27) refuses to run with `NODE_ENV=production` on purpose, so the live database only ever holds real accounts.

## 6. Verify the deployment

Use the manual E2E checklist in [06-testing-strategy.md §8](06-testing-strategy.md) against the live URL, plus:

- [ ] `…/api/v1/health` returns `"db":"up"`.
- [ ] The browser's devtools **Network** tab shows API calls going to the `onrender.com` URL over HTTPS, with no CORS errors in the console.
- [ ] Five wrong passwords for one email return *"Too many attempts…"*, and a different email can still sign in. This shows `TRUST_PROXY` is right. With it missing, everyone shares one limit.
- [ ] The response headers of the web page include `Content-Security-Policy` with the `onrender.com` origin in `connect-src`.

## 7. Known constraints of this setup

- **Cold starts.** Render's free instances sleep after about 15 minutes without traffic. The first request afterwards can take up to a minute, and the web app may show *"Cannot reach the server"* until the API is awake. Open the health URL first before a demo, or use a paid instance.
- **Preview deployments.** Vercel preview URLs (`…-git-branch-….vercel.app`) are not in `CORS_ORIGIN`, so they can't call the API. Add an origin to the comma-separated list if you need one.
- **Rate-limit counters are in memory.** They reset whenever Render restarts or redeploys the service, and the service must stay at one instance (security design §5).
- **Sign-in stays a bearer token.** The web app (`vercel.app`) and the API (`onrender.com`) are different sites, so cookie-based auth would need `SameSite=None` and CSRF protection. See the ADR-004 amendment.
- **Custom domains** (optional): if you serve both apps under one domain (e.g. `app.example.com` and `api.example.com`), update `CORS_ORIGIN` and `NEXT_PUBLIC_API_URL`, then redeploy the web app.

## 8. Updating the app

Push to `main`. Both Render and Vercel redeploy automatically. The API builds any missing indexes at startup, and it never drops an index.
