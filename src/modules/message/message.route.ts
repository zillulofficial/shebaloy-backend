import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, currentUser } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { idParam, listQuery, paginate, searchFilter } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { MessageModel } from "./message.model.js";

const messageListQuery = listQuery.extend({ done: z.enum(["true", "false"]).optional() });

// Visitors send theirs to /public/messages
const router = Router();
router.use(authenticate, authorize("message.manage"));

router.get("/", async (req, res) => {
  const { done, search, ...page } = messageListQuery.parse(req.query);
  sendSuccess(res, await paginate(MessageModel, { ...(done && { isDone: done === "true" }), ...searchFilter(search, ["name", "phone", "message"]) }, page));
});

router.patch("/:id", async (req, res) => {
  const { isDone } = z.object({ isDone: z.boolean() }).parse(req.body);
  const message = await MessageModel.findByIdAndUpdate(idParam(req.params), isDone ? { isDone, doneBy: currentUser(req).name } : { isDone, $unset: { doneBy: 1 } }, { returnDocument: "after" });
  if (!message) throw new AppError(404, "Message not found");
  await audit(req, "message.update", `Marked the website message of ${message.name} as ${isDone ? "answered" : "open"}`, { type: "message", id: message.id });
  sendSuccess(res, message, isDone ? "Marked as answered" : "Opened again");
});

export default router;
