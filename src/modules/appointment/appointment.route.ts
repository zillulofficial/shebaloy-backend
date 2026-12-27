import { Router } from "express";
import { authenticate, authorize, requirePatient } from "../../middlewares/auth.middleware.js";
import * as controller from "./appointment.controller.js";

const router = Router();
router.use(authenticate);

router.get("/me", requirePatient, controller.mine);
router.post("/me", requirePatient, controller.bookMine);
router.patch("/me/:id/status", requirePatient, controller.setStatus);

router.get("/", authorize("appointment.view"), controller.list);
router.post("/", authorize("appointment.book"), controller.bookAtDesk);
router.get("/:id", authorize("appointment.view"), controller.get);
router.patch("/:id/move", authorize("appointment.manage"), controller.move);
router.patch("/:id/status", authorize("appointment.manage", "consultation.write"), controller.setStatus);

export default router;
