const mongoose = require("mongoose");
const getMasterModels = require("./masterModelFactory");

const registerTenant = async ({ name, subdomain }) => {
    if (!name || !subdomain) {
        throw new Error("Name and subdomain are required");
    }

    const normalizedSubdomain = subdomain.toLowerCase().trim();

    if (!/^[a-z0-9-]+$/.test(normalizedSubdomain)) {
        throw new Error("Invalid subdomain format");
    }

    const masterModels = getMasterModels(mongoose.connection);

    const existingTenant = await masterModels.Tenant.findOne({
        subdomain: normalizedSubdomain
    });

    if (existingTenant) {
        throw new Error("Subdomain already registered");
    }

    const tenant = await masterModels.Tenant.create({
        name: name.trim(),
        subdomain: normalizedSubdomain,
        databaseName: `tenant_${normalizedSubdomain}`,
        status: "active"
    });

    return tenant;
};

const findTenantBySubdomain = async (subdomain) => {
    if (!subdomain) {
        throw new Error("Subdomain is required");
    }

    const masterModels = getMasterModels(mongoose.connection);

    return masterModels.Tenant.findOne({
        subdomain: subdomain.toLowerCase().trim()
    });
};

module.exports = {
    registerTenant,
    findTenantBySubdomain
};