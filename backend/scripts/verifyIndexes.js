const mongoose = require("mongoose");
const connectDB = require("../config/database");
const getMasterModels = require("../services/masterModelFactory");
const getTenantDB = require("../services/connectionManager");
const getTenantModels = require("../services/modelFactory");

const verifyModels = async (database, models) => {
    console.log(`\nDatabase: ${database.name}`);

    for (const [modelName, Model] of Object.entries(models)) {
        await Model.createIndexes();

        const indexes = await Model.collection.listIndexes().toArray();

        console.log(`\n${modelName}: ${indexes.length} indexes`);

        for (const index of indexes) {
            console.log(`  - ${index.name}`);
        }
    }
};

const main = async () => {
    try {
        await connectDB();

        const masterModels = getMasterModels(mongoose.connection);
        await verifyModels(mongoose.connection, masterModels);

        for (const databaseName of [
            "tenant_company-a",
            "tenant_company-b"
        ]) {
            const tenantDB = getTenantDB(databaseName);
            const tenantModels = getTenantModels(tenantDB);

            await verifyModels(tenantDB, tenantModels);
        }

        console.log("\nIndex verification completed successfully.");

    } catch (error) {
        console.error("\nIndex verification failed:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

main();
