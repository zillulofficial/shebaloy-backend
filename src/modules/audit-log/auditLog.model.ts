import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

const auditLogSchema = new Schema(
  {
    hospitalId: hospitalField,
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true },
    targetType: String,
    targetId: String,
    description: { type: String, required: true },
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLogModel = mongoose.model("AuditLog", auditLogSchema);
