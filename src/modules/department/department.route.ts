import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import * as controller from "./department.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", controller.list);
router.post("/", authorize("department.manage"), controller.create);
router.patch("/:id", authorize("department.manage"), controller.update);

export default router;
