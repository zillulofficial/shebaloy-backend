import { Router } from "express";
import { authenticate, authorize, requirePatient } from "../../middlewares/auth.middleware.js";
import * as controller from "./patient.controller.js";

const router = Router();
router.use(authenticate);

router.get("/me", requirePatient, controller.me);
router.patch("/me", requirePatient, controller.updateMe);
router.get("/me/record", requirePatient, controller.myRecord);

router.get("/", authorize("patient.view"), controller.list);
router.post("/", authorize("patient.create"), controller.create);
router.get("/:id", authorize("patient.view"), controller.get);
router.patch("/:id", authorize("patient.update"), controller.update);
router.delete("/:id", authorize("patient.delete"), controller.remove);
router.post("/:id/restore", authorize("patient.delete"), controller.restore);
router.post("/:id/login", authorize("patient.update"), controller.login);
router.get("/:id/record", authorize("record.view"), controller.record);

export default router;
