import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

const labTestSchema = new Schema(
  {
    hospitalId: hospitalField,
    code: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    price: { type: Number, required: true },
    unit: String,
    referenceRange: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
labTestSchema.index({ hospitalId: 1, code: 1 }, { unique: true });
export const LabTestModel = mongoose.model("LabTest", labTestSchema);

export const LAB_STATUSES = ["requested", "sample_collected", "completed", "cancelled"] as const;

const labOrderSchema = new Schema(
  {
    hospitalId: hospitalField,
    orderNo: { type: String, required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    // Copied from the catalogue, so later price changes don't alter this order
    tests: [{ _id: false, testId: { type: Schema.Types.ObjectId, required: true }, name: String, price: Number, unit: String, referenceRange: String }],
    status: { type: String, enum: LAB_STATUSES, default: "requested" },
    instructions: String,
    results: [{ _id: false, testId: Schema.Types.ObjectId, value: String, flag: { type: String, enum: ["normal", "low", "high", "abnormal"] } }],
    remarks: String,
    completedBy: String,
    completedAt: Date,
  },
  { timestamps: true },
);
labOrderSchema.index({ hospitalId: 1, orderNo: 1 }, { unique: true });
labOrderSchema.index({ status: 1, createdAt: -1 });
export const LabOrderModel = mongoose.model("LabOrder", labOrderSchema);
