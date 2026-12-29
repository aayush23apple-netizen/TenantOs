const TenantSchema = require("../models/Tenant");
const UsageRecordSchema = require("../models/UsageRecord");

const getMasterModels = (masterDB) => {
    return {
        Tenant: masterDB.models.Tenant ||
            masterDB.model("Tenant", TenantSchema),

        UsageRecord: masterDB.models.UsageRecord ||
            masterDB.model("UsageRecord", UsageRecordSchema)
    };
};

module.exports = getMasterModels;