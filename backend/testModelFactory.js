const mongoose = require("mongoose");
const connectDB = require("./config/database");
const getTenantDB = require("./services/connectionManager");
const getTenantModels = require("./services/modelFactory");

const testModelFactory = async () => {
    try {
        await connectDB();

        const tenantA = getTenantDB("tenant_abc");
        const tenantB = getTenantDB("tenant_xyz");

        const modelsA = getTenantModels(tenantA);
        const modelsB = getTenantModels(tenantB);

        console.log("\nTenant A User DB:", modelsA.User.db.name);
        console.log("Tenant B User DB:", modelsB.User.db.name);

        console.log(
            "Different User models:",
            modelsA.User !== modelsB.User
        );

        console.log(
            "Model reuse:",
            modelsA.User === getTenantModels(tenantA).User
        );

        await mongoose.disconnect();

    } catch (error) {
        console.error("Test failed:", error.message);
        await mongoose.disconnect();
        process.exitCode = 1;
    }
};

testModelFactory();