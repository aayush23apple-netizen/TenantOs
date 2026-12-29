const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret-key-32-chars-min";

const tenantService = require("../services/tenantService");
const connectionManagerPath = require.resolve("../services/connectionManager");
const modelFactoryPath = require.resolve("../services/modelFactory");

const createObjectId = () => crypto.randomBytes(12).toString("hex");

const createInMemoryTenantStore = () => {
    const databases = new Map();

    const getDbState = (dbName) => {
        if (!databases.has(dbName)) {
            databases.set(dbName, {
                users: [],
                roles: []
            });
        }
        return databases.get(dbName);
    };

    const makeRoleModel = (state) => ({
        async updateOne(filter, update, options = {}) {
            const existing = state.roles.find((r) => r.name === filter.name);
            if (!existing && options.upsert) {
                const doc = {
                    _id: createObjectId(),
                    ...(update.$setOnInsert || {})
                };
                state.roles.push(doc);
                return { upsertedCount: 1 };
            }
            return { upsertedCount: 0 };
        },
        async findOne(filter) {
            return state.roles.find((r) => r.name === filter.name) || null;
        },
        async findById(id) {
            return state.roles.find((r) => r._id.toString() === id.toString()) || null;
        }
    });

    const makeUserModel = (state) => {
        const sanitizeUser = (doc, includePassword = false) => {
            if (!doc) return null;
            const clone = { ...doc };
            if (!includePassword) {
                delete clone.password;
            }
            return clone;
        };

        return {
            async countDocuments() {
                return state.users.length;
            },
            findOne(filter) {
                let includePassword = false;
                const exec = async () => {
                    const found = state.users.find((u) => u.email === filter.email);
                    return sanitizeUser(found, includePassword);
                };
                return {
                    select(fields) {
                        if (typeof fields === "string" && fields.includes("+password")) {
                            includePassword = true;
                        }
                        return exec();
                    },
                    then(resolve, reject) {
                        return exec().then(resolve, reject);
                    }
                };
            },
            async findById(id) {
                const found = state.users.find((u) => u._id.toString() === id.toString());
                return sanitizeUser(found, false);
            },
            async create(data) {
                if (state.users.some((u) => u.email === data.email)) {
                    const err = new Error("Duplicate email");
                    err.code = 11000;
                    err.keyPattern = { email: 1 };
                    throw err;
                }
                if (data.isTenantAdmin && state.users.some((u) => u.isTenantAdmin)) {
                    const err = new Error("Duplicate isTenantAdmin");
                    err.code = 11000;
                    err.keyPattern = { isTenantAdmin: 1 };
                    throw err;
                }
                const doc = {
                    _id: createObjectId(),
                    isActive: true,
                    isTenantAdmin: false,
                    ...data
                };
                state.users.push(doc);
                return sanitizeUser(doc, false);
            }
        };
    };

    return {
        databases,
        reset() {
            databases.clear();
        },
        getDb(dbName) {
            return { name: dbName };
        },
        getModels(db) {
            const state = getDbState(db.name);
            return {
                User: makeUserModel(state),
                Role: makeRoleModel(state)
            };
        }
    };
};

const store = createInMemoryTenantStore();

const tenants = {
    "company-a": {
        _id: "660000000000000000000001",
        name: "Company A",
        subdomain: "company-a",
        databaseName: "tenant_company-a",
        status: "active"
    },
    "company-b": {
        _id: "660000000000000000000002",
        name: "Company B",
        subdomain: "company-b",
        databaseName: "tenant_company-b",
        status: "active"
    },
    "inactive-co": {
        _id: "660000000000000000000003",
        name: "Inactive Co",
        subdomain: "inactive-co",
        databaseName: "tenant_inactive-co",
        status: "inactive"
    }
};

// Stub master tenant lookup and tenant DB/model factories before loading server.
tenantService.findTenantBySubdomain = async (subdomain) => tenants[subdomain] || null;
require.cache[connectionManagerPath] = {
    id: connectionManagerPath,
    filename: connectionManagerPath,
    loaded: true,
    exports: (dbName) => store.getDb(dbName)
};
require.cache[modelFactoryPath] = {
    id: modelFactoryPath,
    filename: modelFactoryPath,
    loaded: true,
    exports: (db) => store.getModels(db)
};

const app = require("../server");

let server;
let baseUrl;

const request = async (path, { method = "GET", tenant, token, body, rawBody, headers = {} } = {}) => {
    const reqHeaders = { ...headers };
    if (tenant) reqHeaders["x-tenant-subdomain"] = tenant;
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (body !== undefined || rawBody !== undefined) {
        reqHeaders["Content-Type"] = "application/json";
    }

    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: reqHeaders,
        body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json();
    return { status: res.status, headers: res.headers, data };
};

describe("Phase 2 Authentication & Multi-Tenant Security Suite", () => {
    before(async () => {
        await new Promise((resolve) => {
            server = http.createServer(app);
            server.listen(0, "127.0.0.1", () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    beforeEach(() => {
        store.reset();
    });

    describe("A. Registration Tests", () => {
        it("registers the first Company A user as Admin with a bcrypt hash and no plaintext password", async () => {
            const res = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: {
                    name: "Alice Admin",
                    email: "Alice@CompanyA.com",
                    password: "StrongPassword123!"
                }
            });

            assert.equal(res.status, 201);
            assert.equal(res.data.success, true);
            assert.equal(res.data.data.user.role, "Admin");
            assert.equal(res.data.data.user.email, "alice@companya.com");
            assert.equal(res.data.data.user.password, undefined);
            assert.ok(res.data.data.token);

            const dbUsers = store.databases.get("tenant_company-a").users;
            assert.equal(dbUsers.length, 1);
            assert.equal(dbUsers[0].isTenantAdmin, true);
            assert.notEqual(dbUsers[0].password, "StrongPassword123!");
            assert.ok(await bcrypt.compare("StrongPassword123!", dbUsers[0].password));
        });

        it("registers the second Company A user as Viewer and prevents duplicate email", async () => {
            await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Alice", email: "alice@companya.com", password: "Password123!" }
            });

            const second = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Bob", email: "bob@companya.com", password: "Password123!" }
            });

            assert.equal(second.status, 201);
            assert.equal(second.data.data.user.role, "Viewer");

            const duplicate = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Alice 2", email: "ALICE@companya.com", password: "Password123!" }
            });

            assert.equal(duplicate.status, 409);
            assert.equal(duplicate.data.success, false);
        });

        it("rejects invalid email and password inputs", async () => {
            const badEmail = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Bad", email: "not-an-email", password: "Password123!" }
            });
            assert.equal(badEmail.status, 400);

            const shortPass = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Bad", email: "valid@companya.com", password: "short" }
            });
            assert.equal(shortPass.status, 400);

            const longPass = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Bad", email: "valid@companya.com", password: "a".repeat(73) }
            });
            assert.equal(longPass.status, 400);
        });

        it("ignores client-supplied role, isTenantAdmin, tenantId, and databaseName", async () => {
            await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "First", email: "first@companya.com", password: "Password123!" }
            });

            const escalated = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: {
                    name: "Attacker",
                    email: "attacker@companya.com",
                    password: "Password123!",
                    role: "Admin",
                    isTenantAdmin: true,
                    tenantId: tenants["company-b"]._id,
                    databaseName: "tenant_company-b"
                }
            });

            assert.equal(escalated.status, 201);
            assert.equal(escalated.data.data.user.role, "Viewer");
            assert.equal(store.databases.get("tenant_company-b"), undefined);
        });

        it("handles simultaneous initial registrations so only one Admin is created", async () => {
            const [r1, r2] = await Promise.all([
                request("/api/tenant/auth/register", {
                    method: "POST",
                    tenant: "company-a",
                    body: { name: "User 1", email: "u1@companya.com", password: "Password123!" }
                }),
                request("/api/tenant/auth/register", {
                    method: "POST",
                    tenant: "company-a",
                    body: { name: "User 2", email: "u2@companya.com", password: "Password123!" }
                })
            ]);

            assert.equal(r1.status, 201);
            assert.equal(r2.status, 201);
            const roles = [r1.data.data.user.role, r2.data.data.user.role].sort();
            assert.deepEqual(roles, ["Admin", "Viewer"]);
        });

        it("isolates Company B registration strictly to Company B database", async () => {
            const res = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-b",
                body: { name: "Bella", email: "bella@companyb.com", password: "Password123!" }
            });

            assert.equal(res.status, 201);
            assert.equal(res.data.data.user.role, "Admin");
            assert.equal(store.databases.get("tenant_company-a"), undefined);
            assert.equal(store.databases.get("tenant_company-b").users.length, 1);
        });
    });

    describe("B. Login Tests", () => {
        beforeEach(async () => {
            await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Alice", email: "alice@companya.com", password: "Password123!" }
            });
        });

        it("logs in with valid credentials and omits password", async () => {
            const res = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: "ALICE@companya.com", password: "Password123!" }
            });

            assert.equal(res.status, 200);
            assert.ok(res.data.data.token);
            assert.equal(res.data.data.user.password, undefined);
            assert.equal(res.data.data.user.role, "Admin");
        });

        it("returns generic 401 for wrong password, unknown email, and inactive user", async () => {
            const wrongPass = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: "alice@companya.com", password: "WrongPassword!" }
            });
            const unknownEmail = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: "nobody@companya.com", password: "Password123!" }
            });

            assert.equal(wrongPass.status, 401);
            assert.equal(unknownEmail.status, 401);
            assert.equal(wrongPass.data.message, unknownEmail.data.message);

            store.databases.get("tenant_company-a").users[0].isActive = false;
            const inactive = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: "alice@companya.com", password: "Password123!" }
            });
            assert.equal(inactive.status, 401);
        });

        it("returns 400 when credentials are missing", async () => {
            const res = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: "alice@companya.com" }
            });
            assert.equal(res.status, 400);
        });
    });

    describe("C. JWT & Protected /me Tests", () => {
        let tokenA;
        let userAId;

        beforeEach(async () => {
            const reg = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Alice", email: "alice@companya.com", password: "Password123!" }
            });
            tokenA = reg.data.data.token;
            userAId = reg.data.data.user.id;
        });

        it("allows valid JWT to access /api/tenant/auth/me with live DB role", async () => {
            const res = await request("/api/tenant/auth/me", {
                tenant: "company-a",
                token: tokenA
            });

            assert.equal(res.status, 200);
            assert.equal(res.data.data.user.email, "alice@companya.com");
            assert.equal(res.data.data.user.role, "Admin");
            assert.deepEqual(res.data.data.user.permissions, ["*"]);
            assert.equal(res.data.data.tenant.subdomain, "company-a");
        });

        it("rejects missing, invalid, expired, and tampered JWTs with 401", async () => {
            const missing = await request("/api/tenant/auth/me", { tenant: "company-a" });
            assert.equal(missing.status, 401);

            const invalid = await request("/api/tenant/auth/me", {
                tenant: "company-a",
                token: "not.a.valid.jwt"
            });
            assert.equal(invalid.status, 401);

            const expiredToken = jwt.sign(
                { sub: userAId, tenantId: tenants["company-a"]._id },
                process.env.JWT_SECRET,
                { expiresIn: -10, issuer: "tenantos-api", audience: "tenantos-client" }
            );
            const expired = await request("/api/tenant/auth/me", {
                tenant: "company-a",
                token: expiredToken
            });
            assert.equal(expired.status, 401);

            const parts = tokenA.split(".");
            const tamperedToken = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -4)}XXXX`;
            const tampered = await request("/api/tenant/auth/me", {
                tenant: "company-a",
                token: tamperedToken
            });
            assert.equal(tampered.status, 401);
        });
    });

    describe("D. Cross-Tenant Security & Hardening Tests", () => {
        it("blocks Company A JWT on Company B (403) and Company B JWT on Company A (403)", async () => {
            const regA = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-a",
                body: { name: "Alice", email: "alice@companya.com", password: "Password123!" }
            });
            const regB = await request("/api/tenant/auth/register", {
                method: "POST",
                tenant: "company-b",
                body: { name: "Bella", email: "bella@companyb.com", password: "Password123!" }
            });

            const tokenA = regA.data.data.token;
            const tokenB = regB.data.data.token;

            const aOnB = await request("/api/tenant/auth/me", {
                tenant: "company-b",
                token: tokenA
            });
            assert.equal(aOnB.status, 403);
            assert.match(aOnB.data.message, /tenant mismatch/i);

            const bOnA = await request("/api/tenant/auth/me", {
                tenant: "company-a",
                token: tokenB
            });
            assert.equal(bOnA.status, 403);

            // Verify both databases remain untouched.
            assert.equal(store.databases.get("tenant_company-a").users.length, 1);
            assert.equal(store.databases.get("tenant_company-b").users.length, 1);
        });

        it("blocks NoSQL injection payloads, malformed JSON, and exposes Helmet headers", async () => {
            const nosql = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                body: { email: { $gt: "" }, password: "Password123!" }
            });
            assert.equal(nosql.status, 400);

            const malformed = await request("/api/tenant/auth/login", {
                method: "POST",
                tenant: "company-a",
                rawBody: "{bad-json"
            });
            assert.equal(malformed.status, 400);
            assert.equal(malformed.headers.get("x-powered-by"), null);
            assert.ok(malformed.headers.get("x-content-type-options"));
        });
    });
});
