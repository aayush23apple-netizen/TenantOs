const mongoose = require("mongoose");

const roleSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },
        permissions: {
            type: [String],
            default: []
        },
        description: {
            type: String,
            trim: true
        }
    },
    {
        timestamps: true
    }
);

roleSchema.index({ name: 1 }, { unique: true, name: "role_name_unique" });

module.exports = roleSchema;
