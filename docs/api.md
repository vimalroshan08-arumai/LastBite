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
| `GET`, `POST`, `DELETE`   | `/api/v1/favorites[/:listingId]`                        | Shopper              | List and manage favorites                               |
| `POST`                    | `/api/v1/reservations`                                  | Shopper              | Reserve listing quantity for a pickup slot              |
| `GET`                     | `/api/v1/reservations`                                  | Shopper              | List own reservations                                   |
| `GET`                     | `/api/v1/reservations/shop`                             | Shop owner           | List reservations for own shop                          |
| `GET`                     | `/api/v1/reservations/:publicId`                        | Owner                | Reservation detail                                      |
| `POST`                    | `/api/v1/reservations/:publicId/{ready,collect,cancel}` | Owner, role-specific | Update pickup lifecycle                                 |
| `POST`                    | `/api/v1/reservations/:publicId/issues`                 | Shopper              | Report an order issue                                   |
| `GET`, `PATCH`            | `/api/v1/shoppers/me`                                   | Shopper              | Read/update shopper profile and preferences             |
| `GET`, `PATCH`            | `/api/v1/shops/me`                                      | Shop owner           | Read/update shop profile                                |
| `GET`                     | `/api/v1/impact/{summary,monthly,recent,categories}`    | Authenticated        | Impact estimates and activity                           |
| `GET`, `PATCH`, `POST`    | `/api/v1/notifications...`                              | Authenticated        | Read notifications and update read state                |

## Search parameters

`GET /api/v1/listings` accepts `q`, `category`, `district`, `minPrice`, `maxPrice`, `latitude`, `longitude`, `distanceKm`, `expiresWithinHours`, `sort`, `page`, and `limit`. `sort` is one of `distance`, `price`, `newest`, or `expiry`. Coordinates are optional; radius filtering and distance ordering are applied only when both coordinates are supplied.

Collection codes are returned in full only in a shopper-owned reservation response. Shop views receive only the final four digits; shops must ask the shopper for the full code at collection.

## Auth/session behavior

The access token is short-lived and stays in frontend memory. The refresh token is opaque, stored hashed in PostgreSQL, rotated on refresh, and sent in an HttpOnly cookie. Production must serve the API and frontend over HTTPS and configure a narrow `CORS_ORIGIN` allowlist. Email reset delivery, email verification, and Google token exchange need provider implementations before production use.
