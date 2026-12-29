const express = require("express");
const { rateLimit } = require("express-rate-limit");

const {
    AuthError,
    registerUser,
    loginUser
} = require("../services/authService");

const authenticate = require("../middleware/authMiddleware");

const router = express.Router();

const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === "test" ? 1000 : 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many authentication attempts, please try again later"
    }
});

const requirePlainBody = (req, res, next) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        return res.status(400).json({
            success: false,
            message: "Request body must be a JSON object"
        });
    }
    next();
};

router.post("/register", authRateLimiter, requirePlainBody, async (req, res, next) => {
    try {
        const result = await registerUser({
            name: req.body.name,
            email: req.body.email,
            password: req.body.password,
            models: req.models,
            tenant: req.tenant
        });

        res.status(201).json({
            success: true,
            message: "Registration successful",
            data: result
        });
    } catch (error) {
        if (error instanceof AuthError) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists"
            });
        }

        next(error);
    }
});

router.post("/login", authRateLimiter, requirePlainBody, async (req, res, next) => {
    try {
        const result = await loginUser({
            email: req.body.email,
            password: req.body.password,
            models: req.models,
            tenant: req.tenant
        });

        res.status(200).json({
            success: true,
            message: "Login successful",
            data: result
        });
    } catch (error) {
        if (error instanceof AuthError) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
        }

        next(error);
    }
});

router.get("/me", authenticate, (req, res) => {
    res.status(200).json({
        success: true,
        data: {
            user: req.user,
            tenant: {
                id: req.tenant._id,
                name: req.tenant.name,
                subdomain: req.tenant.subdomain
            }
        }
    });
});

module.exports = router;
