# Free-tier development deployment

This is a low-cost development/demo topology, not a production reliability or
availability guarantee:

| Component | Provider | Notes |
| --- | --- | --- |
| React/Vite frontend | Vercel Hobby | Static build; `vercel.json` supplies SPA routing. |
| NestJS API | Render Free Web Service | Sleeps when idle; first request may be slow. |
| PostgreSQL | Supabase Free | Use the pooled URL for runtime and direct URL for Prisma migrations. |
| Redis | Upstash Free | Set `REDIS_URL` to the TLS `rediss://` connection string. |
| Images | Supabase Storage | Signed uploads to the public `lastbite-media` bucket; the server key stays backend-only. |

No provider resources or credentials are provisioned by this repository.

## 1. Supabase PostgreSQL

Create a Supabase project and apply the schema from the backend using its
connection details. For Prisma, use the Supabase transaction-pooler URL (port
6543) as `DATABASE_URL`, including `pgbouncer=true&sslmode=require`. Use the
direct database connection as `DIRECT_URL` for migrations when the deployment
supports IPv6 (or the project's IPv4 add-on). For IPv4-only deployments, use the
Supabase session-mode pooler URL (port 5432) for `DIRECT_URL`. Copy both
connection strings from the Supabase dashboard; do not construct their hosts or
usernames manually. Encode reserved characters in credentials as URL-encoded
values. Do not use a local PostgreSQL URL in Render.

From `backend/`, after setting `DATABASE_URL` and `DIRECT_URL` in a local
ignored `.env` or the deployment environment:

```powershell
corepack pnpm exec prisma generate
corepack pnpm exec prisma migrate deploy
```

`migrate deploy` applies checked-in migrations without creating or resetting
production data. Run it as a reviewed release step after provisioning the
database, not as part of the Vercel frontend build or automatically at API
startup. The checked-in migrations are
`backend/prisma/migrations/20261130120000_init`,
`backend/prisma/migrations/20261201200000_assistant`, and
`backend/prisma/migrations/20261202120000_profile_image_storage_keys`. `DIRECT_URL` is the Prisma
migration connection; Prisma Client runtime queries use `DATABASE_URL`.

The free Supabase plan may pause inactive projects and has limited database
storage/backups. A paused or exhausted project will fail `/ready` and
authentication until restored.

## 2. Upstash Redis

Create a Redis database and set `REDIS_URL` to its `rediss://` URI (including
the `default` username and URL-encoded password). IORedis and BullMQ use TLS
when the scheme is `rediss`; no Upstash REST token is needed. The app uses
Redis for reservation locks and BullMQ state. Test the selected Upstash plan
against the BullMQ commands/connection counts used by this app before relying
on the persistent worker.

## 3. Supabase Storage

Use the Supabase project matching `DATABASE_URL` and `DIRECT_URL`. Create or
verify the `lastbite-media` bucket and configure it as public for listing,
shop, and profile images. Restrict it to `image/jpeg`, `image/png`, `image/webp`,
and `image/avif`, with a 5 MB maximum upload size. Public buckets allow anyone
with an image URL to read its objects; do not store private documents in this
bucket.

Set these backend-only values in the Render dashboard and local
`backend/.env`:

```text
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=<server-only Supabase secret>
SUPABASE_STORAGE_BUCKET=lastbite-media
STORAGE_PUBLIC_URL=https://<project-ref>.supabase.co/storage/v1/object/public/lastbite-media
MAX_UPLOAD_BYTES=5242880
```

`SUPABASE_SERVICE_ROLE_KEY` is accepted as a legacy alias for
`SUPABASE_SECRET_KEY`. The backend issues signed upload URLs and checks uploaded
object metadata and owner paths. Never expose either server key through a
`VITE_*` variable.

## 4. Render backend

Create a Render Blueprint from the repository root using `render.yaml`, or
create a Node web service manually with:

- Root directory: `backend`
- Build command: `pnpm install --frozen-lockfile && pnpm exec prisma generate && pnpm run build`
- Start command: `pnpm run start:prod`
- Health check: `/health`
- Node.js: 22 (also specified by `backend/package.json`)
- Free plan for demonstration only

Set the required variables from `backend/.env.example` in the Render dashboard.
At minimum: `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COLLECTION_CODE_KEY`,
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`,
`STORAGE_PUBLIC_URL`, `CORS_ORIGIN`, and `FRONTEND_URL`.
Use separate Supabase databases, Storage buckets/keys, Redis credentials, and
secrets for preview/staging and production. Keep `SEED_DEMO_DATA=false`.

Render supplies `PORT`; the server binds to `0.0.0.0`. `/health` is liveness;
`/ready` checks PostgreSQL, Redis, and Supabase Storage. The API logs structured request
metadata and startup failures, and closes Prisma, Redis, storage and worker
connections on shutdown.

## 5. Render Free background jobs

The normal BullMQ worker is enabled by default for local development and
always-on deployments. Render Free may sleep and cannot reliably run periodic
workers, so the Blueprint sets `RUN_BACKGROUND_WORKER=false`. In this mode the
API does not start BullMQ repeat workers. It exposes
`POST /api/v1/internal/jobs/run`, which requires
`Authorization: Bearer <JOBS_CRON_SECRET>`. Generate a random secret of at
least 32 characters and configure it in Render and in an external scheduler's
secret-header setting; never put it in a query string or a public source file.

Configure an external scheduler (for example, a free cron service) to call the
endpoint every few minutes over HTTPS. Concurrent invocations are protected by
a Redis lock. Reservation expiry uses row locks/transactions, listing expiry
uses conditional updates, and reminder inserts have unique idempotency keys.
The fallback runs only reservation expiry, listing expiry, and pickup reminders.
Unused-image cleanup remains a persistent-worker task and is not reliable with
this free-only fallback. Failed scheduler calls must be alerted/retried.

Free Render services sleep after inactivity, so scheduled requests and user
requests can encounter cold-start delays. A cron service does not make the
Render instance continuously available. Upgrade to an always-on API and worker
if timely reservation expiry, reminders, or image cleanup are important.

## 6. Vercel frontend

Import the repository into Vercel with the repository root as the project root.
`vercel.json` configures Vite, `pnpm install --frozen-lockfile`, `pnpm build`,
`dist`, and the SPA fallback. The `VITE_API_BASE_URL` value is the Render
service origin (no path suffix); the client appends `/api/v1`:

```text
VITE_API_BASE_URL=https://your-render-backend-url.onrender.com
```

Set this independently in Vercel Preview and Production. Do not set private
database, Redis, JWT, Supabase secret, email, or AI credentials as `VITE_*` variables. If
using Google Identity Services, `VITE_GOOGLE_CLIENT_ID` is a public client ID,
not a client secret.

The API uses credentialed CORS and an HttpOnly, Secure, SameSite=None refresh
cookie for direct Vercel-to-Render cross-site requests; access tokens remain in
memory. Some browsers/privacy settings block third-party cookies between
`*.vercel.app` and `*.onrender.com`. For reliable refresh persistence, use
custom Vercel and Render domains under the same registrable domain (for example
`app.example.com` and `api.example.com`) and set cookie/CORS origins
accordingly. Configure `CORS_ORIGIN` as an exact comma-separated list of HTTPS
origins and ensure `FRONTEND_URL` is one of them. Do not use `*`.

Use a stable custom Preview domain if Preview auth needs persistent refresh
cookies. Random Vercel Preview hostnames cannot be preconfigured as a safe
unbounded CORS allowlist.

## 7. AI assistant (optional)

The assistant uses Cloudflare Workers AI through its OpenAI-compatible Chat
Completions API with `@cf/zai-org/glm-4.7-flash`. Keep the account on
Cloudflare's Free plan; do not enable paid billing or choose a paid model.
Free-plan quotas and capacity can limit availability. These errors return a
temporary-unavailable response, and requests are not automatically retried.
The adapter is backend-only and selected behind the `AiProvider` interface.

Set these in the Render backend environment, separately for Preview/Staging
and Production, never in Vercel:

- `AI_PROVIDER=cloudflare`
- `AI_MODEL=@cf/zai-org/glm-4.7-flash`
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
- `CLOUDFLARE_API_TOKEN`: server-only token; keep it private and do not commit
  or log it.
- `AI_MAX_TOKENS=512`
- `AI_MAX_REQUESTS_PER_USER=20` (requests per minute; Redis enforces this
  authenticated-user limit).

Add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the Render dashboard:
open the `lastbite-api` service, select **Environment**, then add each variable.
Keep the token only in Render's backend environment and do not enter it in
Vercel or a `VITE_*` variable.

Apply the assistant tables before deploying the endpoint:
`corepack pnpm exec prisma generate` and `corepack pnpm exec prisma migrate deploy` from `backend/`.
Messages and limited live tool results are sent to Cloudflare; tell users not
to provide credentials, payment data, or sensitive personal information.
Conversation history is retained in the app database until the user deletes
it. Authenticated response metadata records provider token counts without
storing provider secrets or prompt logs. Provider requests have a 25-second
timeout and no automatic retries. The request limiter uses Redis (20 per minute
by default, adjustable to at most 100); keep the output-token cap modest.

The current integration supports public listing search, curated product help,
owner-scoped shopper reservations and impact, confirmed reservation
creation/cancellation, shop-owned listing/reservation reads, confirmed shop
listing draft/status changes, and confirmed reservation issue reports. It does
**not** stream responses, create support tickets, provide human-agent handoff,
implement admin/support-agent tools, or expose favorite, profile, and
collection actions through chat. The assistant is unavailable until Cloudflare
account credentials are configured; missing values return a clear configuration
error rather than a mock answer.

## Environment checklist

### Vercel Preview and Production (public)

- `VITE_API_BASE_URL`: the matching Render service origin for that environment.
- Optional `VITE_GOOGLE_CLIENT_ID`: public OAuth client ID only; Google exchange
  is currently a backend placeholder.
- Do not set `CLOUDFLARE_API_TOKEN` or other private AI credentials in Vercel.

### Render Preview/Staging and Production (private unless noted)

- `NODE_ENV=production`
- `DATABASE_URL`: Supabase transaction pooler URL with SSL and `pgbouncer=true`.
- `DIRECT_URL`: Supabase direct or session-mode pooler URL with SSL for migrations.
- `REDIS_URL`: Upstash `rediss://` URL.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COLLECTION_CODE_KEY`: distinct
  random secrets, at least 32 characters.
- `CORS_ORIGIN`: exact HTTPS frontend origins, comma-separated.
- `FRONTEND_URL`: the primary exact frontend origin, included in `CORS_ORIGIN`.
- `COOKIE_SAME_SITE=none` for Vercel/Render cross-site cookies.
- `RUN_BACKGROUND_WORKER=false` on Render Free.
- `JOBS_CRON_SECRET`: random secret, at least 32 characters, when the worker is
  disabled.
- `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`,
  `STORAGE_PUBLIC_URL`, `MAX_UPLOAD_BYTES`.
- Optional operational values: `ACCESS_TOKEN_SECONDS`, `REFRESH_TOKEN_DAYS`,
  `PASSWORD_RESET_MINUTES`, `MAX_UPLOAD_BYTES`, `IMPACT_CO2E_KG_PER_KG`,
  `RESERVATION_HOLD_MINUTES`.
- Assistant values: `AI_PROVIDER=cloudflare`,
  `AI_MODEL=@cf/zai-org/glm-4.7-flash`, `CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_API_TOKEN`, `AI_MAX_TOKENS`, `AI_MAX_REQUESTS_PER_USER`.

For local development, copy `backend/.env.example` to ignored `backend/.env`
and supply valid Supabase and Upstash credentials. Never commit actual `.env`
files.

## Verification and release

After each provider is provisioned:

1. Apply `corepack pnpm exec prisma migrate deploy` from `backend/` against the staging
   `DIRECT_URL`.
2. Deploy Render and confirm `/health` and `/ready`.
3. Configure exact `CORS_ORIGIN`/`FRONTEND_URL`; check a browser preflight and
   credentialed auth request.
4. Deploy Vercel with the matching `VITE_API_BASE_URL`.
5. Test shopper/shop registration, login, refresh, logout, duplicate/invalid
   credentials, role-protected routes, listings, favorites, reservation
   lifecycle, shop orders/collection, impact, Supabase Storage upload/read, and a
   page refresh before using demo accounts.
6. Confirm the scheduled endpoint rejects missing/wrong secrets and that the
   scheduler can invoke it and retry errors.

Rollback the Render service to its prior deploy and Vercel to its prior
deployment. Do not reverse database migrations automatically; use a reviewed
forward-compatible fix.

## Features not present or live-verified

The assistant backend and chat interface are implemented, but no Cloudflare
credentials or provider call have been live-verified. Shop and profile image upload routes are
implemented, but application-level authenticated uploads require a successful
database connection and have not been verified by this guide. There is still
no support-ticket API, customer-support email delivery, or functional Google
token exchange. Password reset email delivery is also not wired to a provider.
The API has a basic reservation issue-report route, and the frontend has a
customer-care phone link; neither is a ticketing or human-handoff service.
Service credentials and connectivity must be validated independently in each
environment. Do not treat this configuration as a verified deployment or
production-ready service.
