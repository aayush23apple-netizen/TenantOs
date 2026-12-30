const requirePermission = (...requiredPermissions) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        if (
            requiredPermissions.length === 0 ||
            requiredPermissions.some(
                (permission) => typeof permission !== "string" || !permission.trim()
            )
        ) {
            return res.status(500).json({
                success: false,
                message: "Authorization configuration error"
            });
        }

        const userPermissions = Array.isArray(req.user.permissions)
            ? req.user.permissions
            : [];

        const hasPermission =
            userPermissions.includes("*") ||
            requiredPermissions.every((permission) =>
                userPermissions.includes(permission)
            );

        if (!hasPermission) {
            return res.status(403).json({
                success: false,
                message: "Access denied: insufficient permissions"
            });
        }

        next();
    };
};

module.exports = requirePermission;
