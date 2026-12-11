# API notes

The API is versioned under `/api/v1`. The interactive OpenAPI page is at `/docs`. Except for health checks and public listing reads, endpoints require `Authorization: Bearer <access-token>` and enforce role ownership in the service layer.

## Conventions

Successful responses:

```json
{
  "success": true,
  "message": "Request completed successfully.",
  "data": {}
}
```

Errors use the same top-level success flag and include a request path and status:

```json
{
  "success": false,
  "message": "Validation failed.",
  "data": null,
  "errors": ["..."],
  "statusCode": 400,
  "path": "/api/v1/..."
}
```

List responses contain `items` and `pagination` (`page`, `limit`, `total`, `totalPages`). DTOs transform numeric query/body values, reject unknown fields, and return validation failures as HTTP 400. Public endpoints return only active, unexpired listings from verified shops.

## Routes

| Method                    | Route                                                   | Access               | Purpose                                                 |
| ------------------------- | ------------------------------------------------------- | -------------------- | ------------------------------------------------------- |
| `GET`                     | `/health`                                               | Public               | Process liveness                                        |
| `GET`                     | `/ready`                                                | Public               | PostgreSQL, Redis, and object-storage readiness         |
| `POST`                    | `/api/v1/auth/register/shopper`                         | Public, throttled    | Shopper registration                                    |
| `POST`                    | `/api/v1/auth/register/shop`                            | Public, throttled    | Pending shop registration                               |
| `POST`                    | `/api/v1/auth/login`                                    | Public, throttled    | Email/password login                                    |
| `POST`                    | `/api/v1/auth/refresh`                                  | Refresh cookie       | Rotate refresh token and issue access JWT               |
| `POST`                    | `/api/v1/auth/logout`                                   | Authenticated        | Revoke refresh token and clear cookie                   |
| `GET`                     | `/api/v1/auth/session`                                  | Authenticated        | Current session identity                                |
| `POST`                    | `/api/v1/auth/password/forgot`                          | Public, throttled    | Create reset token; delivery provider is not configured |
| `POST`                    | `/api/v1/auth/password/reset`                           | Public, throttled    | Consume a one-time reset token                          |
| `POST`                    | `/api/v1/auth/password/change`                          | Authenticated        | Change password and revoke sessions                     |
| `GET`                     | `/api/v1/listings`                                      | Public               | Search active listings                                  |
| `GET`                     | `/api/v1/listings/:id`                                  | Public               | Listing detail                                          |
| `GET`                     | `/api/v1/listings/mine`                                 | Shop owner           | Shop's listings                                         |
| `POST`, `PATCH`, `DELETE` | `/api/v1/listings[/:id]`                                | Shop owner           | Create, edit, or archive listing                        |
| `PATCH`                   | `/api/v1/listings/:id/status`                           | Shop owner           | Set permitted listing state                             |
| `POST`                    | `/api/v1/listings/upload-url`                           | Shop owner           | Create a short-lived signed image upload URL            |
| `POST`                    | `/api/v1/shops/me/logo-upload-url`                      | Shop owner           | Create a signed shop-image upload URL                   |
| `PATCH`, `DELETE`         | `/api/v1/shops/me/logo`                                 | Shop owner           | Save or remove the shop logo                            |
| `GET`, `POST`, `DELETE`   | `/api/v1/favorites[/:listingId]`                        | Shopper              | List and manage favorites                               |
| `POST`                    | `/api/v1/reservations`                                  | Shopper              | Reserve listing quantity for a pickup slot              |
| `GET`                     | `/api/v1/reservations`                                  | Shopper              | List own reservations                                   |
| `GET`                     | `/api/v1/reservations/shop`                             | Shop owner           | List reservations for own shop                          |
| `GET`                     | `/api/v1/reservations/:publicId`                        | Owner                | Reservation detail                                      |
| `POST`                    | `/api/v1/reservations/:publicId/{ready,collect,cancel}` | Owner, role-specific | Update pickup lifecycle                                 |
| `POST`                    | `/api/v1/reservations/:publicId/issues`                 | Shopper              | Report an order issue                                   |
| `GET`, `PATCH`            | `/api/v1/shoppers/me`                                   | Shopper              | Read/update shopper profile and preferences             |
| `POST`                    | `/api/v1/shoppers/me/image-upload-url`                  | Shopper              | Create a signed profile-image upload URL                |
| `PATCH`, `DELETE`         | `/api/v1/shoppers/me/image`                             | Shopper              | Save or remove the profile image                        |
| `GET`, `PATCH`            | `/api/v1/shops/me`                                      | Shop owner           | Read/update shop profile                                |
| `GET`                     | `/api/v1/impact/{summary,monthly,recent,categories}`    | Authenticated        | Impact estimates and activity                           |
| `GET`, `PATCH`, `POST`    | `/api/v1/notifications...`                              | Authenticated        | Read notifications and update read state                |
| `POST`                    | `/api/v1/assistant/chat`                                 | Authenticated       | Cloudflare Workers AI help, listing search, and allowed tools |
| `GET`, `POST`, `DELETE`   | `/api/v1/assistant/conversations...`                     | Authenticated        | Create, list, read, and delete own chat history          |
| `POST`                    | `/api/v1/assistant/actions/:id/confirm`                  | Authenticated/owner  | Confirm a prepared reservation, issue report, or listing change |
| `GET`                     | `/api/v1/admin/shops/pending`                            | Admin                | List shops awaiting verification                        |
| `GET`                     | `/api/v1/admin/analytics`                                | Admin                | Aggregated marketplace operations and impact metrics    |
| `PATCH`                   | `/api/v1/admin/shops/:shopId/approve`                    | Admin                | Approve a pending shop                                  |
| `PATCH`                   | `/api/v1/admin/shops/:shopId/reject`                     | Admin                | Reject a pending shop with a reason                     |
| `GET`                     | `/api/v1/admin/users`                                    | Admin                | List non-deleted user accounts                          |
| `GET`                     | `/api/v1/admin/reports`                                  | Admin                | List submitted issue reports                            |
| `POST`                    | `/api/v1/internal/jobs/run`                             | `JOBS_CRON_SECRET`   | Trigger expiry/reminder jobs when worker is disabled    |

Image uploads accept JPEG, PNG, WebP, or AVIF files up to 5 MB. The upload-URL
response includes a short-lived URL for a direct `PUT`; send the matching image
metadata to the `PATCH` endpoint to persist its public URL and storage key.
Deleting a shop or shopper image removes its stored object as well.

## Search parameters

`GET /api/v1/listings` accepts `q`, `category`, `district`, `minPrice`, `maxPrice`, `latitude`, `longitude`, `distanceKm`, `expiresWithinHours`, `sort`, `page`, and `limit`. `sort` is one of `distance`, `price`, `newest`, or `expiry`. Coordinates are optional; radius filtering and distance ordering are applied only when both coordinates are supplied.

Collection codes are stored encrypted and returned in full only by an authenticated detail response for the owning shopper while the reservation is RESERVED or READY_FOR_PICKUP and unexpired. Reopening the detail endpoint returns the same stored code; it never creates a new code. Cancelled, expired, and collected reservations do not return the full code. Reservation lists omit the full code, and shop views receive only the final four digits for pickup verification.

## Auth/session behavior

The access token is short-lived and stays in frontend memory. The refresh token is opaque, stored hashed in PostgreSQL, rotated on refresh, and sent in an HttpOnly cookie. Production must serve the API and frontend over HTTPS and configure a narrow `CORS_ORIGIN` allowlist. Email reset delivery, email verification, and Google token exchange need provider implementations before production use.

The internal job endpoint requires an exact `Authorization: Bearer <JOBS_CRON_SECRET>` header. It is intended only for a trusted external scheduler when `RUN_BACKGROUND_WORKER=false`; do not expose the secret in a URL.

Admin routes verify the access JWT and the user's current database role. Public
registration creates only shopper or shop-owner accounts; admin accounts must
be provisioned separately. Approve/reject actions only transition pending
shops and are recorded in `AuditLog`. Rejection requests require a non-empty
reason of at most 500 characters, which the shop owner can read in their
profile. Public listing search and detail require a verified shop, an active
unexpired listing, and available stock.

`GET /api/v1/admin/analytics` accepts optional `from` and `to` ISO dates
(inclusive, UTC; default is the latest 30 calendar days; maximum 366 days), plus
`shop`, `listing`, and `status` filters. Summary cards and trend charts remain
marketplace-wide; shop/listing/status filters narrow the reservation and shop
tables. Reservation creation uses `createdAt`, completed pickups use
`collectedAt`, cancellations use `cancelledAt`, and expired reservations use
their final `updatedAt`. Estimated order value is the sum of stored reservation
totals for completed pickups in the selected period; it is not processed or
verified payment revenue. Food rescued and CO₂e use existing `ImpactRecord`
estimates. Listing views, failed reservation attempts, favorite removals, and
historical listing status transitions are not retained, so the endpoint marks
those metrics unavailable rather than inferring them.

## LastBite assistant

`POST /api/v1/assistant/chat` requires a bearer access token and accepts `{ "message": "...", "conversationId": "optional UUID" }`. The assistant uses public listing data and curated help; authenticated role-specific tools remain subject to backend role and ownership checks. Histories are stored in PostgreSQL and can be deleted by their owner.

Reservation creation/cancellation, issue reporting, listing draft creation, and listing status updates first return a short-lived pending action. Only the authenticated owner can confirm it through `/assistant/actions/:id/confirm`; the action is single-use. Shop owners can read their own listings and reservations. The current assistant uses request/response generation (not streaming). The available support integration creates the existing reservation issue report, not a customer-support ticketing conversation. Admin/support-agent actions, favorites/profile management, and collection actions are not exposed as assistant tools.

The backend sends chat messages and the minimum tool results needed to Cloudflare Workers AI. Do not enter passwords, tokens, payment data, or sensitive personal information. Set `AI_PROVIDER=cloudflare`, `AI_MODEL=@cf/zai-org/glm-4.7-flash`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN` on the backend only; the configured request limit is enforced in Redis per authenticated user. Keep the Cloudflare account on its Free plan. Free-quota and capacity failures return a temporary-unavailable response, and provider requests are not retried.
