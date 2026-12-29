const mongoose = require("mongoose");
const connectDB = require("../config/database");
const getMasterModels = require("../services/masterModelFactory");

const tenants = [
    {
        name: "Company A",
        subdomain: "company-a",
        databaseName: "tenant_company-a",
        status: "active"
    },
    {
        name: "Company B",
        subdomain: "company-b",
        databaseName: "tenant_company-b",
        status: "active"
    }
];

const seedTenants = async () => {
    try {
        await connectDB();

        const { Tenant } = getMasterModels(mongoose.connection);

        for (const tenant of tenants) {
            const result = await Tenant.updateOne(
                { subdomain: tenant.subdomain },
                { $setOnInsert: tenant },
                { upsert: true, runValidators: true }
            );

            console.log(
                result.upsertedCount
                    ? `Created: ${tenant.subdomain}`
                    : `Already exists: ${tenant.subdomain}`
            );
        }

        console.log("\nTenant seeding completed.");

    } catch (error) {
        console.error("Seeding failed:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

seedTenants();
