import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import * as controller from "./lab.controller.js";

const router = Router();
router.use(authenticate);

router.get("/tests", authorize("lab.order", "lab.process", "lab.catalog"), controller.listTests);
router.post("/tests", authorize("lab.catalog"), controller.createTest);
router.patch("/tests/:id", authorize("lab.catalog"), controller.updateTest);
router.get("/orders", authorize("lab.order", "lab.process"), controller.listOrders);
router.post("/orders", authorize("lab.order"), controller.createOrder);
router.post("/orders/:id/collect", authorize("lab.process"), controller.collect);
router.put("/orders/:id/results", authorize("lab.process"), controller.results);
router.post("/orders/:id/cancel", authorize("lab.order", "lab.process"), controller.cancel);

export default router;
