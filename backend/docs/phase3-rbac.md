# TenantOS — Phase 3: Role-Based Access Control (RBAC)

## 1. Role Architecture

Roles are stored per tenant inside each tenant's MongoDB database (`tenant_<subdomain>.roles`).

- **Schema (`backend/models/Role.js`):**
  - `name`: String (`2–50` chars, required, trimmed, unique via `role_name_unique`)
  - `normalizedName`: String (required, lowercase, trimmed; populated automatically via `pre("validate")` to enforce case-insensitive role-name uniqueness via the `role_normalized_name_unique` partial unique MongoDB index where `normalizedName` is a string)
  - `permissions`: `[String]` (validated against `ALL_PERMISSIONS`)
  - `description`: String (optional, max `200` chars)
  - `isSystem`: Boolean (`default: false`; `true` for provisioned default roles)
- **System-Role Provisioning (`backend/services/authService.js`):**
  - `provisionDefaultRoles(Role)` idempotently upserts `Admin`, `Manager`, and `Viewer` with `isSystem: true` and syncs their default permissions/descriptions.
  - The first registered user in a tenant receives `Admin` (`isTenantAdmin: true`); subsequent public registrations receive `Viewer`.

---

## 2. Permission Structure & Default Roles

Defined in `backend/config/permissions.js`:

| Category | Permissions |
| :--- | :--- |
| **Users** | `users:read`, `users:create`, `users:update`, `users:delete` |
| **Roles** | `roles:read`, `roles:create`, `roles:update`, `roles:delete` |
| **Records** | `records:read`, `records:create`, `records:update`, `records:delete` |

### Default Role Permissions
- **Admin** (`isSystem: true`): All 12 permissions (`ALL_PERMISSIONS`).
- **Manager** (`isSystem: true`): `users:read`, `roles:read`, `records:read`, `records:create`, `records:update`, `records:delete`.
- **Viewer** (`isSystem: true`): `users:read`, `roles:read`, `records:read`.

---

## 3. Authorization Flow

1. `tenantResolver` resolves the tenant from the hostname or `x-tenant-subdomain` and attaches `req.tenant`, `req.db`, and `req.models`.
2. `authenticate` (`backend/middleware/authMiddleware.js`) verifies the Bearer JWT (`sub`, `tenantId`, `iss`, `aud`, `exp`), enforces `decoded.tenantId === req.tenant._id.toString()` (`403` on mismatch), verifies `user.isActive`, and loads the user's **current** `Role` and `permissions` from the tenant database into `req.user`.
3. `requirePermission(...requiredPermissions)` (`backend/middleware/requirePermission.js`) checks `req.user` (`401` if missing) and verifies all required permissions (or `"*"`) are present (`403` if insufficient).

---

## 4. Role Management API Endpoints

Base path: `/api/tenant/roles` (all endpoints require `Authorization: Bearer <jwt>` and tenant resolution).

| Method | Endpoint | Required Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tenant/roles` | `roles:read` | List all roles in the tenant (alphabetical) |
| `POST` | `/api/tenant/roles` | `roles:create` | Create a custom role (`isSystem: false`) |
| `PATCH` | `/api/tenant/roles/:roleId` | `roles:update` | Update custom role `name`, `permissions`, or `description` |
| `DELETE` | `/api/tenant/roles/:roleId` | `roles:delete` | Delete an unassigned custom role |

---

## 5. Security Restrictions

- **Reserved Names:** `admin`, `manager`, and `viewer` (case-insensitive) cannot be used for custom roles.
- **Case-Insensitive Uniqueness:** Custom role names are checked case-insensitively on both create and update (`409 Conflict` on duplicate).
- **System-Role Protection:** Roles with `isSystem: true` cannot be modified or deleted (`403 Forbidden`).
- **Assigned-Role Protection:** Custom roles currently referenced by any user's `roleId` cannot be deleted (`409 Conflict`).
- **Strict Payload Validation:** Unknown/empty update fields, unknown permissions, duplicate permissions, invalid `roleId` formats, and non-object JSON bodies are rejected (`400 Bad Request`).
- **Tenant Isolation:** Cross-tenant JWTs are rejected with `403 Forbidden`, and role queries are scoped strictly to `req.models` for the resolved tenant.

### Known Limitations
- `deleteRole` checks `User.findOne({ roleId })` before `role.deleteOne()` without a multi-document transaction, so a narrow concurrent assignment/deletion race is theoretically possible.

---

## 6. Running Tests & Checks

From `backend/`:

```bash
# Run all Phase 2 & Phase 3 automated tests (34 tests)
npm test

# Syntax & diff hygiene checks
git diff --check
node --check config/permissions.js middleware/requirePermission.js models/Role.js services/authService.js services/roleService.js routes/roleRoutes.js server.js
```
