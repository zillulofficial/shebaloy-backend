import { z } from "zod";
import { objectId } from "../../utils/query.js";
import { GATEWAYS } from "./payment.model.js";

export const startSchema = z.object({ invoiceId: objectId, gateway: z.enum(GATEWAYS) });
/** What SSLCommerz posts back. Only used to find the payment: whether it was paid is always asked from SSLCommerz itself. */
export const sslcommerzReply = z.object({ tran_id: z.string().max(40), val_id: z.string().max(100).optional() });
