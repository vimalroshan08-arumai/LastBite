# Operations and release checklist

## Local troubleshooting

- `docker compose ps`: confirm the API and web containers are healthy.
- `http://localhost:3000/health`: confirms the API process is responding.
- `http://localhost:3000/ready`: confirms database, queue, and media dependencies.
- A failing `/ready` response includes a sanitized `objectStorageError` code; storage logs never include credentials.
- API logs include a request ID, method, path, status, and duration. Use the `X-Request-Id` response header when reporting an error.
- If Prisma reports a schema mismatch, apply the checked-in migrations; do not use `prisma db push` against shared or production databases.
- Compose uses the services in `backend/.env`; it does not provision local databases or seed demo records.

## Before production

- Use separate environments and managed Supabase PostgreSQL/Storage, Upstash Redis, and container registry.
- Configure unique 32+ character `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COLLECTION_CODE_KEY` in a secret manager. Keep JWT secrets different. Keep `SUPABASE_SECRET_KEY` backend-only.
- Set `NODE_ENV=production`, `FRONTEND_URL` to the canonical frontend HTTPS origin, and `CORS_ORIGIN` to the exact trusted HTTPS origins including `FRONTEND_URL`. Set `STORAGE_PUBLIC_URL` to the public URL for the configured Supabase bucket.
- Use TLS for the ALB and database/Redis connections where supported; keep Postgres, Redis, and tasks in private subnets.
- Set up a real email provider for password reset and email verification, Google OAuth token verification if enabled, notification delivery, and a staffed shop-verification workflow.
- Review privacy notice, terms, food handling/collection policies, retention, support contact, and incident ownership with the appropriate stakeholders.
- Choose and review impact factors; present them as estimates and retain the factor with each recorded result.
- Run the CI workflow, inspect dependency advisories, deploy migrations as a controlled release step, and verify `/ready` after rollout.
- This repository does not auto-deploy to AWS; configure an approved release pipeline and least-privilege GitHub OIDC role in the target account.

## Shop verification and first admin

The admin dashboard is at `/admin`. Admin accounts are not available through
public registration. Admin routes require a valid access JWT and the matching
`ADMIN` role read from the database; the frontend route is only a usability
guard, not the security boundary. Approve and reject decisions are audited,
and only pending shops can be decided. Rejection reasons are visible to the
shop owner. Only verified shops can publish, and shoppers only receive active,
unexpired listings with remaining stock.

The admin overview aggregates the existing users, shops, listings,
reservations, favorites, impact records, and audit logs; it adds no analytics
table or migration. The date range is inclusive UTC dates. Reservation counts
are attributed to their lifecycle timestamps, and estimated order value sums
completed reservation totals for pickups in range—cash is collected at pickup,
not through LastBite. Food rescue and CO₂e are the existing stored estimates.
The current schema does not retain listing views, failed reservation attempts,
favorite removals, or every listing status transition. These are shown as
untracked/not historically available, not as zero.

For a local development admin, set `NODE_ENV=development`,
`SEED_DEMO_DATA=true`, and `SEED_ADMIN=true` in the ignored
`backend/.env`; provide `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at
least 16 characters using a local secret manager or password manager. Never
commit these values. Then run from `backend`:

```powershell
pnpm exec prisma migrate dev --name add-shop-rejection-reason
pnpm exec prisma generate
pnpm prisma:seed
```

The seed refuses `NODE_ENV=production`, requires explicit demo/admin seed
flags, creates a new admin only when the email is unused, and never resets an
existing password or promotes a non-admin account. Its sample verified shop is
for local demo data only; production registrations remain pending.

For production, provision the first admin through a reviewed, access-controlled
database operation on an already authenticated, operator-approved shopper
account. In a controlled SQL session, update only that exact active, non-deleted
account (substitute the approved email using a bound parameter):

```sql
BEGIN;
UPDATE "User"
SET "role" = 'ADMIN', "updatedAt" = NOW()
WHERE lower("email") = lower('<approved-admin-email>')
  AND "role" = 'SHOPPER'
  AND "status" = 'ACTIVE'
  AND "deletedAt" IS NULL
RETURNING "id", "email", "role";
```

Commit only if exactly one expected account is returned; otherwise roll back
and investigate. This retains the account's existing password hash and creates
no administrator password in SQL. Do not place passwords, password hashes,
JWTs, or database secrets in application source, frontend variables, or shell
history. Keep database access limited to release/security operators and retain
the change record.
Apply the additive migration during the production release with:

```powershell
pnpm exec prisma migrate deploy
pnpm exec prisma generate
```

Never use `prisma migrate reset` on production or shared data. After provisioning,
sign in at `/sign-in?role=admin`, open `/admin`, review each pending shop's
details, and approve or reject with a clear reason. Do not bulk-approve shops
or change listing statuses to make them public.

### Production admin-verification release checklist

- Confirm the production Supabase project/ref and that the migration URL points to
  that project before running any migration command.
- Run `pnpm exec prisma migrate status` against the production environment and
  verify whether `20261205130000_shop_rejection_reason` is pending.
- Do not run `prisma migrate reset`. After release approval, apply pending changes
  with `pnpm exec prisma migrate deploy`, then run `pnpm exec prisma generate`.
- Provision the first admin through the controlled SQL promotion above; do not
  add public admin registration or put administrator credentials in source.
- Confirm Render has the private backend values listed below, including distinct
  production database, Redis, JWT, collection-code, and Supabase credentials.
- Confirm Vercel `VITE_API_BASE_URL` points to the production Render API origin;
  it is public configuration and must not contain secrets.
- Confirm Render `FRONTEND_URL` is the canonical HTTPS frontend origin and is
  included exactly in HTTPS `CORS_ORIGIN`; do not use wildcard origins.
- After rollout, verify `/health` and `/ready`, then complete an admin login and
  one controlled shop approval/rejection smoke test.

## Vercel frontend and backend environments

The Vite frontend can be deployed from the repository root to Vercel; `vercel.json`
sets the Vite preset, Node 22, build/install commands, static output, and SPA
fallback for client-side routes. Configure `VITE_API_BASE_URL` separately in
Vercel Preview and Production to the Render service origin; the client appends
`/api/v1`. It is public frontend configuration, not a secret. Do not put database,
Redis, JWT, or storage credentials in Vercel frontend variables or any `VITE_*`
variable. Local development leaves it unset and Vite proxies `/api` to port 3000.

The NestJS backend is not suitable for ordinary Vercel Functions: `JobsService`
starts a persistent BullMQ worker and schedules repeat jobs during application
startup, and the API also maintains Redis and PostgreSQL connections. Run the
backend and worker on a persistent container service, with Supabase PostgreSQL,
Supabase Storage, and Upstash Redis. Apply Prisma migrations as a controlled
release step, not during the frontend build.

For browser refresh-token cookies, use HTTPS frontend and API hostnames under the
same registrable domain (for example `app.example.com` and `api.example.com`).
Set backend `CORS_ORIGIN` to the exact frontend origin(s), comma-separated, with
no wildcard. Give Preview a stable same-site custom domain and add that exact
origin to its backend environment; ephemeral `*.vercel.app` origins will not
share a site with a separately hosted API. Use distinct database URLs, Redis,
JWT secrets, storage buckets/credentials, and API URLs for Preview and
Production.

Required private backend variables are `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COLLECTION_CODE_KEY`,
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`, and
`STORAGE_PUBLIC_URL`. `SUPABASE_SERVICE_ROLE_KEY` remains a supported legacy
alias. `FRONTEND_URL` must be an HTTPS origin included in `CORS_ORIGIN`, which
must list only the exact deployed frontend origins. See
`backend/.env.example` for the complete local runtime options. `DIRECT_URL` is
the Prisma migration connection, while the runtime uses `DATABASE_URL`.

No Vercel project, API service, hosted database, Redis, bucket, domain, or
production credentials are provisioned by this repository. A successful Vercel
frontend build alone does not verify backend readiness or authentication.
For the Vercel Hobby + Render Free + Supabase + Upstash demonstration
topology, see [the free-tier deployment guide](./free-tier-deployment.md).

## Database backup and restore

For production PostgreSQL, enable automated backups and point-in-time recovery with a documented retention window. Encrypt snapshots and restrict restore permissions. Record backup age and latest successful restore test.

Suggested recovery drill:

1. Select an isolated restore target; never overwrite production during a drill.
2. Restore the latest snapshot/PITR timestamp and apply migrations only if needed for the chosen app version.
3. Start the API against the restored instance with test credentials, then check `/ready`, login, listing read, and a reservation workflow using test records.
4. Record duration, data-loss window, errors, and corrective actions; delete the isolated test environment only after retaining the drill evidence.

Media objects require bucket versioning or an equivalent recovery policy. Redis/BullMQ is operational state, not the source of truth; after Redis loss, restart workers and inspect database-backed reservation expiries and pending notifications.

## Rollback

- Roll back the application image to the previous immutable version when a release causes errors.
- Prefer additive, backward-compatible migrations. Do not automatically reverse destructive schema changes; use an explicit forward fix or a separately reviewed restoration plan.
- Pause workers if they are repeatedly failing or mutating incorrect records. Reservations and collected inventory are persisted in PostgreSQL; investigate before replaying or clearing queues.
- Confirm `/ready`, authentication, public search, shop listing access, reservation/cancel/collect, and logs after rollback.

## Incident response

1. Assign an incident lead; capture start time, affected environment, deployment/image version, and request IDs.
2. If account/session compromise is suspected, disable affected accounts, rotate JWT/reset secrets, revoke refresh tokens, and preserve relevant audit logs.
3. If reservation or inventory integrity is affected, pause the impacted write path and reconcile listing reserved quantity, reservation status, and pickup-slot counters from PostgreSQL.
4. If media credentials or public access are exposed, revoke credentials, review bucket policy/access logs, and rotate the task role or keys.
5. Communicate user impact through the approved support channel. Do not include passwords, tokens, collection codes, or personal data in incident tickets.
6. Document root cause, scope, recovery, and follow-up controls.

## Cost controls

The AWS reference is a starter, not a quote. NAT gateways, ALB, RDS, ElastiCache, CloudWatch retention, data transfer, and CloudFront can incur recurring charges even at low traffic. Set AWS Budgets/alerts before provisioning. Use short-lived dev environments and delete only confirmed disposable resources.
