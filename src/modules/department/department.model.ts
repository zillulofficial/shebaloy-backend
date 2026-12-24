import mongoose, { Schema } from "mongoose";

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    code: { type: String, required: true, unique: true },
    description: String,
    // Key of an icon the frontend knows
    icon: { type: String, default: "stethoscope" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const DepartmentModel = mongoose.model("Department", departmentSchema);
