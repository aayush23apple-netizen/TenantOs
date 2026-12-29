const { findTenantBySubdomain } = require("./tenantService");
const getTenantDB = require("./connectionManager");
const getTenantModels = require("./modelFactory");

const extractSubdomain = (req) => {
    const hostname = (req.hostname || "").toLowerCase().trim();

    // Local development: use a tenant subdomain header.
    if (
        process.env.NODE_ENV !== "production" &&
        (hostname === "localhost" || hostname === "127.0.0.1")
    ) {
        return (req.get("x-tenant-subdomain") || "").toLowerCase().trim();
    }

    const baseDomain = (process.env.TENANT_BASE_DOMAIN || "tenantos.com")
        .toLowerCase()
        .trim();

    if (!hostname.endsWith(`.${baseDomain}`)) {
        return null;
    }

    const subdomain = hostname.slice(0, -(baseDomain.length + 1));

    // Only accept a single tenant subdomain.
    if (!subdomain || subdomain.includes(".")) {
        return null;
    }

    return subdomain;
};

const tenantResolver = async (req, res, next) => {
    try {
        const subdomain = extractSubdomain(req);

        if (!subdomain || !/^[a-z0-9-]+$/.test(subdomain)) {
            return res.status(400).json({
                success: false,
                message: "Valid tenant subdomain is required"
            });
        }

        const tenant = await findTenantBySubdomain(subdomain);

        if (!tenant) {
            return res.status(404).json({
                success: false,
                message: "Tenant not found"
            });
        }

        if (tenant.status !== "active") {
            return res.status(403).json({
                success: false,
                message: "Tenant is inactive"
            });
        }

        const tenantDB = getTenantDB(tenant.databaseName);

        req.tenant = tenant;
        req.db = tenantDB;
        req.models = getTenantModels(tenantDB);

        next();
    } catch (error) {
        next(error);
    }
};

module.exports = tenantResolver;
