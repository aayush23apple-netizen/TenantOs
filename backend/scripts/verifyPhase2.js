const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const connectDB = require("../config/database");
const getTenantDB = require("../services/connectionManager");
const getTenantModels = require("../services/modelFactory");
const app = require("../server");

const TEST_EMAIL_PREFIX = "phase2_verify_";
const makeEmail = (tag) => `${TEST_EMAIL_PREFIX}${tag}_${Date.now()}@tenantos-test.local`;

const request = async (baseUrl, path, { method = "GET", tenant, token, body } = {}) => {
    const headers = {};
    if (tenant) headers["x-tenant-subdomain"] = tenant;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json();
    return { status: res.status, data };
};

const cleanupTestUsers = async () => {
    const emailRegex = new RegExp(`^${TEST_EMAIL_PREFIX}`);
    for (const dbName of ["tenant_company-a", "tenant_company-b"]) {
        const db = getTenantDB(dbName);
        const { User } = getTenantModels(db);
        await User.deleteMany({ email: emailRegex });
    }
};

const main = async () => {
    let server;
    try {
        await connectDB();
        await cleanupTestUsers();

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();
        const baseUrl = `http://127.0.0.1:${port}`;

        const emailA1 = makeEmail("a1");
        const emailA2 = makeEmail("a2");
        const emailB1 = makeEmail("b1");

        // 1. Register Company A user
        const regA1 = await request(baseUrl, "/api/tenant/auth/register", {
            method: "POST",
            tenant: "company-a",
            body: { name: "Phase2 A1", email: emailA1, password: "Password123!" }
        });
        assert.equal(regA1.status, 201);
        assert.equal(regA1.data.data.user.password, undefined);
        assert.ok(["Admin", "Viewer"].includes(regA1.data.data.user.role));

        // Verify password hash in Company A DB and Admin/Viewer roles provisioned
        const dbA = getTenantDB("tenant_company-a");
        const modelsA = getTenantModels(dbA);
        const storedA1 = await modelsA.User.findOne({ email: emailA1 }).select("+password");
        assert.ok(storedA1);
        assert.notEqual(storedA1.password, "Password123!");
        assert.ok(await bcrypt.compare("Password123!", storedA1.password));

        const rolesA = await modelsA.Role.find({ name: { $in: ["Admin", "Viewer"] } });
        assert.equal(rolesA.length, 2);

        // 2. Duplicate registration rejected
        const dupA1 = await request(baseUrl, "/api/tenant/auth/register", {
            method: "POST",
            tenant: "company-a",
            body: { name: "Phase2 A1", email: emailA1, password: "Password123!" }
        });
        assert.equal(dupA1.status, 409);

        // 3. Second user in Company A receives Viewer
        const regA2 = await request(baseUrl, "/api/tenant/auth/register", {
            method: "POST",
            tenant: "company-a",
            body: { name: "Phase2 A2", email: emailA2, password: "Password123!", role: "Admin" }
        });
        assert.equal(regA2.status, 201);
        assert.equal(regA2.data.data.user.role, "Viewer");
        assert.equal(regA2.data.data.user.password, undefined);

        // 4. Register Company B user
        const regB1 = await request(baseUrl, "/api/tenant/auth/register", {
            method: "POST",
            tenant: "company-b",
            body: { name: "Phase2 B1", email: emailB1, password: "Password123!" }
        });
        assert.equal(regB1.status, 201);
        assert.equal(regB1.data.data.user.password, undefined);

        const dbB = getTenantDB("tenant_company-b");
        const modelsB = getTenantModels(dbB);
        const rolesB = await modelsB.Role.find({ name: { $in: ["Admin", "Viewer"] } });
        assert.equal(rolesB.length, 2);

        // 5. Login & /me
        const loginA1 = await request(baseUrl, "/api/tenant/auth/login", {
            method: "POST",
            tenant: "company-a",
            body: { email: emailA1, password: "Password123!" }
        });
        assert.equal(loginA1.status, 200);
        assert.equal(loginA1.data.data.user.password, undefined);

        const meA = await request(baseUrl, "/api/tenant/auth/me", {
            tenant: "company-a",
            token: loginA1.data.data.token
        });
        assert.equal(meA.status, 200);
        assert.equal(meA.data.data.tenant.subdomain, "company-a");

        // Snapshot counts before cross-tenant attacks
        const beforeCounts = {
            aUsers: await modelsA.User.countDocuments(),
            aRoles: await modelsA.Role.countDocuments(),
            bUsers: await modelsB.User.countDocuments(),
            bRoles: await modelsB.Role.countDocuments()
        };

        // 6. Cross-tenant 403 checks
        const aOnB = await request(baseUrl, "/api/tenant/auth/me", {
            tenant: "company-b",
            token: loginA1.data.data.token
        });
        assert.equal(aOnB.status, 403);

        const bOnA = await request(baseUrl, "/api/tenant/auth/me", {
            tenant: "company-a",
            token: regB1.data.data.token
        });
        assert.equal(bOnA.status, 403);

        // Confirm rejected requests did not modify either tenant database
        assert.equal(await modelsA.User.countDocuments(), beforeCounts.aUsers);
        assert.equal(await modelsA.Role.countDocuments(), beforeCounts.aRoles);
        assert.equal(await modelsB.User.countDocuments(), beforeCounts.bUsers);
        assert.equal(await modelsB.Role.countDocuments(), beforeCounts.bRoles);

        // 7. Invalid / expired token checks
        const badJwt = await request(baseUrl, "/api/tenant/auth/me", {
            tenant: "company-a",
            token: jwt.sign({ sub: "000", tenantId: "000" }, "wrong-secret")
        });
        assert.equal(badJwt.status, 401);

        console.log("PHASE 2 LIVE VERIFICATION: SUCCESS");
    } catch (error) {
        console.error("PHASE 2 LIVE VERIFICATION: FAILED -", error.message);
        process.exitCode = 1;
    } finally {
        await cleanupTestUsers().catch(() => {});
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await mongoose.disconnect().catch(() => {});
    }
};

main();
