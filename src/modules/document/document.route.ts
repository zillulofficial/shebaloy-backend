import express, { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, currentUser, requireAccess } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/appError.js";
import { fileType } from "../../utils/fileType.js";
import { idParam, objectId, required } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { assertPatientAccess, getPatient } from "../patient/patient.service.js";
import { DocumentModel } from "./document.model.js";

const router = Router();
router.use(authenticate);

// 4 MB, because the host we plan to use stops request bodies at 4.5 MB
router.post("/", authorize("document.upload"), express.raw({ type: "application/octet-stream", limit: "4mb" }), async (req, res) => {
  const user = currentUser(req);
  const { patientId, title } = z.object({ patientId: objectId, title: required(100) }).parse(req.query);
  await assertPatientAccess(user, patientId);
  const patient = await getPatient(patientId);
  const mimeType = fileType(req.body);
  if (!mimeType) throw new AppError(400, "Upload a PDF, JPG or PNG file");
  const document = await DocumentModel.create({ patientId, title, mimeType, size: req.body.length, data: req.body, uploadedBy: user.name });
  await audit(req, "document.upload", `Uploaded a report for ${patient.patientNo}`, { type: "document", id: document.id });
  sendSuccess(res, { _id: document._id, title, mimeType, size: document.size, uploadedBy: user.name, createdAt: document.createdAt }, "Report uploaded", 201);
});

router.get("/:id", async (req, res) => {
  const user = currentUser(req);
  const document = await DocumentModel.findById(idParam(req.params));
  if (!document) throw new AppError(404, "Report not found");
  if (user.role === "patient") {
    if (String(document.patientId) !== String(user.patientId)) throw new AppError(404, "Report not found");
  } else {
    requireAccess(req, "record.view");
    await assertPatientAccess(user, document.patientId);
    await audit(req, "document.view", "Opened a medical report", { type: "document", id: document.id });
  }
  const extension = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" }[document.mimeType];
  res.set({ "Content-Type": document.mimeType, "Content-Disposition": `inline; filename="report-${document.id}.${extension}"`, "Cache-Control": "private, no-store" });
  res.send(document.data);
});

export default router;
