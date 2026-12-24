import type { UserDoc } from "../modules/user/user.model.js";

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc;
      sessionId?: string;
    }
  }
}
export {};
