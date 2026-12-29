const mongoose = require("mongoose");
const connectDB = require("./config/database");
const getTenantDB = require("./services/connectionManager");

const testTenantConnection = async () => {
    try {
        await connectDB();

        const tenantA = getTenantDB("tenant_company-a");
        const tenantB = getTenantDB("tenant_company-b");

        console.log("\nTenant A Database:", tenantA.name);
        console.log("Tenant B Database:", tenantB.name);

        console.log(
            "Separate databases:",
            tenantA.name !== tenantB.name
        );

        console.log(
            "Shared MongoDB client:",
            tenantA.getClient() === tenantB.getClient()
        );

        try {
            getTenantDB("company-a");
            console.log("Invalid database rejection: FAILED");
        } catch (error) {
            console.log("Invalid database rejection: PASSED");
        }

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
};

testTenantConnection();
