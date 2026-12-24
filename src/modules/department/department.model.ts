import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

const departmentSchema = new Schema(
  {
    hospitalId: hospitalField,
    name: { type: String, required: true },
    code: { type: String, required: true },
    description: String,
    // Key of an icon the frontend knows
    icon: { type: String, default: "stethoscope" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
departmentSchema.index({ hospitalId: 1, name: 1 }, { unique: true });
departmentSchema.index({ hospitalId: 1, code: 1 }, { unique: true });

export const DepartmentModel = mongoose.model("Department", departmentSchema);
