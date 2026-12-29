const jwt = require("jsonwebtoken");

const authenticate = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required"
            });
        }

        const token = authHeader.slice(7).trim();

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required"
            });
        }

        if (!process.env.JWT_SECRET) {
            return next(new Error("JWT_SECRET is not configured"));
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            issuer: "tenantos-api",
            audience: "tenantos-client"
        });

        if (
            !decoded ||
            typeof decoded.sub !== "string" ||
            typeof decoded.tenantId !== "string"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired authentication token"
            });
        }

        if (
            !req.tenant ||
            !req.tenant._id ||
            decoded.tenantId !== req.tenant._id.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "Access denied: tenant mismatch"
            });
        }

        const user = await req.models.User.findById(decoded.sub);

        if (!user || !user.isActive) {
            return res.status(401).json({
                success: false,
                message: "User account is invalid or inactive"
            });
        }

        const role = await req.models.Role.findById(user.roleId);

        if (!role) {
            return res.status(403).json({
                success: false,
                message: "User role is unavailable"
            });
        }

        req.user = {
            id: user._id,
            name: user.name,
            email: user.email,
            roleId: role._id,
            role: role.name,
            permissions: role.permissions
        };

        next();
    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired authentication token"
            });
        }

        next(error);
    }
};

module.exports = authenticate;
