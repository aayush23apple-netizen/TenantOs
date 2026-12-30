const mongoose = require("mongoose");
const {
    ALL_PERMISSIONS
} = require("../config/permissions");

const RESERVED_ROLE_NAMES = ["admin", "manager", "viewer"];
const ALLOWED_PERMISSIONS = new Set(ALL_PERMISSIONS);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

class RoleError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "RoleError";
        this.statusCode = statusCode;
    }
}

const validateRoleName = (name) => {
    if (typeof name !== "string") {
        throw new RoleError("Role name must be a string");
    }

    const normalizedName = name.trim();

    if (normalizedName.length < 2 || normalizedName.length > 50) {
        throw new RoleError("Role name must be between 2 and 50 characters");
    }

    if (RESERVED_ROLE_NAMES.includes(normalizedName.toLowerCase())) {
        throw new RoleError("This role name is reserved");
    }

    return normalizedName;
};

const validatePermissions = (permissions) => {
    if (!Array.isArray(permissions)) {
        throw new RoleError("Permissions must be an array");
    }

    if (new Set(permissions).size !== permissions.length) {
        throw new RoleError("Duplicate permissions are not allowed");
    }

    const invalidPermissions = permissions.filter(
        (permission) =>
            typeof permission !== "string" ||
            !ALLOWED_PERMISSIONS.has(permission)
    );

    if (invalidPermissions.length > 0) {
        throw new RoleError("One or more permissions are invalid");
    }

    return permissions;
};

const validateDescription = (description) => {
    if (description === undefined) {
        return undefined;
    }

    if (typeof description !== "string" || description.trim().length > 200) {
        throw new RoleError("Description must be a string of at most 200 characters");
    }

    return description.trim();
};

const handleDuplicateKey = (error) => {
    if (error.code === 11000) {
        throw new RoleError("A role with this name already exists", 409);
    }

    throw error;
};

const listRoles = async ({ models }) => {
    return models.Role.find({})
        .select("-__v -normalizedName")
        .sort({ name: 1 });
};

const createRole = async ({ models, name, permissions = [], description }) => {
    const normalizedName = validateRoleName(name);
    const lowercaseName = normalizedName.toLowerCase();
    const validatedPermissions = validatePermissions(permissions);
    const validatedDescription = validateDescription(description);

    const existingRole = await models.Role.findOne({
        $or: [
            { normalizedName: lowercaseName },
            { name: new RegExp(`^${escapeRegex(normalizedName)}$`, "i") }
        ]
    });

    if (existingRole) {
        throw new RoleError("A role with this name already exists", 409);
    }

    const roleData = {
        name: normalizedName,
        normalizedName: lowercaseName,
        permissions: validatedPermissions,
        isSystem: false
    };

    if (validatedDescription !== undefined) {
        roleData.description = validatedDescription;
    }

    try {
        return await models.Role.create(roleData);
    } catch (error) {
        handleDuplicateKey(error);
    }
};

const updateRole = async ({ models, roleId, updates }) => {
    if (!mongoose.isValidObjectId(roleId)) {
        throw new RoleError("Invalid role ID");
    }

    if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
        throw new RoleError("Updates must be a valid object");
    }

    const allowedFields = ["name", "permissions", "description"];
    const updateFields = Object.keys(updates);

    if (
        updateFields.length === 0 ||
        updateFields.some((field) => !allowedFields.includes(field))
    ) {
        throw new RoleError("Invalid or empty role update");
    }

    const role = await models.Role.findById(roleId);

    if (!role) {
        throw new RoleError("Role not found", 404);
    }

    if (role.isSystem) {
        throw new RoleError("System roles cannot be modified", 403);
    }

    const validatedUpdates = {};

    if (Object.hasOwn(updates, "name")) {
        const nextName = validateRoleName(updates.name);
        const lowercaseNext = nextName.toLowerCase();
        const conflictingRole = await models.Role.findOne({
            $or: [
                { normalizedName: lowercaseNext },
                { name: new RegExp(`^${escapeRegex(nextName)}$`, "i") }
            ]
        });

        if (conflictingRole && conflictingRole._id.toString() !== role._id.toString()) {
            throw new RoleError("A role with this name already exists", 409);
        }

        validatedUpdates.name = nextName;
        validatedUpdates.normalizedName = lowercaseNext;
    }

    if (Object.hasOwn(updates, "permissions")) {
        validatedUpdates.permissions = validatePermissions(updates.permissions);
    }

    if (Object.hasOwn(updates, "description")) {
        validatedUpdates.description = validateDescription(updates.description);
    }

    Object.assign(role, validatedUpdates);

    try {
        return await role.save();
    } catch (error) {
        handleDuplicateKey(error);
    }
};

const deleteRole = async ({ models, roleId }) => {
    if (!mongoose.isValidObjectId(roleId)) {
        throw new RoleError("Invalid role ID");
    }

    const role = await models.Role.findById(roleId);

    if (!role) {
        throw new RoleError("Role not found", 404);
    }

    if (role.isSystem) {
        throw new RoleError("System roles cannot be deleted", 403);
    }

    const assignedUser = await models.User.findOne({
        roleId: role._id
    });

    if (assignedUser) {
        throw new RoleError(
            "Cannot delete a role that is assigned to users",
            409
        );
    }

    await role.deleteOne();

    return { id: role._id, name: role.name };
};

module.exports = {
    RoleError,
    listRoles,
    createRole,
    updateRole,
    deleteRole
};
