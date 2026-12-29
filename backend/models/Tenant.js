const mongoose = require("mongoose");

const tenantSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        subdomain: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        databaseName: {
            type: String,
            required: true,
            unique: true
        },

        status: {
            type: String,
            enum: ["active", "inactive"],
            default: "active"
        }
    },
    {
        timestamps: true
    }
);

module.exports = tenantSchema;