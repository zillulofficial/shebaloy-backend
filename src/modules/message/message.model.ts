import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

/** What a visitor wrote on the contact page. */
const messageSchema = new Schema(
  {
    hospitalId: hospitalField,
    name: { type: String, required: true },
    phone: { type: String, required: true },
    message: { type: String, required: true },
    isDone: { type: Boolean, default: false },
    doneBy: String,
  },
  { timestamps: true },
);
messageSchema.index({ isDone: 1, createdAt: -1 });

export const MessageModel = mongoose.model("Message", messageSchema);
