const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { DEFAULT_ROLES } = require("../config/permissions");

const SALT_ROUNDS = 12;
const TOKEN_EXPIRY = process.env.JWT_EXPIRES_IN || "1h";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AuthError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "AuthError";
        this.statusCode = statusCode;
    }
}

const validateName = (name) => {
    if (typeof name !== "string") {
        throw new AuthError("A valid name is required", 400);
    }

    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 100) {
        throw new AuthError("Name must be between 1 and 100 characters", 400);
    }

    return trimmed;
};

const validateEmail = (email) => {
    if (typeof email !== "string") {
        throw new AuthError("A valid email address is required", 400);
    }

    const normalized = email.trim().toLowerCase();
    if (
        !normalized ||
        normalized.length > 254 ||
        !EMAIL_REGEX.test(normalized)
    ) {
        throw new AuthError("A valid email address is required", 400);
    }

    const [localPart] = normalized.split("@");
    if (!localPart || localPart.length > 64) {
        throw new AuthError("A valid email address is required", 400);
    }

    return normalized;
};

const validatePassword = (password) => {
    if (typeof password !== "string" || !password.trim()) {
        throw new AuthError("Password is required", 400);
    }

    if (password.length < 8) {
        throw new AuthError("Password must contain at least 8 characters", 400);
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
        throw new AuthError("Password cannot exceed 72 bytes", 400);
    }
};

const createToken = (user, tenant) => {
    if (!process.env.JWT_SECRET) {
        throw new AuthError("Authentication service is misconfigured", 500);
    }

    return jwt.sign(
        {
            sub: user._id.toString(),
            tenantId: tenant._id.toString()
        },
        process.env.JWT_SECRET,
        {
            expiresIn: TOKEN_EXPIRY,
            issuer: "tenantos-api",
            audience: "tenantos-client"
        }
    );
};

const getSafeUser = (user, role) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    role: role.name
});

const provisionDefaultRoles = async (Role) => {
    for (const [name, definition] of Object.entries(DEFAULT_ROLES)) {
        const role = {
            name,
            normalizedName: name.toLowerCase(),
            description: definition.description,
            permissions: [...definition.permissions],
            isSystem: true
        };

        try {
            await Role.updateOne(
                { name },
                {
                    $set: {
                        normalizedName: role.normalizedName,
                        description: role.description,
                        permissions: role.permissions,
                        isSystem: role.isSystem
                    },
                    $setOnInsert: {
                        name: role.name
                    }
                },
                { upsert: true, runValidators: true }
            );
        } catch (error) {
            if (error.code !== 11000) {
                throw error;
            }
        }
    }
};

const isAdminUniqueViolation = (error) =>
    error?.code === 11000 &&
    (Boolean(error.keyPattern?.isTenantAdmin) ||
        Boolean(error.keyValue?.isTenantAdmin) ||
        (typeof error.message === "string" && error.message.includes("isTenantAdmin")));

const registerUser = async ({ name, email, password, models, tenant }) => {
    const cleanName = validateName(name);
    const normalizedEmail = validateEmail(email);
    validatePassword(password);

    if (!tenant || !tenant._id || !models?.User || !models?.Role) {
        throw new AuthError("Tenant context is required", 400);
    }

    await provisionDefaultRoles(models.Role);

    const existingUser = await models.User.findOne({
        email: normalizedEmail
    });

    if (existingUser) {
        throw new AuthError("An account with this email already exists", 409);
    }

    const [adminRole, viewerRole] = await Promise.all([
        models.Role.findOne({ name: "Admin" }),
        models.Role.findOne({ name: "Viewer" })
    ]);

    if (!adminRole || !viewerRole) {
        throw new AuthError("Default tenant roles are unavailable", 500);
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const userCount = await models.User.countDocuments();

    let user;
    let assignedRole;

    try {
        if (userCount === 0) {
            try {
                user = await models.User.create({
                    name: cleanName,
                    email: normalizedEmail,
                    password: hashedPassword,
                    roleId: adminRole._id,
                    isTenantAdmin: true
                });

                assignedRole = adminRole;
            } catch (error) {
                if (!isAdminUniqueViolation(error)) {
                    throw error;
                }

                // Another concurrent registration created the initial Admin first.
                user = await models.User.create({
                    name: cleanName,
                    email: normalizedEmail,
                    password: hashedPassword,
                    roleId: viewerRole._id,
                    isTenantAdmin: false
                });

                assignedRole = viewerRole;
            }
        } else {
            user = await models.User.create({
                name: cleanName,
                email: normalizedEmail,
                password: hashedPassword,
                roleId: viewerRole._id,
                isTenantAdmin: false
            });

            assignedRole = viewerRole;
        }
    } catch (error) {
        if (error.code === 11000) {
            throw new AuthError("An account with this email already exists", 409);
        }
        throw error;
    }

    return {
        token: createToken(user, tenant),
        user: getSafeUser(user, assignedRole)
    };
};

const loginUser = async ({ email, password, models, tenant }) => {
    if (
        typeof email !== "string" ||
        !email.trim() ||
        typeof password !== "string" ||
        !password
    ) {
        throw new AuthError("Email and password are required", 400);
    }

    if (!tenant || !tenant._id || !models?.User || !models?.Role) {
        throw new AuthError("Tenant context is required", 400);
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await models.User.findOne({
        email: normalizedEmail
    }).select("+password");

    if (!user || !user.isActive) {
        throw new AuthError("Invalid email or password", 401);
    }

    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
        throw new AuthError("Invalid email or password", 401);
    }

    const role = await models.Role.findById(user.roleId);

    if (!role) {
        throw new AuthError("User role is unavailable", 403);
    }

    return {
        token: createToken(user, tenant),
        user: getSafeUser(user, role)
    };
};

module.exports = {
    AuthError,
    registerUser,
    loginUser,
    provisionDefaultRoles
};
