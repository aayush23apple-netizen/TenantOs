# TenantOS – Authentication API Documentation (Phase 2)

**Base Path:** `/api/tenant/auth`  
**Tenant Resolution:** Every `/api/tenant/*` endpoint requires a valid tenant context:
- **Production:** Subdomain in `Host` header (e.g., `company-a.tenantos.com`)
- **Local Development:** `x-tenant-subdomain` header (e.g., `x-tenant-subdomain: company-a`) when `Host` is `localhost` or `127.0.0.1`

---

## 1. Register User

**Endpoint:** `POST /api/tenant/auth/register`

Creates a user in the resolved tenant's database.
- The **first** user registered in a tenant is assigned the `Admin` role (`isTenantAdmin: true`).
- All **subsequent** public registrations are assigned the `Viewer` role.
- Client-supplied `role`, `isTenantAdmin`, `tenantId`, and `databaseName` fields are ignored.

### Required Headers
- `Content-Type: application/json`
- `x-tenant-subdomain: <subdomain>` *(local development)*

### Example Request Body
```json
{
  "name": "Alice Admin",
  "email": "alice@companya.com",
  "password": "StrongPassword123!"
}
```
- `name`: 1–100 characters
- `email`: Valid email address (normalized to lowercase, max 254 chars)
- `password`: 8–72 bytes

### Success Response (`201 Created`)
```json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "token": "<jwt>",
    "user": {
      "id": "665f...",
      "name": "Alice Admin",
      "email": "alice@companya.com",
      "role": "Admin"
    }
  }
}
```

### Error Responses
- `400 Bad Request` — Missing/invalid name, email, password, malformed JSON, unsafe payload keys, or missing tenant subdomain.
- `403 Forbidden` — Tenant is inactive.
- `404 Not Found` — Tenant subdomain not found.
- `409 Conflict` — An account with this email already exists in the tenant.
- `429 Too Many Requests` — Auth rate limit exceeded.

---

## 2. Login

**Endpoint:** `POST /api/tenant/auth/login`

Authenticates a user against the resolved tenant's database and returns a tenant-bound JWT.

### Required Headers
- `Content-Type: application/json`
- `x-tenant-subdomain: <subdomain>` *(local development)*

### Example Request Body
```json
{
  "email": "alice@companya.com",
  "password": "StrongPassword123!"
}
```

### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "<jwt>",
    "user": {
      "id": "665f...",
      "name": "Alice Admin",
      "email": "alice@companya.com",
      "role": "Admin"
    }
  }
}
```

### Error Responses
- `400 Bad Request` — Missing email or password, malformed JSON, or invalid tenant subdomain.
- `401 Unauthorized` — Generic `"Invalid email or password"` (returned for wrong password, unknown email, or inactive user).
- `403 Forbidden` — Tenant is inactive or user's role is unavailable.
- `429 Too Many Requests` — Auth rate limit exceeded.

---

## 3. Current Authenticated User

**Endpoint:** `GET /api/tenant/auth/me`

Validates the Bearer JWT, enforces strict tenant binding (`decoded.tenantId === req.tenant._id`), verifies the user is active in the tenant DB, and loads live role/permissions from the tenant DB.

### Required Headers
- `Authorization: Bearer <jwt>`
- `x-tenant-subdomain: <subdomain>` *(local development)*

### Success Response (`200 OK`)
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "665f...",
      "name": "Alice Admin",
      "email": "alice@companya.com",
      "roleId": "665e...",
      "role": "Admin",
      "permissions": ["*"]
    },
    "tenant": {
      "id": "6600...",
      "name": "Company A",
      "subdomain": "company-a"
    }
  }
}
```

### Error Responses
- `401 Unauthorized` — Missing, malformed, invalid, expired, or tampered JWT; or user not found/inactive.
- `403 Forbidden` — `"Access denied: tenant mismatch"` (e.g., Company A JWT used against Company B), inactive tenant, or missing role.

---

## 4. JWT Specification
- **Claims:** `sub` (user ID), `tenantId` (master tenant ID), `iss` (`"tenantos-api"`), `aud` (`"tenantos-client"`), `exp` (`1h` default via `JWT_EXPIRES_IN`).
- **Security:** Signed with `process.env.JWT_SECRET`. Role/permissions are **not** trusted from the JWT; they are loaded fresh from the tenant database on every request.
