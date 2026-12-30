const PERMISSIONS = {
    USERS_READ: "users:read",
    USERS_CREATE: "users:create",
    USERS_UPDATE: "users:update",
    USERS_DELETE: "users:delete",

    ROLES_READ: "roles:read",
    ROLES_CREATE: "roles:create",
    ROLES_UPDATE: "roles:update",
    ROLES_DELETE: "roles:delete",

    RECORDS_READ: "records:read",
    RECORDS_CREATE: "records:create",
    RECORDS_UPDATE: "records:update",
    RECORDS_DELETE: "records:delete"
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const DEFAULT_ROLES = {
    Admin: {
        description: "Full administrative access within the tenant",
        permissions: ALL_PERMISSIONS
    },

    Manager: {
        description: "Manage records and view users and roles",
        permissions: [
            PERMISSIONS.USERS_READ,
            PERMISSIONS.ROLES_READ,
            PERMISSIONS.RECORDS_READ,
            PERMISSIONS.RECORDS_CREATE,
            PERMISSIONS.RECORDS_UPDATE,
            PERMISSIONS.RECORDS_DELETE
        ]
    },

    Viewer: {
        description: "Read-only access to tenant information and records",
        permissions: [
            PERMISSIONS.USERS_READ,
            PERMISSIONS.ROLES_READ,
            PERMISSIONS.RECORDS_READ
        ]
    }
};

module.exports = {
    PERMISSIONS,
    ALL_PERMISSIONS,
    DEFAULT_ROLES
};
