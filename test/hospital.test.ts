import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import * as models from "../src/modules/models.js";
import { createStaff } from "../src/modules/staff/staff.service.js";
import { addDays, DAYS, localDate } from "../src/utils/time.js";

const PASSWORD = "Testing123";
type Agent = ReturnType<typeof request.agent>;
const today = localDate();
const tomorrow = addDays(today, 1);

/** Signs in with a temporary password and replaces it, like a real first sign-in. */
async function signIn(phone: string, temporary: string) {
  const agent = client();
  await agent.post("/api/v1/auth/login").send({ identifier: phone, password: temporary }).expect(200);
  await agent.get("/api/v1/dashboard").expect(403);
  await agent.post("/api/v1/auth/change-password").send({ currentPassword: temporary, newPassword: PASSWORD }).expect(200);
  return agent;
}
const client = () => request.agent(app).set("x-shebaloy-client", "web");
async function register(phone: string, name: string) {
  const agent = client();
  await agent.post("/api/v1/auth/register").send({ name, phone, password: PASSWORD, gender: "male", dateOfBirth: "1990-05-01" }).expect(201);
  const me = await agent.get("/api/v1/patients/me").expect(200);
  return { agent, id: me.body.data._id as string };
}

let admin: Agent, desk: Agent, lab: Agent, doctor: Agent, otherDoctor: Agent;
let doctorId: string, otherDoctorId: string, testId: string;
let rafiq: { agent: Agent; id: string }, salma: { agent: Agent; id: string };

beforeAll(async () => {
  await connectDB();
  await mongoose.connection.dropDatabase();
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  const first = await createStaff({ name: "Admin", phone: "01700000001", designation: "Administrator", shift: "morning", loginRole: "admin" });
  admin = await signIn("01700000001", first.temporaryPassword!);
  const staff = async (phone: string, loginRole: string) => signIn(phone, (await admin.post("/api/v1/staff").send({ name: loginRole, phone, designation: "Officer", loginRole }).expect(201)).body.data.temporaryPassword);
  desk = await staff("01700000002", "receptionist");
  lab = await staff("01700000003", "lab_technician");

  const department = await admin.post("/api/v1/departments").send({ name: "Medicine", code: "MED" }).expect(201);
  const addDoctor = async (phone: string) => (await admin.post("/api/v1/doctors").send({ name: `Dr ${phone}`, phone, departmentId: department.body.data._id, specialization: "Medicine", qualifications: "MBBS", bmdcNo: "A-1", consultationFee: 80000 }).expect(201)).body.data;
  const one = await addDoctor("01710000001");
  const two = await addDoctor("01710000002");
  [doctorId, otherDoctorId] = [one.doctor._id, two.doctor._id];
  doctor = await signIn("01710000001", one.temporaryPassword);
  otherDoctor = await signIn("01710000002", two.temporaryPassword);
  for (const id of [doctorId, otherDoctorId]) await desk.put(`/api/v1/schedules/${id}`).send({ slotMinutes: 20, leaveDates: [addDays(today, 3)], weeklySchedule: DAYS.map((day) => ({ day, start: "09:00", end: "12:00" })) }).expect(200);
  testId = (await admin.post("/api/v1/lab/tests").send({ code: "CBC", name: "Blood count", category: "Blood", price: 40000 }).expect(201)).body.data._id;
  rafiq = await register("+880 1810-000001", "Rafiq");
  salma = await register("01810000002", "Salma");
});
afterAll(disconnectDB);

const book = (agent: Agent, time: string, date = tomorrow) => agent.post("/api/v1/appointments/me").send({ doctorId, date, time });

describe("access", () => {
  it("needs a sign-in, and blocks requests from other sites", async () => {
    await request(app).get("/api/v1/patients").expect(401);
    await request(app).post("/api/v1/auth/login").send({ identifier: "01700000001", password: PASSWORD }).expect(403);
  });
  it("keeps each role inside its own panel", async () => {
    await rafiq.agent.get("/api/v1/patients").expect(403);
    await rafiq.agent.get("/api/v1/dashboard").expect(403);
    await desk.get("/api/v1/staff").expect(403);
    await desk.get(`/api/v1/patients/${rafiq.id}/record`).expect(403);
    await doctor.get("/api/v1/billing").expect(403);
    await lab.get("/api/v1/patients").expect(403);
  });
  it("shows visitors doctors without contact details", async () => {
    const res = await request(app).get("/api/v1/public/directory").expect(200);
    expect(res.body.data.doctors).toHaveLength(2);
    expect(res.body.data.doctors[0]).not.toHaveProperty("phone");
  });
  it("locks an account after repeated wrong passwords", async () => {
    await register("01810000009", "Locked");
    const agent = client();
    for (let i = 0; i < 8; i++) await agent.post("/api/v1/auth/login").send({ identifier: "01810000009", password: "wrong" }).expect(401);
    await agent.post("/api/v1/auth/login").send({ identifier: "01810000009", password: PASSWORD }).expect(429);
  });
  it("signs out a removed staff member", async () => {
    const added = (await admin.post("/api/v1/staff").send({ name: "Temp", phone: "01700000009", designation: "Officer", loginRole: "receptionist" })).body.data;
    const temp = await signIn("01700000009", added.temporaryPassword);
    await admin.delete(`/api/v1/staff/${added.staff._id}`).expect(200);
    await temp.get("/api/v1/auth/me").expect(401);
  });
});

describe("booking", () => {
  it("gives one slot to one patient, even when two book at the same moment", async () => {
    const results = await Promise.all([book(rafiq.agent, "09:00"), book(salma.agent, "09:00")]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it("refuses leave days, odd times and past days", async () => {
    await book(rafiq.agent, "09:00", addDays(today, 3)).expect(409);
    await book(rafiq.agent, "09:07").expect(409);
    await book(rafiq.agent, "09:00", addDays(today, -1)).expect(409);
  });
  it("frees the slot after a cancellation, and hides other people's appointments", async () => {
    const mine = (await book(rafiq.agent, "10:00").expect(201)).body.data;
    await salma.agent.patch(`/api/v1/appointments/me/${mine._id}/status`).send({ status: "cancelled" }).expect(404);
    await rafiq.agent.patch(`/api/v1/appointments/me/${mine._id}/status`).send({ status: "confirmed" }).expect(409);
    await rafiq.agent.patch(`/api/v1/appointments/me/${mine._id}/status`).send({ status: "cancelled" }).expect(200);
    await book(salma.agent, "10:00").expect(201);
  });
});

describe("a full visit, from request to paid bill", () => {
  let id: string, orderId: string, invoiceId: string;

  it("goes from request to check-in", async () => {
    id = (await book(rafiq.agent, "11:00").expect(201)).body.data._id;
    await desk.patch(`/api/v1/appointments/${id}/status`).send({ status: "confirmed" }).expect(200);
    await desk.patch(`/api/v1/appointments/${id}/status`).send({ status: "checked_in" }).expect(409);
    // Bring the visit to today, so check-in is open
    await models.AppointmentModel.updateOne({ _id: id }, { date: today });
    const res = await desk.patch(`/api/v1/appointments/${id}/status`).send({ status: "checked_in" }).expect(200);
    expect(res.body.data.token).toBe(1);
  });
  it("lets only the right doctor see and treat the patient", async () => {
    await otherDoctor.get(`/api/v1/patients/${rafiq.id}/record`).expect(403);
    await otherDoctor.patch(`/api/v1/appointments/${id}/status`).send({ status: "in_consultation" }).expect(403);
    await doctor.put(`/api/v1/consultations/${id}`).send({ diagnosis: "Flu" }).expect(409);
    await doctor.patch(`/api/v1/appointments/${id}/status`).send({ status: "in_consultation" }).expect(200);
    orderId = (await doctor.post("/api/v1/lab/orders").send({ appointmentId: id, testIds: [testId] }).expect(201)).body.data._id;
    await doctor.put(`/api/v1/consultations/${id}`).send({ diagnosis: "Flu", notes: "staff only", medicines: [{ name: "Paracetamol" }], complete: true }).expect(200);
    await doctor.put(`/api/v1/consultations/${id}`).send({ diagnosis: "Changed" }).expect(409);
  });
  it("shows the patient the record, without staff notes or unfinished results", async () => {
    const before = (await rafiq.agent.get("/api/v1/patients/me/record").expect(200)).body.data;
    expect(before.consultations[0].diagnosis).toBe("Flu");
    expect(before.consultations[0]).not.toHaveProperty("notes");
    expect(before.prescriptions[0].medicines[0].name).toBe("Paracetamol");
    await salma.agent.get(`/api/v1/prescriptions/${before.prescriptions[0]._id}`).expect(404);
    await lab.put(`/api/v1/lab/orders/${orderId}/results`).send({ results: [{ testId, value: "13" }] }).expect(409);
    await lab.post(`/api/v1/lab/orders/${orderId}/collect`).expect(200);
    await lab.put(`/api/v1/lab/orders/${orderId}/results`).send({ results: [{ testId, value: "13" }] }).expect(200);
    const after = (await rafiq.agent.get("/api/v1/patients/me/record").expect(200)).body.data;
    expect(after.labOrders[0].results[0].value).toBe("13");
  });
  it("accepts real report files only", async () => {
    const upload = (body: Buffer) => doctor.post("/api/v1/documents").query({ patientId: rafiq.id, title: "Scan" }).set("Content-Type", "application/octet-stream").send(body);
    await upload(Buffer.from("<script>alert(1)</script>")).expect(400);
    const file = (await upload(Buffer.from("%PDF-1.4 test")).expect(201)).body.data;
    await rafiq.agent.get(`/api/v1/documents/${file._id}`).expect(200).expect("Content-Type", /pdf/);
    await salma.agent.get(`/api/v1/documents/${file._id}`).expect(404);
    await desk.get(`/api/v1/documents/${file._id}`).expect(403);
  });
  it("bills the visit and the test once, at our own prices", async () => {
    const charges = (await desk.get(`/api/v1/billing/charges/${rafiq.id}`).expect(200)).body.data;
    const sources = charges.map((c: { key: string }) => c.key);
    expect(sources.sort()).toEqual([`appointment:${id}`, `lab:${orderId}`]);
    const create = () => desk.post("/api/v1/billing").send({ patientId: rafiq.id, sources, discount: 20000 });
    const results = await Promise.all([create(), create()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const invoice = results.find((r) => r.status === 201)!.body.data;
    expect(invoice.total).toBe(100000);
    invoiceId = invoice._id;
  });
  it("never collects more than what is due", async () => {
    const pay = (amount: number) => desk.post(`/api/v1/billing/${invoiceId}/payments`).send({ amount, method: "cash" });
    const results = await Promise.all([pay(60000), pay(60000)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const paid = await pay(40000).expect(200);
    expect(paid.body.data).toMatchObject({ status: "paid", due: 0, paid: 100000 });
    await admin.post(`/api/v1/billing/${invoiceId}/void`).send({ reason: "Mistake" }).expect(409);
    await salma.agent.get(`/api/v1/billing/me/${invoiceId}`).expect(404);
  });
  it("allows several bills without visits, and shows the money in the report", async () => {
    for (let i = 0; i < 2; i++) await desk.post("/api/v1/billing").send({ patientId: salma.id, extras: [{ description: "Bandage", quantity: 1, unitPrice: 5000 }] }).expect(201);
    const report = (await admin.get("/api/v1/reports").query({ from: today, to: today }).expect(200)).body.data;
    expect(report.totals.received).toBe(100000);
    expect(report.byStatus.completed).toBe(1);
  });
});

describe("rooms", () => {
  it("gives one bed to one patient, and bills the stay after discharge", async () => {
    const room = (await admin.post("/api/v1/rooms").send({ roomNo: "101", type: "ward", floor: "1st", beds: 2, dailyRate: 80000 }).expect(201)).body.data;
    const admit = (patientId: string, bed: number) => desk.post("/api/v1/rooms/admissions").send({ patientId, roomId: room._id, bed });
    const admission = (await admit(salma.id, 1).expect(201)).body.data;
    await admit(rafiq.id, 1).expect(409);
    await admit(salma.id, 2).expect(409);
    await admin.patch(`/api/v1/rooms/${room._id}`).send({ roomNo: "101", type: "ward", floor: "1st", beds: 2, dailyRate: 80000, isActive: false }).expect(409);
    await desk.post(`/api/v1/rooms/admissions/${admission._id}/discharge`).expect(200);
    const charges = (await desk.get(`/api/v1/billing/charges/${salma.id}`).expect(200)).body.data;
    expect(charges[0]).toMatchObject({ quantity: 1, unitPrice: 80000 });
  });
});

describe("audit log", () => {
  it("records who opened a medical history", async () => {
    await doctor.get(`/api/v1/patients/${rafiq.id}/record`).expect(200);
    const logs = (await admin.get("/api/v1/audit-logs").query({ module: "record" }).expect(200)).body.data;
    expect(logs.items[0]).toMatchObject({ action: "record.view", actorRole: "doctor" });
  });
});
