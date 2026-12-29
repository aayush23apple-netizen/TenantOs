# TenantOS — Multi-Tenant B2B SaaS Platform

**TenantOS** is a multi-tenant B2B SaaS backend built with Node.js, Express 5, MongoDB Atlas, and Mongoose 9. It implements a **database-per-tenant** architecture with server-side subdomain resolution and **tenant-bound JWT authentication**, ensuring strict data and identity isolation between companies.

---

## 1. Problem Statement & Solution

### Problem
In multi-tenant SaaS applications, sharing a single database or trusting client-supplied tenant identifiers introduces severe risks of cross-tenant data leaks—where an authenticated user from Company A could access or mutate Company B's records.

### Solution
TenantOS enforces isolation at both the **database** and **authentication** layers:
- **Database-per-tenant isolation:** Each tenant maps to its own MongoDB database (e.g., `tenant_company-a`, `tenant_company-b`), resolved dynamically via Mongoose `useDb()` with connection caching.
- **Server-side tenant resolution:** Requests are bound to a tenant from the request hostname (or `x-tenant-subdomain` in local development), never from request body parameters.
- **Tenant-bound JWT verification:** Every JWT embeds `tenantId`, and protected routes reject cross-tenant tokens with `HTTP 403 Forbidden` while loading live user status and role permissions from the tenant's own database.

---

## 2. Project Objectives

- Provide complete physical database separation per tenant using a single MongoDB Atlas cluster.
- Resolve tenant context reliably at the Express middleware layer before any tenant route executes.
- Implement production-grade user registration, login, password hashing, and JWT authentication.
- Prevent privilege escalation, cross-tenant token replay, NoSQL injection, and credential/secret leakage.
- Validate all security controls with both fast offline HTTP tests and live MongoDB Atlas verification scripts.

---

## 3. Key Implemented Features

### Phase 1 — Multi-Tenant Database Foundation (Completed & Verified)
- Master MongoDB connection (`tenantos_master`) managing `Tenant` and `UsageRecord` collections.
- Dynamic tenant database switching via `mongoose.connection.useDb(dbName, { useCache: true })`.
- Separate per-database model registration (`User`, `Role`, `Invitation`, `Record`) via model factories.
- Server-side `tenantResolver` middleware supporting production subdomains and local `x-tenant-subdomain` headers.
- Idempotent seeding for demo tenants (`company-a`, `company-b`) and automated database index verification.

### Phase 2 — Authentication & Security (Completed & Verified)
- **Tenant-Scoped Registration (`POST /api/tenant/auth/register`):**
  - Normalizes emails to lowercase, validates name/email/password (`8–72` bytes), and hashes passwords with `bcryptjs` (`SALT_ROUNDS = 12`).
  - Idempotently provisions `Admin` (`["*"]`) and `Viewer` (`["records:read", "users:read"]`) roles.
  - Assigns the first user in a tenant as `Admin` (`isTenantAdmin: true`) with a unique partial index and race-condition fallback to `Viewer`.
  - Ignores client-supplied `role`, `isTenantAdmin`, `tenantId`, and `databaseName`.
- **Secure Login (`POST /api/tenant/auth/login`):**
  - Verifies credentials against the resolved tenant's database, checks `isActive`, and returns generic `401` errors without revealing email existence.
  - Issues signed JWTs (`sub`, `tenantId`, `iss`, `aud`, `exp`).
- **JWT Authentication Middleware (`GET /api/tenant/auth/me`, `GET /api/tenant/info`):**
  - Verifies Bearer token signature, issuer, audience, and expiration.
  - Enforces `decoded.tenantId === req.tenant._id.toString()` (`403` on mismatch).
  - Reloads live user active status and role/permissions from the tenant database on every request.
- **HTTP & Input Hardening:**
  - `helmet` security headers, `x-powered-by` disabled, origin-restricted `cors`, `100kb` JSON limit.
  - Global and auth-specific `express-rate-limit` protections.
  - Express 5-compatible NoSQL injection guard rejecting `$`-prefixed, dotted, and prototype-pollution keys.
  - Sanitized central Express 5 error handler (no stack traces or database details exposed).

---

## 4. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Runtime** | Node.js (v24.x, CommonJS) |
| **Web Framework** | Express `5.3.0` |
| **Database & ODM** | MongoDB Atlas, Mongoose `9.13.6` |
| **Authentication** | `jsonwebtoken` (`9.0.3`), `bcryptjs` (`3.0.3`) |
| **Security Middleware** | `helmet` (`9.0.0`), `cors` (`2.8.6`), `express-rate-limit` (`8.7.6`) |
| **Configuration** | `dotenv` (`18.0.10`) |
| **Testing** | Node.js built-in test runner (`node --test`) |

---

## 5. System Architecture

```mermaid
flowchart TD
    Client["Client Request (Subdomain or x-tenant-subdomain)"] --> Express["Express 5 App (Helmet, CORS, Rate Limit, NoSQL Guard)"]
    Express --> Health["GET /api/health"]
    Express --> Resolver["tenantResolver Middleware"]
    Resolver --> MasterDB[("MongoDB: tenantos_master (Tenant, UsageRecord)")]
    Resolver -->|"Active Tenant Found"| ConnMgr["connectionManager.useDb (useCache: true)"]
    ConnMgr --> TenantDB[("Tenant DB: tenant_<subdomain> (User, Role, Invitation, Record)")]
    Resolver --> AuthRoutes["/api/tenant/auth/*"]
    AuthRoutes --> AuthMW["authenticate Middleware (JWT + Tenant Match + Live Role)"]
    AuthMW --> Protected["GET /api/tenant/auth/me & /api/tenant/info"]
```

---

## 6. Multi-Tenant Database Architecture

TenantOS uses a **Master Database + Per-Tenant Database** topology on MongoDB Atlas:

1. **Master Database (`tenantos_master`)**
   - `Tenant`: Stores `name`, unique `subdomain`, unique `databaseName`, and `status` (`active` / `inactive`).
   - `UsageRecord`: Schema for tenant resource usage tracking (`tenantId`, `resource`, `quantity`, `recordedAt`).
2. **Tenant Databases (`tenant_company-a`, `tenant_company-b`, ...)**
   - `User`: `name`, `email` (unique per tenant), `password` (`select: false` + `toJSON` strip), `roleId`, `isTenantAdmin` (unique partial index where `true`), `isActive`.
   - `Role`: `name` (unique index `role_name_unique`), `permissions`, `description`.
   - `Invitation`: Schema defined for future team invitations.
   - `Record`: Schema defined for future tenant-scoped application records.

For full schema and index details, see [database-design.md](backend/docs/database-design.md) and [backup-restore.md](backend/docs/backup-restore.md).

---

## 7. Authentication & Security Workflow

```mermaid
sequenceDiagram
    participant C as Client
    participant TR as tenantResolver
    participant AR as authRoutes / authService
    participant AM as authMiddleware
    participant TDB as Tenant DB

    C->>TR: POST /api/tenant/auth/login (x-tenant-subdomain: company-a)
    TR->>TDB: Resolve company-a -> attach req.tenant, req.db, req.models
    TR->>AR: Forward request
    AR->>TDB: Find user (+password), verify bcrypt & active Role
    AR-->>C: 200 OK + JWT (sub, tenantId=company-a, iss, aud, exp)

    C->>TR: GET /api/tenant/auth/me (Company A JWT + company-b header)
    TR->>TDB: Resolve company-b -> req.tenant = company-b
    TR->>AM: Verify JWT & tenant binding
    AM-->>C: 403 Forbidden (Access denied: tenant mismatch)
```

---

## 8. Project Directory Structure

```text
TenantOS/
├── README.md
├── frontend/                         # Reserved for future React frontend
└── backend/
    ├── package.json
    ├── server.js                     # Express 5 app, security middleware, routes, error handler
    ├── config/
    │   └── database.js               # Master MongoDB Atlas connection
    ├── models/
    │   ├── Tenant.js                 # Master tenant schema
    │   ├── UsageRecord.js            # Master usage schema
    │   ├── User.js                   # Tenant user schema & indexes
    │   ├── Role.js                   # Tenant role schema & unique name index
    │   ├── Invitation.js             # Tenant invitation schema (Phase 1 foundation)
    │   └── Record.js                 # Tenant record schema (Phase 1 foundation)
    ├── services/
    │   ├── connectionManager.js      # Mongoose useDb() with useCache: true
    │   ├── masterModelFactory.js     # Master DB model registration
    │   ├── modelFactory.js           # Tenant DB model registration
    │   ├── tenantResolver.js         # Subdomain / x-tenant-subdomain middleware
    │   ├── tenantService.js          # Tenant registration & lookup
    │   └── authService.js            # Registration, login, bcrypt, JWT, role provisioning
    ├── middleware/
    │   └── authMiddleware.js         # Bearer JWT verification & tenant mismatch guard
    ├── routes/
    │   └── authRoutes.js             # /register, /login, /me endpoints
    ├── scripts/
    │   ├── seedTenants.js            # Idempotent Company A & B seeding
    │   ├── verifyIndexes.js          # Master & tenant index verification
    │   ├── verifyPhase1.js           # Consolidated Phase 1 verification (7 checks)
    │   └── verifyPhase2.js           # Live Atlas Phase 2 E2E verification
    ├── tests/
    │   └── phase2.security.test.js   # Automated HTTP + security test suite (13 tests)
    ├── docs/
    │   ├── database-design.md
    │   ├── backup-restore.md
    │   ├── authentication-api.md
    │   └── phase2-report.md
    ├── testConnection.js             # Phase 1 connection check
    ├── testMasterModelFactory.js     # Phase 1 master factory check
    ├── testModelFactory.js           # Phase 1 tenant factory check
    ├── testTenantConnection.js       # Phase 1 tenant isolation check
    └── testTenantService.js          # Phase 1 tenant service check
```

---

## 9. API Documentation

All `/api/tenant/*` routes require tenant resolution (`Host: <subdomain>.<domain>` in production, or `x-tenant-subdomain: <subdomain>` on `localhost` / `127.0.0.1` in development). See [authentication-api.md](backend/docs/authentication-api.md) for full details.

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | No | API health check |
| `POST` | `/api/tenant/auth/register` | No | Register user in resolved tenant DB |
| `POST` | `/api/tenant/auth/login` | No | Authenticate user and issue tenant-bound JWT |
| `GET` | `/api/tenant/auth/me` | Bearer JWT | Return live user profile, role/permissions, and tenant |
| `GET` | `/api/tenant/info` | Bearer JWT | Return resolved tenant `id`, `name`, and `subdomain` |

### Example: Register (`POST /api/tenant/auth/register`)
```bash
curl -X POST http://localhost:5000/api/tenant/auth/register \
  -H "Content-Type: application/json" \
  -H "x-tenant-subdomain: company-a" \
  -d '{"name":"Alice Admin","email":"alice@companya.com","password":"StrongPassword123!"}'
```
**Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "token": "<jwt-token>",
    "user": {
      "id": "665f...",
      "name": "Alice Admin",
      "email": "alice@companya.com",
      "role": "Admin"
    }
  }
}
```

### Example: Login (`POST /api/tenant/auth/login`)
```bash
curl -X POST http://localhost:5000/api/tenant/auth/login \
  -H "Content-Type: application/json" \
  -H "x-tenant-subdomain: company-a" \
  -d '{"email":"alice@companya.com","password":"StrongPassword123!"}'
```

### Example: Current User (`GET /api/tenant/auth/me`)
```bash
curl http://localhost:5000/api/tenant/auth/me \
  -H "Authorization: Bearer <jwt-token>" \
  -H "x-tenant-subdomain: company-a"
```

---

## 10. Installation & Local Setup

### Prerequisites
- **Node.js** v20+ (developed and verified on Node.js v24.15.0 / npm 11.12.1 on macOS)
- **MongoDB Atlas** cluster (with your current IP address whitelisted in Atlas Network Access)

### Setup
```bash
git clone https://github.com/aayush23apple-netizen/TenantOs.git
cd TenantOs/backend
npm install
```

---

## 11. Environment Variable Configuration

Create `backend/.env` (never commit `.env` to version control):

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/?retryWrites=true&w=majority
JWT_SECRET=<replace-with-a-long-random-secret>
JWT_EXPIRES_IN=1h
TENANT_BASE_DOMAIN=tenantos.com
CORS_ORIGINS=http://localhost:3000,http://localhost:5173
```

---

## 12. Running the Backend

From the `backend/` directory:

```bash
# Seed demo tenants (company-a, company-b) if not already seeded
node scripts/seedTenants.js

# Start the server
npm start

# Or start with auto-reload during development
npm run dev
```

---

## 13. Verification & Testing

From the `backend/` directory:

```bash
# 1. Run automated offline HTTP & security tests (13/13 tests via node --test)
npm test

# 2. Run consolidated Phase 1 verification against live MongoDB Atlas (7/7 checks)
node scripts/verifyPhase1.js

# 3. Run consolidated Phase 2 verification against live MongoDB Atlas
node scripts/verifyPhase2.js

# 4. Run database index verification standalone
node scripts/verifyIndexes.js
```

> Both `verifyPhase1.js` and `verifyPhase2.js` connect directly to MongoDB Atlas (`tenantos_master`, `tenant_company-a`, `tenant_company-b`) and clean up only their temporary test records.

---

## 14. Current Implementation Status

| Component | Status |
| :--- | :--- |
| Multi-tenant Master & Tenant DB architecture | **Completed & Verified** |
| Subdomain & `x-tenant-subdomain` tenant resolution | **Completed & Verified** |
| Tenant-scoped registration, `bcrypt` hashing & initial `Admin` lock | **Completed & Verified** |
| Login, tenant-bound JWT & `authMiddleware` (`403` cross-tenant guard) | **Completed & Verified** |
| Express 5 hardening (`helmet`, `cors`, rate limiting, NoSQL guard) | **Completed & Verified** |
| Automated security tests (`13/13`) & live Atlas verification | **Completed & Verified** |
| Role-based CRUD APIs (`Record` endpoints) & fine-grained RBAC | **Planned** |
| User invitation workflow (`Invitation` tokens & acceptance) | **Planned** |
| Usage tracking & Stripe metered billing | **Planned** |
| React frontend & tenant dashboards | **Planned** |

---

## 15. Upcoming Development Roadmap

- **Phase 3 — Tenant CRUD & RBAC Enforcement:** Permission-checked CRUD APIs for tenant `Record` resources and role management endpoints.
- **Phase 4 — Invitation Workflow:** Secure hashed invitation tokens, email invites, and tenant onboarding.
- **Phase 5 — Usage Metering & Billing:** `UsageRecord` aggregation and Stripe metered billing integration.
- **Phase 6 — Frontend Application:** React client in `frontend/` with tenant-aware routing and admin dashboards.

---

## 16. Future Screenshots

> *Placeholders for upcoming UI and dashboard phases:*
- `[Placeholder: Tenant Login & Registration View]`
- `[Placeholder: Tenant Admin Dashboard]`
- `[Placeholder: Multi-Tenant Role & User Management]`

---

## 17. Contribution & Development Notes

1. Keep `backend/.env` and `backend/node_modules/` out of Git (already configured in `.gitignore`).
2. Run `npm test` before proposing changes, and run `node scripts/verifyPhase1.js && node scripts/verifyPhase2.js` when modifying database schemas, indexes, or authentication flows.
3. Follow the existing CommonJS service/middleware/route separation.

---

## 18. License

No license has been selected for this repository yet. All rights are reserved by the repository owner until a `LICENSE` file is added.
