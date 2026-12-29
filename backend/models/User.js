const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },
        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            maxlength: 254
        },
        password: {
            type: String,
            required: true,
            select: false
        },
        roleId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        isTenantAdmin: {
            type: Boolean,
            default: false
        },
        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true,
        toJSON: {
            transform: (_doc, ret) => {
                delete ret.password;
                delete ret.__v;
                return ret;
            }
        }
    }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ roleId: 1 });

userSchema.index(
    { isTenantAdmin: 1 },
    {
        unique: true,
        partialFilterExpression: { isTenantAdmin: true }
    }
);

module.exports = userSchema;
