const mongoose = require("mongoose");

const invitationSchema = new mongoose.Schema(
    {
        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true
        },
        roleId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        token: {
            type: String,
            required: true,
            unique: true
        },
        status: {
            type: String,
            enum: ["pending", "accepted", "expired"],
            default: "pending"
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true
    }
);

invitationSchema.index({ email: 1, status: 1 });
invitationSchema.index({ expiresAt: 1 });

module.exports = invitationSchema;
