const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const connectDB = require("./config/database");
const tenantResolver = require("./services/tenantResolver");

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false
}));

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "TenantOS API is running"
    });
});

// Tenant resolution applies to tenant-specific routes.
app.use("/api/tenant", tenantResolver);

app.get("/api/tenant/info", (req, res) => {
    res.json({
        success: true,
        tenant: {
            name: req.tenant.name,
            subdomain: req.tenant.subdomain,
            databaseName: req.db.name
        }
    });
});

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();

    app.listen(PORT, () => {
        console.log(`TenantOS API running on port ${PORT}`);
    });
};

if (require.main === module) {
    startServer().catch((error) => {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    });
}

module.exports = app;
