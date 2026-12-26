import express, { Router, type RequestHandler } from "express";
import { env } from "../../config/env.js";
import { authenticate, authorize, currentUser, requirePatient } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import * as service from "./payment.service.js";
import { sslcommerzReply, startSchema } from "./payment.validator.js";

/**
 * Called by SSLCommerz, so without our login or our header. Nothing in these requests is trusted:
 * they only say which payment to ask SSLCommerz about.
 */
export const gatewayRoutes = Router();
gatewayRoutes.use("/sslcommerz", express.urlencoded({ extended: false, limit: "50kb" }));

const heard: RequestHandler = async (req, res, next) => {
  const reply = sslcommerzReply.safeParse(req.body);
  const payment = reply.success ? await service.findByTranId(reply.data.tran_id) : null;
  // When SSLCommerz can't be reached now, the bill page asks again
  if (payment) await service.settle(payment, reply.data?.val_id).catch(() => undefined);
  res.locals.payment = payment;
  next();
};
gatewayRoutes.post("/sslcommerz/return", heard, (_req, res) => {
  const { payment } = res.locals;
  res.redirect(303, payment ? service.billPage(payment) : `${env.CLIENT_URL}/patient-portal/billing`);
});
gatewayRoutes.post("/sslcommerz/ipn", heard, (_req, res) => {
  res.json({ success: true });
});

const router = Router();
router.use(authenticate);

router.post("/", requirePatient, async (req, res) => {
  const { invoiceId, gateway } = startSchema.parse(req.body);
  sendSuccess(res, await service.start(invoiceId, gateway, currentUser(req)), "Opening the payment page", 201);
});
router.get("/options/:id", requirePatient, async (req, res) => {
  sendSuccess(res, await service.options(idParam(req.params), currentUser(req).patientId!));
});
router.post("/:id/check", requirePatient, async (req, res) => {
  sendSuccess(res, await service.checkMine(idParam(req.params), currentUser(req).patientId!));
});

router.get("/extra/:id", authorize("billing.view"), async (req, res) => {
  sendSuccess(res, await service.extras(idParam(req.params)));
});
router.post("/:id/returned", authorize("billing.refund"), async (req, res) => {
  const { payment, invoice } = await service.markReturned(idParam(req.params));
  await audit(req, "billing.refund", `Gave back ${(payment.amount / 100).toFixed(2)} BDT that was paid twice for ${invoice.invoiceNo}`, { type: "invoice", id: invoice.id });
  sendSuccess(res, { status: payment.status }, "Marked as given back");
});

export default router;
