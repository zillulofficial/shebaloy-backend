import type { Request } from "express";
import { currentUser } from "../../middlewares/auth.middleware.js";
import { AuditLogModel } from "./auditLog.model.js";

/** Records who did what. `action` looks like "patient.create"; keep medical details out of the description. */
export async function audit(req: Request, action: string, description: string, target?: { type: string; id: unknown }) {
  const user = currentUser(req);
  await AuditLogModel.create({ actorId: user._id, actorName: user.name, actorRole: user.role, action, description, targetType: target?.type, targetId: target ? String(target.id) : undefined, ip: req.ip });
}
