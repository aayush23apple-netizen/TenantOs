const mongoose = require("mongoose");
const connectDB = require("./config/database");

const {
    registerTenant,
    findTenantBySubdomain
} = require("./services/tenantService");

const testTenantService = async () => {
    let testSubdomain;

    try {
        await connectDB();

        // Generate a unique test subdomain
        testSubdomain = `test-${Date.now()}`;

        // 1. Register tenant
        const tenant = await registerTenant({
            name: "Test Company",
            subdomain: testSubdomain
        });

        console.log("\nTenant Registration: PASSED");
        console.log("Tenant Name:", tenant.name);
        console.log("Subdomain:", tenant.subdomain);
        console.log("Database:", tenant.databaseName);

        // 2. Find tenant
        const foundTenant = await findTenantBySubdomain(testSubdomain);

        console.log(
            "Tenant Lookup:",
            foundTenant ? "PASSED" : "FAILED"
        );

        // 3. Check duplicate prevention
        try {
            await registerTenant({
                name: "Duplicate Company",
                subdomain: testSubdomain
            });

            console.log("Duplicate Prevention: FAILED");

        } catch (error) {
            console.log(
                "Duplicate Prevention:",
                error.message === "Subdomain already registered"
                    ? "PASSED"
                    : `FAILED - ${error.message}`
            );
        }

        // Remove the temporary test tenant
        await mongoose.connection.collection("tenants").deleteOne({
            _id: tenant._id
        });

        console.log("Test Data Cleanup: Completed");

    } catch (error) {
        console.error("\nTest failed:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

testTenantService();