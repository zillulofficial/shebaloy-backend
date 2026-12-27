import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";
import { LOGIN_ROLES } from "../../config/permissions.js";

const staffSchema = new Schema(
  {
    hospitalId: hospitalField,
    staffNo: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    designation: { type: String, required: true },
    shift: { type: String, enum: ["morning", "evening", "night"], default: "morning" },
    joinedOn: String,
    // Cleaners and guards are on the staff list without a login
    loginRole: { type: String, enum: LOGIN_ROLES },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
staffSchema.index({ hospitalId: 1, staffNo: 1 }, { unique: true });

export const StaffModel = mongoose.model("Staff", staffSchema);
