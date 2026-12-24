import type { Permission } from "../../config/permissions.js";
import { addDays, localDate } from "../../utils/time.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { appointmentPeople } from "../appointment/appointment.service.js";
import { AuditLogModel } from "../audit-log/auditLog.model.js";
import { InvoiceModel } from "../billing/invoice.model.js";
import { DepartmentModel } from "../department/department.model.js";
import { DoctorModel } from "../doctor/doctor.model.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PatientModel } from "../patient/patient.model.js";
import { treatedBy } from "../patient/patient.service.js";
import { buildReport, receivedBy } from "../report/report.service.js";
import { AdmissionModel, RoomModel } from "../room/room.model.js";
import type { UserDoc } from "../user/user.model.js";

const appointmentsOn = (date: string, extra = {}) => AppointmentModel.find({ date, status: { $nin: ["cancelled"] }, ...extra }).sort({ time: 1 }).limit(100).populate(appointmentPeople).lean();

async function beds() {
  const [rooms, used] = await Promise.all([RoomModel.aggregate<{ beds: number }>([{ $match: { isActive: true } }, { $group: { _id: null, beds: { $sum: "$beds" } } }]), AdmissionModel.countDocuments({ isActive: true })]);
  return { total: rooms[0]?.beds ?? 0, used };
}

const outstanding = async () => {
  const [row] = await InvoiceModel.aggregate<{ due: number; count: number }>([{ $match: { status: { $in: ["unpaid", "partial"] } } }, { $group: { _id: null, due: { $sum: "$due" }, count: { $sum: 1 } } }]);
  return { due: row?.due ?? 0, count: row?.count ?? 0 };
};

/** The last changes. Sign-ins and opened records stay in the audit log itself. */
const latestActivity = () => AuditLogModel.find({ action: { $not: /^(auth|record)\.|\.view$/ } }).sort({ createdAt: -1 }).limit(6).select("actorName description createdAt").lean();

/** The home page follows what the person may do, so a changed role still gets a home that fits. */
export async function getDashboard(user: UserDoc, permissions: readonly Permission[]) {
  const today = localDate();
  const has = (p: Permission) => permissions.includes(p);
  if (user.role === "doctor") {
    const own = { doctorId: user.doctorId };
    const [queue, patients, upcoming, pendingLab] = await Promise.all([appointmentsOn(today, own), AppointmentModel.distinct("patientId", treatedBy(user)), AppointmentModel.countDocuments({ ...own, date: { $gt: today }, holdsSlot: true }), LabOrderModel.countDocuments({ ...own, status: { $in: ["requested", "sample_collected"] } })]);
    return { kind: "doctor", queue, patients: patients.length, upcoming, pendingLab };
  }
  if (has("lab.process") && !has("appointment.view")) {
    const [requested, collected, completed] = await Promise.all((["requested", "sample_collected", "completed"] as const).map((status) => LabOrderModel.countDocuments({ status })));
    return { kind: "lab", requested, collected, completed };
  }
  if (["report.view", "appointment.view", "billing.view", "room.view"].every((p) => has(p as Permission))) {
    const [patients, doctors, departments, report, bedUse, unpaid, queue, activity] = await Promise.all([PatientModel.countDocuments({ isArchived: false }), DoctorModel.countDocuments({ isActive: true }), DepartmentModel.countDocuments({ isActive: true }), buildReport(addDays(today, -29), today), beds(), outstanding(), appointmentsOn(today), has("audit.view") ? latestActivity() : undefined]);
    return { kind: "overview", patients, doctors, departments, report, beds: bedUse, unpaid, queue, activity };
  }
  const [queue, requests, bedUse, unpaid, received] = await Promise.all([
    has("appointment.view") ? appointmentsOn(today) : undefined,
    has("appointment.manage") ? AppointmentModel.find({ status: "requested", date: { $gte: today } }).sort({ date: 1, time: 1 }).limit(20).populate(appointmentPeople).lean() : undefined,
    has("room.view") ? beds() : undefined,
    has("billing.view") ? outstanding() : undefined,
    has("billing.view") ? receivedBy(today, today, "method") : undefined,
  ]);
  return { kind: "desk", queue, requests, beds: bedUse, unpaid, received: received?.map((r) => ({ method: r._id, amount: r.amount })) };
}
