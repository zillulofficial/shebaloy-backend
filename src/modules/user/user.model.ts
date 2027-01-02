import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { hospitalField } from "../../config/hospital.js";
import { ROLES } from "../../config/permissions.js";

/** Login details only. The profile lives in Patient, Doctor or Staff. */
const userSchema = new Schema(
  {
    hospitalId: hospitalField,
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    email: { type: String },
    // Chosen by the person. Always small letters.
    username: { type: String },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient" },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor" },
    staffId: { type: Schema.Types.ObjectId, ref: "Staff" },
    isActive: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    // Made by an administrator, and still waiting for the person to enter the emailed code
    isInvited: { type: Boolean, default: false },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
    lastLoginAt: Date,
  },
  { timestamps: true },
);
userSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } });
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = mongoose.model("User", userSchema);
