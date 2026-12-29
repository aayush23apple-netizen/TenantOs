# TenantOS – Database Design Document

**Project:** TenantOS – Multi-Tenant SaaS Platform
**Owner:** Individual implementation
**Status:** Development draft – Phase 1

---

## 1. Database Architecture

TenantOS follows a Database-per-Tenant architecture.

The system contains:

1. Master Database – stores central tenant information and usage records.
2. Tenant Database – each registered company receives its own database.

Current databases:

- tenantos_master
- tenant_company-a
- tenant_company-b

Each tenant database stores only that company's application data.

## 2. Master Database Collections

### 2.1 Tenant

Purpose: Stores tenant registration and database-mapping information.

| Field | Type | Purpose |
|---|---|---|
| name | String | Company name |
| subdomain | String | Unique tenant subdomain |
| databaseName | String | Tenant database name |
| status | String | active / inactive |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Unique index on subdomain.
- Unique index on databaseName.

### 2.2 UsageRecord

Purpose: Stores usage information for billing and monitoring.

| Field | Type | Purpose |
|---|---|---|
| tenantId | ObjectId | Associated tenant |
| resource | String | api_requests / storage / users |
| quantity | Number | Usage quantity |
| recordedAt | Date | Usage recording time |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Compound index on tenantId and recordedAt.
- Index on resource.

## 3. Tenant Database Collections

Every tenant database contains its own independent collections.

### 3.1 User

Purpose: Stores users belonging to a company.

| Field | Type | Purpose |
|---|---|---|
| name | String | User's name |
| email | String | User email |
| password | String | Password hash (must be hashed before storage) |
| roleId | ObjectId | Associated role |
| isTenantAdmin | Boolean | Marks the single initial tenant administrator |
| isActive | Boolean | Account status |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Unique index on email within each tenant database.
- Index on roleId.
- Unique partial index on `isTenantAdmin` (`partialFilterExpression: { isTenantAdmin: true }`) to guarantee at most one initial tenant administrator per tenant.

### 3.2 Role

Purpose: Defines roles and permissions within a tenant.

| Field | Type | Purpose |
|---|---|---|
| name | String | Role name |
| permissions | Array of Strings | Permission identifiers |
| description | String | Role description |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Unique index on name.

### 3.3 Invitation

Purpose: Stores invitations sent to users.

| Field | Type | Purpose |
|---|---|---|
| email | String | Invited user's email |
| roleId | ObjectId | Assigned role |
| token | String | Invitation token |
| status | String | pending / accepted / expired |
| expiresAt | Date | Invitation expiry |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Unique index on token.
- Index on email and status.
- Index on expiresAt.

Security requirement: Store a securely hashed invitation token in production.

### 3.4 Record

Purpose: Stores tenant-specific application records.

| Field | Type | Purpose |
|---|---|---|
| title | String | Record title |
| description | String | Record description |
| createdBy | ObjectId | User who created the record |
| status | String | active / archived |
| createdAt | Date | Creation timestamp |
| updatedAt | Date | Last update timestamp |

Indexes:
- Index on createdBy.
- Index on status.

## 4. Relationships

Within each tenant database:

- User.roleId references Role._id.
- Invitation.roleId references Role._id.
- Record.createdBy references User._id.

Within the Master Database:

- UsageRecord.tenantId references Tenant._id.

These are logical references. MongoDB does not automatically enforce foreign-key constraints.

## 5. Tenant Database Connection Strategy

The application uses Mongoose's useDb() method with useCache enabled.

1. Tenant subdomain is extracted from the request.
2. The master database is queried for the registered tenant.
3. The tenant's stored databaseName is used to select its database.
4. Tenant connections are reused through Mongoose connection caching.
5. Tenant models are registered on their respective tenant connections.
6. Tenant-specific operations use the database attached to the request.

## 6. Data Isolation and Security Rules

1. Tenant identity must come from trusted server-side tenant resolution.
2. Clients must never select their own database name or tenant database.
3. Tenant APIs must use the database attached to the authenticated request.
4. Users must never access another tenant's data.
5. Tenant status must be checked before allowing access.
6. Request bodies and identifiers must be validated.
7. Database errors must not expose connection strings or sensitive details.
8. Authentication and permission checks must be enforced by middleware.

## 7. Development and Seeding

The seed script is located at:

`scripts/seedTenants.js`

It creates the Company A and Company B demo tenant records in the master database. It uses an upsert operation to avoid duplicate records and does not overwrite existing tenant details.

## 8. Implementation Status

| Component | Status |
|---|---|
| Master database connection | Implemented |
| Tenant and UsageRecord schemas | Implemented |
| User, Role, Invitation and Record schemas | Implemented |
| Tenant registration and lookup | Implemented |
| Tenant database connection reuse | Implemented |
| Dynamic tenant resolution | Implemented |
| Master database database-name mapping | Implemented |
| Demo tenant seed script | Implemented |
| Actual database index verification | Verified – 7/7 Phase 1 checks passed |
| Authentication and JWT | Implemented (Phase 2) |
| Advanced RBAC | Pending |
| Tenant CRUD APIs | Pending |
| Usage tracking and Stripe billing | Pending |

## 9. Phase 2 Authentication & Security Architecture

- **Password Security:** `bcryptjs` with work factor `12`, `password` field marked `select: false` with a `toJSON` transform that strips `password` and `__v`.
- **Idempotent Role Provisioning:** `Admin` (`["*"]`) and `Viewer` (`["records:read", "users:read"]`) roles are upserted idempotently with a unique index on `Role.name`.
- **Race-Safe Initial Admin:** The first user in a tenant receives `Admin` (`isTenantAdmin: true`); concurrent first-user races fall back to `Viewer` on duplicate partial index violation (`11000`).
- **Tenant-Bound JWTs:** Signed with `JWT_SECRET`, `sub` (user ID), `tenantId`, `iss: "tenantos-api"`, `aud: "tenantos-client"`, and `1h` expiration.
- **Cross-Tenant Enforcement:** `authMiddleware` verifies that `decoded.tenantId === req.tenant._id.toString()` (returning `403` on mismatch) and reloads the user's active status and current role/permissions from the tenant DB.
- **HTTP & Payload Hardening:** `helmet`, restricted `cors`, `express.json({ limit: "100kb" })`, Express 5-compatible NoSQL injection key rejection, global + auth-specific rate limiting, and sanitized central error handling.

## 10. Future Work

- Dynamic role and permission management.
- Tenant-specific CRUD operations.
- Invitation workflow and token security.
- Usage tracking and Stripe metered billing.
- Automated backup scheduling.

**Document status:** Phase 1 database architecture and Phase 2 authentication & security implemented. Local automated security tests (13/13) pass; live MongoDB Atlas checks require whitelisting the current IP in Atlas.
