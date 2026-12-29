const UserSchema = require("../models/User");
const RoleSchema = require("../models/Role");
const InvitationSchema = require("../models/Invitation");
const RecordSchema = require("../models/Record");

const getTenantModels = (tenantDB) => {
    return {
        User: tenantDB.models.User ||
            tenantDB.model("User", UserSchema),

        Role: tenantDB.models.Role ||
            tenantDB.model("Role", RoleSchema),

        Invitation: tenantDB.models.Invitation ||
            tenantDB.model("Invitation", InvitationSchema),

        Record: tenantDB.models.Record ||
            tenantDB.model("Record", RecordSchema)
    };
};

module.exports = getTenantModels;