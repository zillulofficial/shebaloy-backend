import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

const patientSchema = new Schema(
  {
    hospitalId: hospitalField,
    patientNo: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    name: { type: String, required: true },
    phone: { type: String, required: true, index: true },
    email: String,
    gender: { type: String, enum: ["male", "female", "other"], required: true },
    dateOfBirth: { type: String, required: true },
    bloodGroup: { type: String, enum: BLOOD_GROUPS },
    address: String,
    emergencyName: String,
    emergencyPhone: String,
    allergies: String,
    conditions: String,
    // Medical records are never erased: removing a patient archives them
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true },
);
patientSchema.index({ hospitalId: 1, patientNo: 1 }, { unique: true });
patientSchema.index({ isArchived: 1, createdAt: -1 });

export const PatientModel = mongoose.model("Patient", patientSchema);
