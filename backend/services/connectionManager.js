const mongoose = require("mongoose");

const tenantConnections = new Map();

const getTenantDB = (databaseName) => {
    if (
        typeof databaseName !== "string" ||
        !/^tenant_[a-z0-9-]+$/.test(databaseName)
    ) {
        throw new Error("Invalid tenant database name");
    }

    if (tenantConnections.has(databaseName)) {
        return tenantConnections.get(databaseName);
    }

    const tenantDB = mongoose.connection.useDb(databaseName, {
        useCache: true
    });

    tenantConnections.set(databaseName, tenantDB);

    return tenantDB;
};

module.exports = getTenantDB;
