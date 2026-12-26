import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const GATEWAYS = ["sslcommerz", "stripe"] as const;
export type Gateway = (typeof GATEWAYS)[number];

/**
 * One try to pay a bill online. The money only counts once it is on the bill itself (see collectOnline).
 * "extra" is money that arrived for a bill that no longer needed it, so the desk has to give it back.
 */
const paymentSchema = new Schema(
  {
    hospitalId: hospitalField,
    // Our own number for the payment, which the gateway sends back
    tranId: { type: String, required: true, unique: true },
    gateway: { type: String, enum: GATEWAYS, required: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    payerName: { type: String, required: true },
    // In paisa
    amount: { type: Number, required: true },
    status: { type: String, enum: ["pending", "failed", "paid", "extra", "returned"], default: "pending" },
    // Stripe's number for its payment page
    sessionId: String,
    // The gateway's number for the money, for looking it up there
    reference: String,
  },
  { timestamps: true },
);
paymentSchema.index({ invoiceId: 1, status: 1 });

export const PaymentModel = mongoose.model("Payment", paymentSchema);
export type PaymentDoc = InstanceType<typeof PaymentModel>;
