const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    RoleError,
    listRoles,
    createRole,
    updateRole,
    deleteRole
} = require("../services/roleService");
const requirePermission = require("../middleware/requirePermission");

const ROLE_ID = "660000000000000000000001";
const SYSTEM_ROLE_ID = "660000000000000000000002";

const createTestModels = () => {
    const roles = [];
    const users = [];

    const Role = {
        async create(data) {
            const norm = (data.normalizedName || data.name || "").toLowerCase();
            if (
                roles.some(
                    (role) =>
                        role.name === data.name ||
                        (role.normalizedName || role.name || "").toLowerCase() === norm
                )
            ) {
                const error = new Error("Duplicate role");
                error.code = 11000;
                throw error;
            }

            const role = {
                _id: `6600000000000000000000${String(roles.length + 1).padStart(2, "0")}`,
                normalizedName: norm,
                ...data,
                async save() {
                    const currentNorm = (this.normalizedName || this.name || "").toLowerCase();
                    if (
                        roles.some(
                            (r) =>
                                r._id !== this._id &&
                                (r.name === this.name ||
                                    (r.normalizedName || r.name || "").toLowerCase() === currentNorm)
                        )
                    ) {
                        const error = new Error("Duplicate role");
                        error.code = 11000;
                        throw error;
                    }
                    return this;
                },
                async deleteOne() {
                    const index = roles.findIndex(
                        (item) => item._id === this._id
                    );
                    if (index !== -1) roles.splice(index, 1);
                }
            };

            roles.push(role);
            return role;
        },

        find() {
            return {
                select() {
                    return {
                        async sort() {
                            return [...roles].sort((a, b) =>
                                a.name.localeCompare(b.name)
                            );
                        }
                    };
                }
            };
        },

        async findOne(filter) {
            if (Array.isArray(filter?.$or)) {
                return roles.find((role) =>
                    filter.$or.some((cond) => {
                        if (cond.normalizedName !== undefined) {
                            const norm = (role.normalizedName || role.name || "").toLowerCase();
                            return norm === cond.normalizedName;
                        }
                        if (cond.name instanceof RegExp) {
                            return cond.name.test(role.name);
                        }
                        return role.name === cond.name;
                    })
                ) || null;
            }
            if (filter?.name instanceof RegExp) {
                return roles.find((role) => filter.name.test(role.name)) || null;
            }
            return roles.find((role) => role.name === filter?.name) || null;
        },

        async findById(id) {
            return roles.find(
                (role) => role._id.toString() === id.toString()
            ) || null;
        }
    };

    const User = {
        async findOne(filter) {
            return users.find(
                (user) => user.roleId.toString() === filter.roleId.toString()
            ) || null;
        }
    };

    return {
        models: { Role, User },
        roles,
        users
    };
};

describe("Phase 3 - Role Service Tests", () => {
    it("creates a custom role with valid permissions", async () => {
        const { models, roles } = createTestModels();

        const role = await createRole({
            models,
            name: "Analyst",
            permissions: ["users:read", "records:read"],
            description: "Read-only analyst access"
        });

        assert.equal(role.name, "Analyst");
        assert.equal(role.isSystem, false);
        assert.equal(roles.length, 1);
    });

    it("rejects reserved system role names", async () => {
        const { models } = createTestModels();

        await assert.rejects(
            createRole({ models, name: "Admin" }),
            (error) =>
                error instanceof RoleError &&
                error.message === "This role name is reserved"
        );
    });

    it("rejects unknown permissions", async () => {
        const { models } = createTestModels();

        await assert.rejects(
            createRole({
                models,
                name: "Analyst",
                permissions: ["users:read", "system:takeover"]
            }),
            RoleError
        );
    });

    it("rejects duplicate permissions", async () => {
        const { models } = createTestModels();

        await assert.rejects(
            createRole({
                models,
                name: "Analyst",
                permissions: ["users:read", "users:read"]
            }),
            RoleError
        );
    });

    it("rejects duplicate role names with HTTP status 409", async () => {
        const { models } = createTestModels();

        await createRole({ models, name: "Analyst" });

        await assert.rejects(
            createRole({ models, name: "Analyst" }),
            (error) => error.statusCode === 409
        );
    });

    it("lists roles alphabetically", async () => {
        const { models } = createTestModels();

        await createRole({ models, name: "Viewer Plus" });
        await createRole({ models, name: "Analyst" });

        const result = await listRoles({ models });

        assert.deepEqual(
            result.map((role) => role.name),
            ["Analyst", "Viewer Plus"]
        );
    });

    it("updates a custom role", async () => {
        const { models } = createTestModels();

        const role = await createRole({
            models,
            name: "Analyst"
        });

        const updated = await updateRole({
            models,
            roleId: role._id,
            updates: {
                name: "Senior Analyst",
                permissions: ["users:read"]
            }
        });

        assert.equal(updated.name, "Senior Analyst");
        assert.deepEqual(updated.permissions, ["users:read"]);
    });

    it("prevents modification of system roles", async () => {
        const { models, roles } = createTestModels();

        roles.push({
            _id: SYSTEM_ROLE_ID,
            name: "Admin",
            permissions: ["users:read"],
            isSystem: true
        });

        await assert.rejects(
            updateRole({
                models,
                roleId: SYSTEM_ROLE_ID,
                updates: { name: "Super Admin" }
            }),
            (error) => error.statusCode === 403
        );
    });

    it("prevents deletion of system roles", async () => {
        const { models, roles } = createTestModels();

        roles.push({
            _id: SYSTEM_ROLE_ID,
            name: "Admin",
            isSystem: true
        });

        await assert.rejects(
            deleteRole({ models, roleId: SYSTEM_ROLE_ID }),
            (error) => error.statusCode === 403
        );
    });

    it("prevents deletion of a role assigned to a user", async () => {
        const { models, users } = createTestModels();

        const role = await createRole({
            models,
            name: "Analyst"
        });

        users.push({ roleId: role._id });

        await assert.rejects(
            deleteRole({ models, roleId: role._id }),
            (error) => error.statusCode === 409
        );
    });

    it("deletes an unassigned custom role", async () => {
        const { models, roles } = createTestModels();

        const role = await createRole({
            models,
            name: "Temporary Role"
        });

        const deleted = await deleteRole({
            models,
            roleId: role._id
        });

        assert.equal(deleted.name, "Temporary Role");
        assert.equal(roles.length, 0);
    });

    it("rejects case-insensitive duplicate role names on create and update", async () => {
        const { models } = createTestModels();

        await createRole({ models, name: "Analyst" });

        await assert.rejects(
            createRole({ models, name: "aNaLySt" }),
            (error) => error instanceof RoleError && error.statusCode === 409
        );

        const second = await createRole({ models, name: "Auditor" });
        await assert.rejects(
            updateRole({
                models,
                roleId: second._id,
                updates: { name: "analyst" }
            }),
            (error) => error instanceof RoleError && error.statusCode === 409
        );
    });

    it("rejects empty/malformed updates, invalid roleId, and missing roleId", async () => {
        const { models } = createTestModels();
        const role = await createRole({ models, name: "Analyst" });

        await assert.rejects(
            updateRole({ models, roleId: "invalid-id", updates: { name: "QA" } }),
            (error) => error instanceof RoleError && error.statusCode === 400
        );

        await assert.rejects(
            updateRole({ models, roleId: role._id, updates: {} }),
            (error) => error instanceof RoleError && error.statusCode === 400
        );

        await assert.rejects(
            updateRole({ models, roleId: role._id, updates: { isSystem: true } }),
            (error) => error instanceof RoleError && error.statusCode === 400
        );

        await assert.rejects(
            updateRole({ models, roleId: SYSTEM_ROLE_ID, updates: { name: "QA" } }),
            (error) => error instanceof RoleError && error.statusCode === 404
        );
    });

    it("enforces case-insensitive uniqueness under concurrent createRole calls", async () => {
        const { models } = createTestModels();
        // Simulate findOne returning null for both before either insert commits.
        const originalFindOne = models.Role.findOne;
        models.Role.findOne = async () => null;

        const results = await Promise.allSettled([
            createRole({ models, name: "Auditor" }),
            createRole({ models, name: "auditor" })
        ]);

        models.Role.findOne = originalFindOne;

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");
        assert.equal(fulfilled.length, 1);
        assert.equal(rejected.length, 1);
        assert.equal(rejected[0].reason.statusCode, 409);
    });
});

describe("Phase 3 - requirePermission Middleware Tests", () => {
    const createMockRes = () => {
        const res = {
            statusCode: 200,
            body: null,
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(payload) {
                this.body = payload;
                return this;
            }
        };
        return res;
    };

    it("returns 401 when req.user is missing", () => {
        const res = createMockRes();
        let nextCalled = false;
        requirePermission("roles:read")({}, res, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 401);
    });

    it("returns 500 when middleware is misconfigured with empty/invalid permissions", () => {
        const res = createMockRes();
        let nextCalled = false;
        requirePermission()({ user: { permissions: ["*"] } }, res, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 500);
    });

    it("returns 403 on insufficient permissions and calls next() on wildcard or exact match", () => {
        const resDenied = createMockRes();
        let deniedNext = false;
        requirePermission("roles:delete")({ user: { permissions: ["roles:read"] } }, resDenied, () => {
            deniedNext = true;
        });
        assert.equal(deniedNext, false);
        assert.equal(resDenied.statusCode, 403);

        const resWildcard = createMockRes();
        let wildcardNext = false;
        requirePermission("roles:delete")({ user: { permissions: ["*"] } }, resWildcard, () => {
            wildcardNext = true;
        });
        assert.equal(wildcardNext, true);
    });
});
