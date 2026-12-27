import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware.js";
import { authRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import * as controller from "./auth.controller.js";

const router = Router();

router.post("/register", authRateLimiter, controller.register);
router.get("/channels", controller.channels);
router.post("/code", authRateLimiter, controller.sendCode);
router.post("/code/verify", authRateLimiter, controller.verifyCode);
router.post("/setup", authRateLimiter, controller.setup);
router.post("/reset", authRateLimiter, controller.reset);
router.post("/login", authRateLimiter, controller.login);
router.post("/logout", authenticate, controller.logout);
router.get("/me", authenticate, controller.me);
router.post("/change-password", authRateLimiter, authenticate, controller.changePassword);

export default router;
