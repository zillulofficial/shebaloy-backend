import { addDays, endOfDay, startOfDay, TIMEZONE } from "../../utils/time.js";
import { AppointmentModel } from "../appointment/appointment.model.js";
import { InvoiceModel } from "../billing/invoice.model.js";
import { PatientModel } from "../patient/patient.model.js";

const localDay = (field: string) => ({ $dateToString: { date: field, format: "%Y-%m-%d", timezone: TIMEZONE } });

/** Money received less money given back, grouped by day or by method. */
export function receivedBy(from: string, to: string, group: "day" | "method") {
  const at = { $gte: startOfDay(from), $lt: endOfDay(to) };
  const refunds = { $map: { input: { $ifNull: ["$refunds", []] }, in: { at: "$$this.at", method: "$$this.method", amount: { $multiply: ["$$this.amount", -1] } } } };
  return InvoiceModel.aggregate<{ _id: string; amount: number; refunded: number }>([
    { $match: { $or: [{ "payments.at": at }, { "refunds.at": at }] } },
    { $project: { moves: { $concatArrays: ["$payments", refunds] } } },
    { $unwind: "$moves" },
    { $match: { "moves.at": at } },
    { $group: { _id: group === "day" ? localDay("$moves.at") : "$moves.method", amount: { $sum: "$moves.amount" }, refunded: { $sum: { $max: [0, { $multiply: ["$moves.amount", -1] }] } } } },
    { $sort: { amount: -1 } },
  ]);
}

export async function buildReport(from: string, to: string) {
  const inRange = { date: { $gte: from, $lte: to } };
  const created = { $gte: startOfDay(from), $lt: endOfDay(to) };
  const [byStatus, byDay, byDepartment, byDoctor, revenueDays, methods, patientDays, billed] = await Promise.all([
    AppointmentModel.aggregate<{ _id: string; count: number }>([{ $match: inRange }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    AppointmentModel.aggregate<{ _id: string; count: number }>([{ $match: inRange }, { $group: { _id: "$date", count: { $sum: 1 } } }]),
    AppointmentModel.aggregate<{ name: string; count: number }>([{ $match: inRange }, { $group: { _id: "$departmentId", count: { $sum: 1 } } }, { $lookup: { from: "departments", localField: "_id", foreignField: "_id", as: "d" } }, { $project: { _id: 0, name: { $first: "$d.name" }, count: 1 } }, { $sort: { count: -1 } }]),
    AppointmentModel.aggregate<{ name: string; visits: number; completed: number }>([
      { $match: inRange },
      { $group: { _id: "$doctorId", visits: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } } } },
      { $lookup: { from: "doctors", localField: "_id", foreignField: "_id", as: "d" } },
      { $project: { _id: 0, name: { $first: "$d.name" }, visits: 1, completed: 1 } },
      { $sort: { visits: -1 } },
      { $limit: 10 },
    ]),
    receivedBy(from, to, "day"),
    receivedBy(from, to, "method"),
    PatientModel.aggregate<{ _id: string; count: number }>([{ $match: { createdAt: created } }, { $group: { _id: localDay("$createdAt"), count: { $sum: 1 } } }]),
    InvoiceModel.aggregate<{ total: number; due: number; count: number }>([{ $match: { createdAt: created, isActive: true } }, { $group: { _id: null, total: { $sum: "$total" }, due: { $sum: "$due" }, count: { $sum: 1 } } }]),
  ]);

  const appointments = new Map(byDay.map((d) => [d._id, d.count]));
  const revenue = new Map(revenueDays.map((d) => [d._id, d.amount]));
  const patients = new Map(patientDays.map((d) => [d._id, d.count]));
  const days: { date: string; appointments: number; patients: number; revenue: number }[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) days.push({ date, appointments: appointments.get(date) ?? 0, patients: patients.get(date) ?? 0, revenue: revenue.get(date) ?? 0 });

  const sum = (key: "appointments" | "patients" | "revenue") => days.reduce((total, day) => total + day[key], 0);
  return {
    from,
    to,
    totals: { appointments: sum("appointments"), patients: sum("patients"), received: sum("revenue"), refunded: revenueDays.reduce((total, day) => total + day.refunded, 0), billed: billed[0]?.total ?? 0, due: billed[0]?.due ?? 0, bills: billed[0]?.count ?? 0 },
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
    byDepartment,
    byDoctor,
    methods: methods.map((m) => ({ method: m._id, amount: m.amount })),
    days,
  };
}
