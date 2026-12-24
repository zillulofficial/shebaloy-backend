import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import * as controller from "./doctor.controller.js";

const router = Router();
router.use(authenticate);

router.get("/me", controller.me);
router.patch("/me", controller.updateMe);
router.get("/", authorize("doctor.view"), controller.list);
router.get("/:id", authorize("doctor.view"), controller.get);
router.post("/", authorize("doctor.manage"), controller.create);
router.patch("/:id", authorize("doctor.manage"), controller.update);
router.delete("/:id", authorize("doctor.manage"), controller.remove);
router.post("/:id/restore", authorize("doctor.manage"), controller.restore);
router.post("/:id/login", authorize("doctor.manage"), controller.login);

export default router;
