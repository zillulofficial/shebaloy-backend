import { z } from "zod";
import { listQuery, objectId, paisa, required, text } from "../../utils/query.js";
import { DESK_METHODS, INVOICE_STATUSES, PAYMENT_METHODS } from "./invoice.model.js";

export const invoiceSchema = z.object({
  patientId: objectId,
  sources: z.array(z.string().regex(/^(appointment|lab|admission):[a-f\d]{24}$/)).max(50).default([]),
  extras: z.array(z.object({ description: required(120), quantity: z.number().int().min(1).max(1000), unitPrice: paisa })).max(50).default([]),
  discount: paisa.default(0),
});
export const paymentSchema = z.object({ amount: paisa.min(1, "Enter an amount"), method: z.enum(DESK_METHODS), reference: text(60).optional() });
export const refundSchema = z.object({ amount: paisa.min(1, "Enter an amount"), method: z.enum(PAYMENT_METHODS), reason: required(200) });
export const voidSchema = z.object({ reason: required(200) });
export const invoiceListQuery = listQuery.extend({ status: z.enum(INVOICE_STATUSES).optional(), patientId: objectId.optional() });
