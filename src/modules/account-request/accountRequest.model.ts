import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { hospitalField } from "../../config/hospital.js";
import { CHANNELS } from "../../utils/notify.js";

export const REQUEST_STATUSES = ["pending", "approved", "completed", "rejected"] as const;

/** Someone who asked for a patient account. The account itself is made after an administrator approves and the person enters their code. */
const accountRequestSchema = new Schema(
  {
    hospitalId: hospitalField,
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    gender: { type: String, enum: ["male", "female", "other"], required: true },
    dateOfBirth: { type: String, required: true },
    // Where this person wants their codes
    channel: { type: String, enum: CHANNELS, required: true },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    // Pending or approved. One number can only have one open request.
    isOpen: { type: Boolean, default: true },
    decidedBy: String,
    decidedAt: Date,
    rejectReason: String,
  },
  { timestamps: true },
);
accountRequestSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { isOpen: true } });
accountRequestSchema.index({ status: 1, createdAt: -1 });

export type AccountRequestDoc = HydratedDocument<InferSchemaType<typeof accountRequestSchema>>;
export const AccountRequestModel = mongoose.model("AccountRequest", accountRequestSchema);
