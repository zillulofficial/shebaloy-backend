import { Router } from "express";
import { authenticate, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { getDashboard } from "./dashboard.service.js";

const router = Router();

router.get("/", authenticate, async (req, res) => {
  const user = currentUser(req);
  if (user.role === "patient") throw new AppError(403, "For staff only");
  sendSuccess(res, await getDashboard(user, req.permissions ?? []));
});

export default router;
