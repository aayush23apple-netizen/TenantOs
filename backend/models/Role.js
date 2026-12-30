const mongoose = require("mongoose");

const roleSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 50
        },
        normalizedName: {
            type: String,
            required: true,
            lowercase: true,
            trim: true
        },
        permissions: {
            type: [String],
            default: []
        },
        description: {
            type: String,
            trim: true,
            maxlength: 200
        },
        isSystem: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

roleSchema.pre("validate", function () {
    if (typeof this.name === "string") {
        this.normalizedName = this.name.trim().toLowerCase();
    }
});

roleSchema.index(
    { name: 1 },
    { unique: true, name: "role_name_unique" }
);

roleSchema.index(
    { normalizedName: 1 },
    {
        unique: true,
        name: "role_normalized_name_unique",
        partialFilterExpression: {
            normalizedName: { $type: "string" }
        }
    }
);

module.exports = roleSchema;
