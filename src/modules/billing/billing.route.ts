import { Router } from "express";
import { authenticate, authorize, requirePatient } from "../../middlewares/auth.middleware.js";
import * as controller from "./billing.controller.js";

const router = Router();
router.use(authenticate);

router.get("/me", requirePatient, controller.mine);
router.get("/me/:id", requirePatient, controller.getMine);

router.get("/", authorize("billing.view"), controller.list);
router.post("/", authorize("billing.create"), controller.create);
router.get("/charges/:id", authorize("billing.create"), controller.charges);
router.get("/:id", authorize("billing.view"), controller.get);
router.post("/:id/payments", authorize("billing.collect"), controller.pay);
router.post("/:id/refunds", authorize("billing.refund"), controller.refund);
router.post("/:id/void", authorize("billing.void"), controller.cancel);

export default router;
