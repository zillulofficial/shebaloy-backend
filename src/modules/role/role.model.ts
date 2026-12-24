import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";
import { PERMISSIONS, ROLES } from "../../config/permissions.js";

/** Only roles that were changed are stored. The others use DEFAULT_PERMISSIONS. */
const roleSchema = new Schema(
  {
    hospitalId: hospitalField,
    key: { type: String, enum: ROLES, required: true },
    permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
  },
  { timestamps: true },
);
roleSchema.index({ hospitalId: 1, key: 1 }, { unique: true });

export const RoleModel = mongoose.model("Role", roleSchema);
