import mongoose, { Schema } from "mongoose";
import { hospitalField } from "../../config/hospital.js";

export const INVOICE_STATUSES = ["unpaid", "partial", "paid", "refunded", "void"] as const;
/** What the desk can take. */
export const DESK_METHODS = ["cash", "card", "bkash", "nagad", "bank"] as const;
/** "online" is only written after the gateway confirmed it. */
export const PAYMENT_METHODS = [...DESK_METHODS, "online"] as const;

/** All amounts are in paisa. */
const invoiceSchema = new Schema(
  {
    hospitalId: hospitalField,
    invoiceNo: { type: String, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    items: [{ _id: false, description: { type: String, required: true }, quantity: { type: Number, required: true }, unitPrice: { type: Number, required: true }, amount: { type: Number, required: true } }],
    // What was billed, like "appointment:<id>". Left out when there is nothing, for the unique index below.
    sourceKeys: { type: [String], default: undefined },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    total: { type: Number, required: true },
    paid: { type: Number, default: 0 },
    due: { type: Number, required: true },
    // Money given back. "paid" stays what was received, so paid minus refunded is what the hospital kept.
    refunded: { type: Number, default: 0 },
    status: { type: String, enum: INVOICE_STATUSES, default: "unpaid" },
    isActive: { type: Boolean, default: true },
    payments: [{ _id: false, amount: { type: Number, required: true }, method: { type: String, enum: PAYMENT_METHODS, required: true }, reference: String, receivedBy: String, onlineId: Schema.Types.ObjectId, at: { type: Date, default: Date.now } }],
    refunds: [{ _id: false, amount: { type: Number, required: true }, method: { type: String, enum: PAYMENT_METHODS, required: true }, reason: { type: String, required: true }, refundedBy: String, at: { type: Date, default: Date.now } }],
    createdByName: String,
    voidReason: String,
  },
  { timestamps: true },
);
invoiceSchema.index({ hospitalId: 1, invoiceNo: 1 }, { unique: true });
// The same visit, test or stay can never be on two live bills
invoiceSchema.index({ sourceKeys: 1 }, { unique: true, partialFilterExpression: { sourceKeys: { $exists: true }, isActive: true } });
invoiceSchema.index({ status: 1, createdAt: -1 });
invoiceSchema.index({ "payments.at": 1 });
invoiceSchema.index({ "refunds.at": 1 });

export const InvoiceModel = mongoose.model("Invoice", invoiceSchema);
