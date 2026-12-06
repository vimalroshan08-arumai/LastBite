# LastBite

LastBite is a food-rescue marketplace: shops publish surplus food and shoppers reserve items for collection at a shop pickup window. The React/Vite frontend talks to a NestJS API backed by PostgreSQL, Redis/BullMQ, and Supabase Storage.

## Local development

### Docker Compose (recommended)

Requires Docker Desktop with Compose and Node.js only if you also run commands on the host.

```powershell
docker compose up --build
```

Before starting Compose, configure `backend/.env` with the Supabase database,
Redis, and Storage credentials. Compose does not apply migrations or seed demo
data automatically.

Open:

- Web app: http://localhost:5173
- API docs: http://localhost:3000/docs
- Liveness: http://localhost:3000/health
- Readiness (PostgreSQL, Redis, and Supabase Storage): http://localhost:3000/ready

Stop with `Ctrl+C`; Compose uses the real services configured in the ignored
backend environment file and does not seed or alter database data on startup.

### Run services on the host

1. Configure the Supabase database, Upstash Redis, and Supabase Storage values in `backend/.env`.
2. Install and start the API with Node.js 22 and pnpm:

   ```powershell
   cd backend
   corepack pnpm install --frozen-lockfile
   corepack pnpm exec prisma generate
   corepack pnpm run start:dev
   ```

3. In a separate terminal, install and start the web app:

   ```powershell
   corepack pnpm install --frozen-lockfile
   corepack pnpm dev
   ```

In local development, Vite proxies `/api` to `http://localhost:3000`, keeping refresh-token cookies same-origin. For a production frontend, set `VITE_API_BASE_URL` to the API's `/api/v1` URL and configure the frontend/API on the same site so the HttpOnly refresh cookie is sent. Set `API_PROXY_TARGET` only when the Vite server cannot reach the API at `http://localhost:3000` (Compose uses `http://api:3000`). `SEED_DEMO_DATA=true` is required for the local seed and the seed script refuses to run when `NODE_ENV=production`.

## Validation

```powershell
# Frontend (repository root)
corepack pnpm lint
corepack pnpm build

# Backend
cd backend
corepack pnpm exec prisma validate
corepack pnpm test
corepack pnpm run build
```

`npm audit` currently reports advisories in Prisma 6's configuration dependency tree (`deepmerge-ts` and `effect`). The available automated fix upgrades Prisma to v7, a breaking ORM/runtime change; do not apply `npm audit fix --force` without a planned Prisma 7 migration.

## API and implementation

- API prefix: `/api/v1`; OpenAPI UI: `/docs`.
- Success envelope: `{ "success": true, "message": "...", "data": ... }`.
- Errors use a consistent error envelope with a request ID. DTO validation rejects unknown fields.
- Access JWTs are held in frontend memory. Rotating refresh tokens are stored hashed server-side and sent using an HttpOnly cookie.
- Local development uses a same-origin Vite `/api` proxy so refresh cookies work on both `localhost` and `127.0.0.1`. The application uses a permanent light theme with no user-selectable appearance preference.
- PostgreSQL/Prisma is the source of truth for users, listings, favorites, reservations, notifications, and estimated impact.
- Redis/BullMQ handles reservation expiry, listing expiry, reminders, and image cleanup.
- Reservation stock changes are transactionally locked; collection codes are verified using hashes and only exposed to the shopper.
- Images use Supabase Storage signed uploads. The `lastbite-media` bucket is public for image display and enforces a 5 MB limit plus the supported image MIME types. Keep `SUPABASE_SECRET_KEY` server-side; `SUPABASE_SERVICE_ROLE_KEY` is accepted as a legacy alias.
- Public listing search supports category, district, price, coordinates/radius, expiry window, and ordering. The client requests location only after a shopper explicitly chooses “Use my current location”.
- Shop accounts start pending verification and cannot publish until verified.

See [API notes](./docs/api.md), [operations and deployment notes](./docs/operations.md), the [free-tier deployment guide](./docs/free-tier-deployment.md), and the [AWS reference](./infra/aws/README.md).

## LastBite assistant

The floating assistant uses the backend-only Cloudflare Workers AI OpenAI-compatible API (`@cf/zai-org/glm-4.7-flash` by default), the existing listing/reservation/impact services, and a small curated help set. Configure `AI_PROVIDER=cloudflare`, `AI_MODEL`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `AI_MAX_TOKENS`, and `AI_MAX_REQUESTS_PER_USER` in `backend/.env`; never add the account token to source or a `VITE_*` setting. Apply reviewed database migrations with `corepack pnpm exec prisma migrate deploy` before enabling the endpoint. Authenticated chat history is persisted and deletable; reservation cancellation and listing changes need explicit confirmation. See [assistant API and safety limits](./docs/api.md#lastbite-assistant).

## Admin and shop verification

Shop accounts start pending and cannot publish until approved by an
administrator. Admin users are not publicly registerable. The protected
dashboard is available at `/admin`; approve/reject decisions are recorded in
the audit log, and shop owners can read their rejection reason in their
profile. Public browse/detail responses require a verified shop, an active
unexpired listing, and available stock.

For local development, create an admin only through the opt-in development
seed (`NODE_ENV=development`, `SEED_DEMO_DATA=true`, `SEED_ADMIN=true`, plus
private `ADMIN_EMAIL` and `ADMIN_PASSWORD` values in `backend/.env`). For
production, use a reviewed manual database operation; never use the local seed
or auto-approve registrations in production. See
[first-admin provisioning and deployment steps](./docs/operations.md#shop-verification-and-first-admin).

## Deliberate provider and product boundaries

- Google token exchange requires `GOOGLE_CLIENT_ID`; without it, Google sign-in is unavailable and email/password remains usable.
- Email delivery, push delivery, payment processing, and shop verification decisions need real providers/operations; no production provider credentials are included.
- Impact figures are estimates derived from configured factors, not verified environmental claims.
- Admin APIs and the protected shop-verification dashboard are available.
- `infra/aws/` is a legacy Terraform reference that still defines S3 resources; it is not the supported deployment path for the current Supabase Storage backend. CI validates code; production release/deployment still requires provisioned services, secrets, domains, and approval.
- The assistant is not a full support-ticket or admin console. It can submit the existing shopper reservation issue report and operate a limited set of confirmed listing/reservation actions; streaming, human handoff, AI feedback, and admin/support-agent actions are not implemented.

## Project map

```text
src/                         React/Vite app and API-backed workspace screens
backend/src/                 NestJS modules, guards, services, and API
backend/prisma/              PostgreSQL schema, migrations, and local seed
docker-compose.yml           API and web using configured Supabase/Upstash services
infra/aws/                   AWS deployment reference and Terraform starter
docs/                        API and operations notes
```
