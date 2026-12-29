const mongoose = require("mongoose");
const connectDB = require("./config/database");
const getMasterModels = require("./services/masterModelFactory");

const testMasterModelFactory = async () => {
    try {
        await connectDB();

        const masterDB = mongoose.connection;
        const masterModels = getMasterModels(masterDB);

        console.log("\nMaster Database:", masterDB.name);

        console.log(
            "Tenant Model Database:",
            masterModels.Tenant.db.name
        );

        console.log(
            "UsageRecord Model Database:",
            masterModels.UsageRecord.db.name
        );

        console.log(
            "Tenant Model Registered:",
            !!masterDB.models.Tenant
        );

        console.log(
            "UsageRecord Model Registered:",
            !!masterDB.models.UsageRecord
        );

        console.log(
            "Model Reuse:",
            masterModels.Tenant === getMasterModels(masterDB).Tenant
        );

        await mongoose.disconnect();

    } catch (error) {
        console.error("Test failed:", error.message);
        await mongoose.disconnect();
        process.exitCode = 1;
    }
};

testMasterModelFactory();