# LastBite

LastBite is a food-rescue marketplace: shops publish surplus food and shoppers reserve items for collection at a shop pickup window. The React/Vite frontend talks to a NestJS API backed by PostgreSQL, Redis/BullMQ, and S3-compatible object storage.

## Local development

### Docker Compose (recommended)

Requires Docker Desktop with Compose and Node.js only if you also run commands on the host.

```powershell
docker compose up --build
```

Open:

- Web app: http://localhost:5173
- API docs: http://localhost:3000/docs
- Liveness: http://localhost:3000/health
- Readiness (PostgreSQL, Redis, and object storage): http://localhost:3000/ready
- MinIO console: http://localhost:9001 (local-only credentials are in `docker-compose.yml`)

Compose applies the Prisma migration and seeds two local accounts plus a verified demo shop/listing. Local credentials:

| Account | Email                         | Password            |
| ------- | ----------------------------- | ------------------- |
| Shopper | `demo-shopper@lastbite.local` | `LocalOnlyPass123!` |
| Shop    | `demo-shop@lastbite.local`    | `LocalOnlyPass123!` |

These are disposable development-only credentials. Never reuse them outside local development. Compose uses local-only secrets and does not deploy cloud resources.

Stop with `Ctrl+C`; `docker compose down` stops containers but preserves named volumes. To remove local database, Redis, and object-storage data, run `docker compose down --volumes` only when you intend to delete that development data.

### Run services on the host

1. Start PostgreSQL, Redis, and an S3-compatible bucket (or use Compose for those dependencies).
2. Copy `backend/.env.example` to `backend/.env` and set unique local secrets.
3. Install and start the API:

   ```powershell
   cd backend
   npm ci
   npx prisma generate
   npx prisma migrate deploy
   $env:SEED_DEMO_DATA="true"
   npm run prisma:seed
   npm run start:dev
   ```

4. In a separate terminal, install and start the web app:

   ```powershell
   pnpm install --frozen-lockfile
   pnpm dev
   ```

In local development, Vite proxies `/api` to `http://localhost:3000`, keeping refresh-token cookies same-origin. For a production frontend, set `VITE_API_BASE_URL` to the API's `/api/v1` URL and configure the frontend/API on the same site so the HttpOnly refresh cookie is sent. Set `API_PROXY_TARGET` only when the Vite server cannot reach the API at `http://localhost:3000` (Compose uses `http://api:3000`). `SEED_DEMO_DATA=true` is required for the local seed and the seed script refuses to run when `NODE_ENV=production`.

## Validation

```powershell
# Frontend (repository root)
pnpm lint
pnpm build

# Backend
cd backend
npm test
npm run build
$env:DATABASE_URL="postgresql://lastbite:lastbite@localhost:5432/lastbite"
$env:DIRECT_DATABASE_URL="postgresql://lastbite:lastbite@localhost:5432/lastbite"
npx prisma validate
```

`npm audit` currently reports advisories in Prisma 6's configuration dependency tree (`deepmerge-ts` and `effect`). The available automated fix upgrades Prisma to v7, a breaking ORM/runtime change; do not apply `npm audit fix --force` without a planned Prisma 7 migration.

## API and implementation

- API prefix: `/api/v1`; OpenAPI UI: `/docs`.
- Success envelope: `{ "success": true, "message": "...", "data": ... }`.
- Errors use a consistent error envelope with a request ID. DTO validation rejects unknown fields.
- Access JWTs are held in frontend memory. Rotating refresh tokens are stored hashed server-side and sent using an HttpOnly cookie.
- Local development uses a same-origin Vite `/api` proxy so refresh cookies work on both `localhost` and `127.0.0.1`. Appearance defaults to dark and the explicit light/dark choice is stored locally, not in the account profile.
- PostgreSQL/Prisma is the source of truth for users, listings, favorites, reservations, notifications, and estimated impact.
- Redis/BullMQ handles reservation expiry, listing expiry, reminders, and image cleanup.
- Reservation stock changes are transactionally locked; collection codes are verified using hashes and only exposed to the shopper.
- Images use signed S3-compatible uploads. Local Compose configures MinIO; production should use an IAM task role and a private bucket/CDN.
- Public listing search supports category, district, price, coordinates/radius, expiry window, and ordering. The client requests location only after a shopper explicitly chooses “Use my current location”.
- Shop accounts start pending verification and cannot publish until verified.

See [API notes](./docs/api.md), [operations and deployment notes](./docs/operations.md), the [free-tier deployment guide](./docs/free-tier-deployment.md), and the [AWS reference](./infra/aws/README.md).

## LastBite assistant

The floating assistant uses a backend-only Google Gemini adapter (`gemini-2.5-flash` by default), the existing listing/reservation/impact services, and a small curated help set. Configure `AI_PROVIDER`, `AI_MODEL`, `GEMINI_API_KEY`, `AI_MAX_TOKENS`, `AI_TEMPERATURE`, and `AI_MAX_REQUESTS_PER_USER` in `backend/.env`; never add an AI key to a `VITE_*` setting. Apply the new database migration with `npx prisma migrate deploy` before enabling the endpoint. Authenticated chat history is persisted and deletable; reservation cancellation and listing changes need explicit confirmation. See [assistant API and safety limits](./docs/api.md#lastbite-assistant).

## Deliberate provider and product boundaries

- Google token exchange requires `GOOGLE_CLIENT_ID`; without it, Google sign-in is unavailable and email/password remains usable.
- Email delivery, push delivery, payment processing, and shop verification decisions need real providers/operations; no production provider credentials are included.
- Impact figures are estimates derived from configured factors, not verified environmental claims.
- Admin APIs exist, but the frontend admin area remains a placeholder.
- No AWS resources are provisioned by this repository. CI validates code; production release/deployment requires the organization's AWS account, secrets, domain, and approval process.
- The assistant is not a full support-ticket or admin console. It can submit the existing shopper reservation issue report and operate a limited set of confirmed listing/reservation actions; streaming, human handoff, AI feedback, and admin/support-agent actions are not implemented.

## Project map

```text
src/                         React/Vite app and API-backed workspace screens
backend/src/                 NestJS modules, guards, services, and API
backend/prisma/              PostgreSQL schema, migrations, and local seed
docker-compose.yml           PostgreSQL, Redis, MinIO, API, and web
infra/aws/                   AWS deployment reference and Terraform starter
docs/                        API and operations notes
```
