import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

const sessionSchema = new Schema(
  {
    hospitalId: hospitalField,
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    persistent: { type: Boolean, required: true },
    // MongoDB removes the session by itself once it has expired
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

export const SessionModel = mongoose.model("Session", sessionSchema);
