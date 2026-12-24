import { addDays, localDate } from "../../utils/time.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { appointmentPeople } from "../appointment/appointment.service.js";
import { InvoiceModel } from "../billing/invoice.model.js";
import { DoctorModel } from "../doctor/doctor.model.js";
import { LabOrderModel } from "../lab/lab.model.js";
import { PatientModel } from "../patient/patient.model.js";
import { buildReport } from "../report/report.service.js";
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

/** The home page of each panel. */
export async function getDashboard(user: UserDoc) {
  const today = localDate();
  if (user.role === "admin") {
    const [patients, doctors, report, bedUse, unpaid, queue] = await Promise.all([PatientModel.countDocuments({ isArchived: false }), DoctorModel.countDocuments({ isActive: true }), buildReport(addDays(today, -29), today), beds(), outstanding(), appointmentsOn(today)]);
    return { patients, doctors, report, beds: bedUse, unpaid, queue };
  }
  if (user.role === "doctor") {
    const own = { doctorId: user.doctorId };
    const [queue, patients, upcoming, pendingLab] = await Promise.all([appointmentsOn(today, own), AppointmentModel.distinct("patientId", own), AppointmentModel.countDocuments({ ...own, date: { $gt: today }, holdsSlot: true }), LabOrderModel.countDocuments({ ...own, status: { $in: ["requested", "sample_collected"] } })]);
    return { queue, patients: patients.length, upcoming, pendingLab };
  }
  if (user.role === "receptionist") {
    const [queue, requests, bedUse, unpaid] = await Promise.all([appointmentsOn(today), AppointmentModel.find({ status: "requested", date: { $gte: today } }).sort({ date: 1, time: 1 }).limit(20).populate(appointmentPeople).lean(), beds(), outstanding()]);
    return { queue, requests, beds: bedUse, unpaid };
  }
  const [requested, collected, completed] = await Promise.all((["requested", "sample_collected", "completed"] as const).map((status) => LabOrderModel.countDocuments({ status })));
  return { requested, collected, completed };
}
