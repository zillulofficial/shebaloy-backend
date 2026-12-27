import type { Permission } from "../config/permissions.js";
import type { UserDoc } from "../modules/user/user.model.js";

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc;
      /** What the role of this user may do right now. */
      permissions?: readonly Permission[];
      sessionId?: string;
    }
  }
}
export {};
