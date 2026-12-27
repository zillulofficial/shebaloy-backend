import { Router } from "express";
import { z } from "zod";
import { PERMISSIONS, ROLES } from "../../config/permissions.js";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { audit } from "../audit-log/auditLog.service.js";
import { listRoles, updateRole } from "./role.service.js";

const router = Router();
router.use(authenticate, authorize("role.manage"));

router.get("/", async (_req, res) => {
  sendSuccess(res, await listRoles());
});

router.put("/:key", async (req, res) => {
  const { key } = z.object({ key: z.enum(ROLES) }).parse(req.params);
  const { permissions } = z.object({ permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length) }).parse(req.body);
  const { added, removed } = await updateRole(key, permissions);
  const changes = [added.length && `added ${added.join(", ")}`, removed.length && `removed ${removed.join(", ")}`].filter(Boolean).join("; ");
  if (changes) await audit(req, "role.update", `Changed the access of ${key.replace("_", " ")}: ${changes}`, { type: "role", id: key });
  sendSuccess(res, await listRoles(), "Access updated");
});

export default router;
