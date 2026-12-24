import mongoose, { Schema } from "mongoose";

export const LOGIN_ROLES = ["admin", "receptionist", "lab_technician"] as const;

const staffSchema = new Schema(
  {
    staffNo: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    designation: { type: String, required: true },
    shift: { type: String, enum: ["morning", "evening", "night"], default: "morning" },
    joinedOn: String,
    // Nurses, cleaners and guards are on the staff list without a login
    loginRole: { type: String, enum: LOGIN_ROLES },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const StaffModel = mongoose.model("Staff", staffSchema);
