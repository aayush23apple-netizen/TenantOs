const path = require("path");
require("dotenv").config({
    path: path.resolve(__dirname, ".env")
});

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const connectDB = require("./config/database");
const tenantResolver = require("./services/tenantResolver");
const authenticate = require("./middleware/authMiddleware");
const authRoutes = require("./routes/authRoutes");
const roleRoutes = require("./routes/roleRoutes");

const app = express();

const isUnsafeKey = (key) =>
    key.startsWith("$") ||
    key.includes(".") ||
    key === "__proto__" ||
    key === "constructor" ||
    key === "prototype";

const containsUnsafeInput = (value) => {
    if (Array.isArray(value)) {
        return value.some(containsUnsafeInput);
    }

    if (value && typeof value === "object") {
        for (const [key, nested] of Object.entries(value)) {
            if (isUnsafeKey(key) || containsUnsafeInput(nested)) {
                return true;
            }
        }
    }

    return false;
};

const rejectNoSqlInjection = (req, res, next) => {
    if (req.body && containsUnsafeInput(req.body)) {
        return res.status(400).json({
            success: false,
            message: "Invalid request payload"
        });
    }
    next();
};

const buildCorsOptions = () => {
    const allowedOrigins = (process.env.CORS_ORIGINS || "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);

    return {
        origin: (origin, callback) => {
            // Allow non-browser / same-origin requests without Origin header.
            if (!origin) {
                return callback(null, true);
            }

            if (allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            if (
                process.env.NODE_ENV !== "production" &&
                /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
            ) {
                return callback(null, true);
            }

            return callback(new Error("Not allowed by CORS"));
        },
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "x-tenant-subdomain"]
    };
};

app.disable("x-powered-by");
app.use(helmet());
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: "100kb" }));
app.use(rejectNoSqlInjection);

app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === "test" ? 1000 : 200,
    standardHeaders: "draft-7",
    legacyHeaders: false
}));

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "TenantOS API is running"
    });
});

// Resolve the tenant before accessing tenant-specific resources.
app.use("/api/tenant", tenantResolver);

// Authentication routes.
app.use("/api/tenant/roles", roleRoutes);
app.use("/api/tenant/auth", authRoutes);

app.get("/api/tenant/info", authenticate, (req, res) => {
    res.json({
        success: true,
        tenant: {
            id: req.tenant._id,
            name: req.tenant.name,
            subdomain: req.tenant.subdomain
        }
    });
});

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found"
    });
});

// Central Express 5 error handler.
app.use((err, req, res, _next) => {
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Malformed JSON payload"
        });
    }

    if (err.message === "Not allowed by CORS") {
        return res.status(403).json({
            success: false,
            message: "CORS origin not allowed"
        });
    }

    const statusCode =
        err.statusCode && err.statusCode >= 400 && err.statusCode < 500
            ? err.statusCode
            : 500;

    if (statusCode >= 500) {
        console.error("API Error:", err.message);
    }

    res.status(statusCode).json({
        success: false,
        message: statusCode >= 500 ? "Internal server error" : err.message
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
