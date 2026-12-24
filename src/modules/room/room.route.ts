import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { idParam } from "../../utils/query.js";
import { audit } from "../audit-log/auditLog.service.js";
import { RoomModel } from "./room.model.js";
import { admit, admitSchema, discharge, listRooms, roomSchema, updateRoom } from "./room.service.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("room.view"), async (_req, res) => {
  sendSuccess(res, await listRooms());
});
router.post("/", authorize("room.manage"), async (req, res) => {
  const room = await RoomModel.create(roomSchema.parse(req.body));
  await audit(req, "room.create", `Added room ${room.roomNo}`, { type: "room", id: room.id });
  sendSuccess(res, room, "Room added", 201);
});
router.patch("/:id", authorize("room.manage"), async (req, res) => {
  const room = await updateRoom(idParam(req.params), roomSchema.parse(req.body));
  await audit(req, "room.update", `Updated room ${room.roomNo}`, { type: "room", id: room.id });
  sendSuccess(res, room, "Room updated");
});
router.post("/admissions", authorize("room.allocate"), async (req, res) => {
  const admission = await admit(admitSchema.parse(req.body));
  await audit(req, "room.admit", `Gave a bed: ${admission.admissionNo}`, { type: "admission", id: admission.id });
  sendSuccess(res, admission, "Bed allocated", 201);
});
router.post("/admissions/:id/discharge", authorize("room.allocate"), async (req, res) => {
  const admission = await discharge(idParam(req.params));
  await audit(req, "room.discharge", `Discharged ${admission.admissionNo}`, { type: "admission", id: admission.id });
  sendSuccess(res, admission, "Patient discharged. The stay is ready to bill.");
});

export default router;
