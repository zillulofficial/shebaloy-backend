import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const OTP_PURPOSES = ["setup", "reset"] as const;

/** One-time codes. There is one document for each person and purpose, and a new code replaces the old one. */
const otpSchema = new Schema(
  {
    hospitalId: hospitalField,
    purpose: { type: String, enum: OTP_PURPOSES, required: true },
    // An account request or an invited user for "setup", a user for "reset"
    targetId: { type: Schema.Types.ObjectId, required: true },
    codeHash: String,
    codeExpiresAt: Date,
    attempts: { type: Number, default: 0 },
    // Given out once the right code was entered, and needed to set the password
    ticketHash: String,
    ticketExpiresAt: Date,
    sentAt: { type: Date, required: true },
    // How many codes went out since the first one, for the daily limit
    sends: { type: Number, default: 1 },
    firstSentAt: { type: Date, required: true },
    // MongoDB removes the document by itself after this
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);
otpSchema.index({ purpose: 1, targetId: 1 }, { unique: true });
otpSchema.index({ ticketHash: 1 }, { sparse: true });

export const OtpModel = mongoose.model("Otp", otpSchema);
