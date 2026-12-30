const express = require("express");

const authenticate = require("../middleware/authMiddleware");
const requirePermission = require("../middleware/requirePermission");

const {
    RoleError,
    listRoles,
    createRole,
    updateRole,
    deleteRole
} = require("../services/roleService");

const router = express.Router();

const requirePlainBody = (req, res, next) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        return res.status(400).json({
            success: false,
            message: "Request body must be a JSON object"
        });
    }

    next();
};

const handleRoleError = (error, res, next) => {
    if (error instanceof RoleError) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
    }

    next(error);
};

// Every role endpoint requires authentication.
router.use(authenticate);

router.get(
    "/",
    requirePermission("roles:read"),
    async (req, res, next) => {
        try {
            const roles = await listRoles({ models: req.models });

            res.status(200).json({
                success: true,
                data: roles
            });
        } catch (error) {
            handleRoleError(error, res, next);
        }
    }
);

router.post(
    "/",
    requirePermission("roles:create"),
    requirePlainBody,
    async (req, res, next) => {
        try {
            const role = await createRole({
                models: req.models,
                name: req.body.name,
                permissions: req.body.permissions,
                description: req.body.description
            });

            res.status(201).json({
                success: true,
                message: "Role created successfully",
                data: role
            });
        } catch (error) {
            handleRoleError(error, res, next);
        }
    }
);

router.patch(
    "/:roleId",
    requirePermission("roles:update"),
    requirePlainBody,
    async (req, res, next) => {
        try {
            const role = await updateRole({
                models: req.models,
                roleId: req.params.roleId,
                updates: req.body
            });

            res.status(200).json({
                success: true,
                message: "Role updated successfully",
                data: role
            });
        } catch (error) {
            handleRoleError(error, res, next);
        }
    }
);

router.delete(
    "/:roleId",
    requirePermission("roles:delete"),
    async (req, res, next) => {
        try {
            const role = await deleteRole({
                models: req.models,
                roleId: req.params.roleId
            });

            res.status(200).json({
                success: true,
                message: "Role deleted successfully",
                data: role
            });
        } catch (error) {
            handleRoleError(error, res, next);
        }
    }
);

module.exports = router;
