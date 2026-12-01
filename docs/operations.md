# Operations and release checklist

## Local troubleshooting

- `docker compose ps`: confirm PostgreSQL, Redis, MinIO, API, and web are healthy.
- `http://localhost:3000/health`: confirms the API process is responding.
- `http://localhost:3000/ready`: confirms database, queue, and media dependencies.
- API logs include a request ID, method, path, status, and duration. Use the `X-Request-Id` response header when reporting an error.
- If Prisma reports a schema mismatch, apply the checked-in migrations; do not use `prisma db push` against shared or production databases.
- For a broken local demo, preserve data unless it is disposable. `docker compose down --volumes` permanently deletes the local named volumes.

## Before production

- Use separate AWS accounts/environments and managed Postgres, Redis, object storage, and container registry.
- Configure unique 32+ character `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `COLLECTION_CODE_KEY` in Secrets Manager. Keep JWT secrets different. Use an ECS task role for S3 instead of static AWS keys.
- Set `NODE_ENV=production`, `CORS_ORIGIN` to exact trusted HTTPS origins, `STORAGE_PUBLIC_ENDPOINT` to the controlled CDN origin, and `STORAGE_UPLOAD_ENDPOINT` only when browser uploads require a distinct public S3 endpoint.
- Use TLS for the ALB and database/Redis connections where supported; keep Postgres, Redis, and tasks in private subnets.
- Set up a real email provider for password reset and email verification, Google OAuth token verification if enabled, notification delivery, and a staffed shop-verification workflow.
- Review privacy notice, terms, food handling/collection policies, retention, support contact, and incident ownership with the appropriate stakeholders.
- Choose and review impact factors; present them as estimates and retain the factor with each recorded result.
- Run the CI workflow, inspect dependency advisories, deploy migrations as a controlled release step, and verify `/ready` after rollout.
- This repository does not auto-deploy to AWS; configure an approved release pipeline and least-privilege GitHub OIDC role in the target account.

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
backend and worker on a persistent container service (the included AWS ECS
Fargate reference is one option), with PostgreSQL, Redis, and S3-compatible
storage provisioned separately. Apply Prisma migrations as a controlled release
step, not during the frontend build.

For browser refresh-token cookies, use HTTPS frontend and API hostnames under the
same registrable domain (for example `app.example.com` and `api.example.com`).
Set backend `CORS_ORIGIN` to the exact frontend origin(s), comma-separated, with
no wildcard. Give Preview a stable same-site custom domain and add that exact
origin to its backend environment; ephemeral `*.vercel.app` origins will not
share a site with a separately hosted API. Use distinct database URLs, Redis,
JWT secrets, storage buckets/credentials, and API URLs for Preview and
Production.

Required private backend variables are `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COLLECTION_CODE_KEY`,
`STORAGE_BUCKET`, and `STORAGE_PUBLIC_URL`. `CORS_ORIGIN` must be set for
deployed frontend origins. Configure `STORAGE_ENDPOINT` when storage is not
AWS S3, and configure `STORAGE_ACCESS_KEY` and `STORAGE_SECRET_KEY` together
when the backend does not use a cloud task role. See `backend/.env.example` for
the complete local runtime options. `DIRECT_DATABASE_URL` is the Prisma migration
connection, while the runtime uses `DATABASE_URL`.

No Vercel project, API service, hosted database, Redis, bucket, domain, or
production credentials are provisioned by this repository. A successful Vercel
frontend build alone does not verify backend readiness or authentication.
For the Vercel Hobby + Render Free + Supabase + Upstash + R2 demonstration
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
