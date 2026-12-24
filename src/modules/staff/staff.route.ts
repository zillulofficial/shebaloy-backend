import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import * as controller from "./staff.controller.js";

const router = Router();
router.use(authenticate, authorize("staff.manage"));

router.get("/", controller.list);
router.post("/", controller.create);
router.patch("/:id", controller.update);
router.delete("/:id", controller.remove);
router.post("/:id/restore", controller.restore);
router.post("/:id/login", controller.login);

export default router;
