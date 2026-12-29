const mongoose = require("mongoose");

const usageRecordSchema = new mongoose.Schema(
    {
        tenantId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        resource: {
            type: String,
            enum: ["api_requests", "storage", "users"],
            required: true
        },
        quantity: {
            type: Number,
            required: true,
            min: 0
        },
        recordedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

usageRecordSchema.index({ tenantId: 1, recordedAt: -1 });
usageRecordSchema.index({ resource: 1 });

module.exports = usageRecordSchema;
