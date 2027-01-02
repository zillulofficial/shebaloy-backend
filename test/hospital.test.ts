import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import * as models from "../src/modules/models.js";
import { channels } from "../src/utils/notify.js";
import { createStaff } from "../src/modules/staff/staff.service.js";
import { addDays, DAYS, localDate } from "../src/utils/time.js";

// Pretend gateways: what they were told, and what they answer about a payment
const gateway = vi.hoisted(() => {
  Object.assign(process.env, { SMS_API_KEY: "test", EMAIL_USER: "", EMAIL_APP_PASSWORD: "", SSLCOMMERZ_STORE_ID: "store", SSLCOMMERZ_STORE_PASSWORD: "secret", STRIPE_SECRET_KEY: "sk_test_x" });
  return { started: [] as URLSearchParams[], paid: new Map<string, { amount: number; currency?: string }>(), down: false };
});
vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
  if (gateway.down) throw new Error("offline");
  const url = new URL(input);
  const reply = (body: object) => new Response(JSON.stringify(body));
  if (init?.method === "POST") {
    const body = init.body as URLSearchParams;
    gateway.started.push(body);
    return url.host === "api.stripe.com" ? reply({ id: `cs_${body.get("client_reference_id")}`, url: "https://stripe.example/pay" }) : reply({ status: "SUCCESS", GatewayPageURL: "https://ssl.example/pay" });
  }
  if (url.host === "api.stripe.com") {
    const id = url.pathname.split("/").at(-1)!.slice(3);
    const paid = gateway.paid.get(id);
    return reply({ id: `cs_${id}`, client_reference_id: id, status: paid ? "complete" : "open", payment_status: paid ? "paid" : "unpaid", amount_total: paid?.amount, currency: paid?.currency ?? "bdt", payment_intent: "pi_1" });
  }
  const id = url.searchParams.get("val_id")?.slice(4) ?? url.searchParams.get("tran_id")!;
  const paid = gateway.paid.get(id);
  const found = paid ? { status: "VALID", tran_id: id, amount: (paid.amount / 100).toFixed(2), currency_type: paid.currency ?? "BDT", bank_tran_id: "B1" } : { status: "FAILED", tran_id: id };
  return reply(url.pathname.includes("merchantTransID") ? { element: [found] } : found);
});

// Codes are caught here in place of being sent
const sent = vi.hoisted(() => [] as { channel: string; to: string; text: string }[]);
vi.mock("../src/utils/notify.js", async (original) => ({
  ...(await original<object>()),
  notify: async (channel: string, to: string, { text }: { text: string }) => {
    if (to.startsWith("bounce")) throw new (await import("../src/utils/appError.js")).AppError(502, "The email could not be sent");
    sent.push({ channel, to, text });
  },
}));
const codeFor = (to: string) => /code[^\d]*(\d{6})/.exec(sent.filter((s) => s.to === to).at(-1)!.text)![1]!;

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
const ask = (phone: string, name: string, more: object = {}) => client().post("/api/v1/auth/register").send({ name, phone, gender: "male", dateOfBirth: "1990-05-01", channel: "sms", ...more });
async function requestId(phone: string) {
  return (await admin.get("/api/v1/account-requests").query({ search: phone }).expect(200)).body.data.items[0]._id as string;
}
/** The whole way in: ask, approval, code, username and password. */
async function register(phone: string, name: string) {
  const agent = client();
  await ask(phone, name).expect(201);
  await admin.post(`/api/v1/account-requests/${await requestId(phone)}/approve`).expect(200);
  const { ticket } = (await agent.post("/api/v1/auth/code/verify").send({ purpose: "setup", identifier: phone, code: codeFor(phone) }).expect(200)).body.data;
  await agent.post("/api/v1/auth/setup").send({ ticket, username: name, password: PASSWORD }).expect(201);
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
  const first = await createStaff({ name: "Admin", phone: "01700000001", designation: "Administrator", shift: "morning", loginRole: "super_admin" });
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
  rafiq = await register("01810000001", "Rafiq");
  salma = await register("01810000002", "Salma");
});
afterAll(disconnectDB);

const book = (agent: Agent, time: string, date = tomorrow) => agent.post("/api/v1/appointments/me").send({ doctorId, date, time });

describe("diagnosis codes", () => {
  it("finds codes by name or number, for doctors only", async () => {
    const find = (agent: Agent, search: string) => agent.get("/api/v1/consultations/icd10").query({ search });
    expect((await find(doctor, "type 2 kidney").expect(200)).body.data).toEqual([]);
    expect((await find(doctor, "blood pressure").expect(200)).body.data[0].code).toBe("I10");
    expect((await find(doctor, "e11.9").expect(200)).body.data).toHaveLength(1);
    await find(desk, "fever").expect(403);
  });
});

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
  it("lists lab prices, and keeps messages from the contact form for the desk", async () => {
    expect((await request(app).get("/api/v1/public/lab-tests").expect(200)).body.data[0]).toMatchObject({ code: "CBC", price: 40000 });
    const send = (body: object) => client().post("/api/v1/public/messages").send(body);
    await send({ name: "Karim", phone: "123", message: "Hello" }).expect(400);
    await send({ name: "Karim", phone: "01812345678", message: "Are you open on Friday?" }).expect(201);
    await request(app).get("/api/v1/messages").expect(401);
    await doctor.get("/api/v1/messages").expect(403);
    const open = async () => (await desk.get("/api/v1/messages").query({ done: "false" }).expect(200)).body.data.items;
    const [message] = await open();
    expect(message).toMatchObject({ name: "Karim", isDone: false });
    await desk.patch(`/api/v1/messages/${message._id}`).send({ isDone: true }).expect(200);
    expect(await open()).toHaveLength(0);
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

describe("accounts", () => {
  const verify = (purpose: string, identifier: string, code: string) => client().post("/api/v1/auth/code/verify").send({ purpose, identifier, code });
  const wrongFor = (code: string) => (code === "000000" ? "111111" : "000000");

  it("makes no account before an administrator approves", async () => {
    await ask("+880 1810-000020", "Waiting").expect(201);
    await ask("01810000020", "Waiting").expect(409);
    await ask("01810000001", "Taken").expect(409);
    await ask("01810000021", "No email", { channel: "email" }).expect(400);
    const before = sent.length;
    await client().post("/api/v1/auth/code").send({ purpose: "setup", identifier: "01810000020", channel: "sms" }).expect(200);
    expect(sent).toHaveLength(before);
    await desk.get("/api/v1/account-requests").expect(403);
  });
  it("lets one administrator decide once, and a rejected person can ask again", async () => {
    const id = await requestId("01810000020");
    const results = await Promise.all([admin.post(`/api/v1/account-requests/${id}/reject`).send({ reason: "Test" }), admin.post(`/api/v1/account-requests/${id}/approve`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    await ask("01810000022", "Again").expect(201);
    await admin.post(`/api/v1/account-requests/${await requestId("01810000022")}/reject`).send({}).expect(200);
    await ask("01810000022", "Again").expect(201);
  });
  it("sends the code where the person asked, and stops guessing after five tries", async () => {
    await ask("01810000023", "Mail", { channel: "email", email: "mail@example.com" }).expect(201);
    await admin.post(`/api/v1/account-requests/${await requestId("01810000023")}/approve`).expect(200);
    const code = codeFor("mail@example.com");
    for (let i = 0; i < 5; i++) await verify("setup", "mail@example.com", wrongFor(code)).expect(400);
    await verify("setup", "mail@example.com", code).expect(400);
  });
  it("signs in by username, and keeps usernames unique", async () => {
    await client().post("/api/v1/auth/login").send({ identifier: "RAFIQ", password: PASSWORD }).expect(200);
    await ask("01810000024", "Twin").expect(201);
    await admin.post(`/api/v1/account-requests/${await requestId("01810000024")}/approve`).expect(200);
    const { ticket } = (await verify("setup", "01810000024", codeFor("01810000024")).expect(200)).body.data;
    const setup = (username: string) => client().post("/api/v1/auth/setup").send({ ticket, username, password: PASSWORD });
    await setup("rafiq").expect(409);
    await setup("twin.two").expect(201);
    await setup("twin.three").expect(400);
  });
  it("resets a forgotten password with a code, once, and signs other devices out", async () => {
    const { agent } = await register("01810000025", "Forgetful");
    const send = (identifier: string) => client().post("/api/v1/auth/code").send({ purpose: "reset", identifier, channel: "sms" }).expect(200);
    const unknown = await send("nobody.here");
    const known = await send("forgetful");
    expect(known.body).toEqual(unknown.body);
    const before = sent.length;
    await send("forgetful");
    expect(sent).toHaveLength(before);
    const code = codeFor("01810000025");
    await verify("setup", "01810000025", code).expect(400);
    const { ticket } = (await verify("reset", "forgetful", code).expect(200)).body.data;
    await verify("reset", "forgetful", code).expect(400);
    await client().post("/api/v1/auth/reset").send({ ticket, password: "Another456" }).expect(200);
    await client().post("/api/v1/auth/reset").send({ ticket, password: "Another789" }).expect(400);
    await agent.get("/api/v1/auth/me").expect(401);
    await client().post("/api/v1/auth/login").send({ identifier: "forgetful", password: PASSWORD }).expect(401);
    await client().post("/api/v1/auth/login").send({ identifier: "forgetful", password: "Another456" }).expect(200);
  });
});

describe("while SMS is not set up", () => {
  it("offers email only, and moves an older SMS request to email", async () => {
    channels.sms = false;
    try {
      expect((await client().get("/api/v1/auth/channels").expect(200)).body.data).toEqual({ sms: false, email: true });
      await ask("01810000041", "By text").expect(400);
      await client().post("/api/v1/auth/code").send({ purpose: "reset", identifier: "rafiq", channel: "sms" }).expect(400);
      await models.AccountRequestModel.create({ name: "Older", phone: "01810000042", email: "older@example.com", gender: "male", dateOfBirth: "1990-05-01", channel: "sms" });
      await admin.post(`/api/v1/account-requests/${await requestId("01810000042")}/approve`).expect(200);
      expect(sent.at(-1)).toMatchObject({ channel: "email", to: "older@example.com" });
    } finally {
      channels.sms = true;
    }
  });
});

describe("credentials page", () => {
  const accounts = async (agent: Agent, query: object = {}) => (await agent.get("/api/v1/accounts").query(query).expect(200)).body.data.items as { _id: string; phone: string; username?: string }[];

  it("lists every login without anything secret, for administrators only", async () => {
    for (const agent of [desk, doctor, lab, rafiq.agent]) await agent.get("/api/v1/accounts").expect(403);
    const [found] = await accounts(admin, { search: "rafiq" });
    expect(found).toMatchObject({ phone: "01810000001", username: "rafiq" });
    expect(found).not.toHaveProperty("passwordHash");
    const all = (await admin.get("/api/v1/accounts/export").query({ role: "patient" }).expect(200)).body.data;
    expect(all.length).toBeGreaterThan(1);
    expect(JSON.stringify(all)).not.toMatch(/scrypt|passwordHash/);
  });
  it("replaces a password, and signs that person out", async () => {
    const { agent } = await register("01810000030", "Lost");
    const [lost] = await accounts(admin, { search: "01810000030" });
    const access = (await admin.post(`/api/v1/accounts/${lost!._id}/password`).expect(200)).body.data;
    expect(access).toMatchObject({ name: "Lost", username: "lost", phone: "01810000030" });
    await agent.get("/api/v1/auth/me").expect(401);
    await client().post("/api/v1/auth/login").send({ identifier: "lost", password: PASSWORD }).expect(401);
    const back = (await client().post("/api/v1/auth/login").send({ identifier: "lost", password: access.temporaryPassword }).expect(200)).body.data;
    expect(back.mustChangePassword).toBe(true);
  });
  it("leaves administrators to the super admin, and nobody resets themselves", async () => {
    const add = async (phone: string) => (await admin.post("/api/v1/staff").send({ name: "Manager", phone, designation: "Manager", loginRole: "admin" }).expect(201)).body.data.temporaryPassword;
    const manager = await signIn("01700000021", await add("01700000021"));
    await add("01700000022");
    const idOf = async (phone: string) => (await accounts(admin, { search: phone }))[0]!._id;
    const give = async (agent: Agent, phone: string) => agent.post(`/api/v1/accounts/${await idOf(phone)}/password`);
    expect((await give(manager, "01700000022")).status).toBe(403);
    expect((await give(manager, "01700000001")).status).toBe(403);
    expect((await give(manager, "01700000021")).status).toBe(400);
    expect((await give(admin, "01700000022")).status).toBe(200);
    // The Staff page follows the same rule
    const { items } = (await admin.get("/api/v1/staff").query({ search: "01700000022" }).expect(200)).body.data;
    const other = `/api/v1/staff/${items[0]._id}`;
    const person = { name: "Manager", phone: "01700000022", designation: "Manager" };
    await manager.post(`${other}/login`).expect(403);
    await manager.patch(other).send({ ...person, loginRole: "nurse" }).expect(403);
    await manager.delete(other).expect(403);
    await manager.post("/api/v1/staff").send({ ...person, phone: "01700000023", loginRole: "admin" }).expect(403);
    await manager.post("/api/v1/staff").send({ ...person, phone: "01700000023", loginRole: "nurse" }).expect(201);
    await admin.post(`${other}/login`).expect(200);
  });
});

describe("accounts made by an administrator", () => {
  const nurse = { role: "nurse", name: "Nadia", phone: "01700000051", email: "nadia@example.com", designation: "Nurse", shift: "morning" };
  const patient = { role: "patient", name: "Karim", phone: "01810000051", email: "karim@example.com", gender: "male", dateOfBirth: "1990-05-01" };
  const create = (agent: Agent, body: object) => agent.post("/api/v1/accounts").send(body);
  const login = (identifier: string, password: string) => client().post("/api/v1/auth/login").send({ identifier, password });

  it("emails the administrator's password, which must be changed at the first sign-in", async () => {
    const made = (await create(admin, { ...nurse, mode: "direct", password: "Welcome123" }).expect(201)).body;
    expect(made.data).toMatchObject({ name: "Nadia", isInvited: false });
    expect(JSON.stringify(made)).not.toContain("Welcome123");
    expect(sent.at(-1)).toMatchObject({ channel: "email", to: "nadia@example.com" });
    expect(sent.at(-1)!.text).toContain("Welcome123");
    const agent = await signIn("01700000051", "Welcome123");
    expect((await agent.get("/api/v1/auth/me").expect(200)).body.data.role).toBe("nurse");
    await login("01700000051", "Welcome123").expect(401);
    const logs = JSON.stringify((await admin.get("/api/v1/audit-logs").query({ search: "Nadia" }).expect(200)).body);
    expect(logs).not.toContain("Welcome123");
  });
  it("lets an invited person in only with the emailed code", async () => {
    const made = (await create(admin, { ...patient, mode: "verify" }).expect(201)).body.data;
    expect(made.isInvited).toBe(true);
    const code = codeFor("karim@example.com");
    const [account] = (await admin.get("/api/v1/accounts").query({ search: "karim@example.com" }).expect(200)).body.data.items;
    expect(account.isInvited).toBe(true);
    await admin.post(`/api/v1/accounts/${account._id}/invitation`).expect(429);
    const agent = client();
    const { ticket } = (await agent.post("/api/v1/auth/code/verify").send({ purpose: "setup", identifier: "01810000051", code }).expect(200)).body.data;
    const setup = (username: string) => agent.post("/api/v1/auth/setup").send({ ticket, username, password: PASSWORD });
    await setup("rafiq").expect(409);
    await setup("karim.k").expect(201);
    await setup("karim.l").expect(400);
    await agent.get("/api/v1/patients/me").expect(200);
    await login("karim.k", PASSWORD).expect(200);
    await admin.post(`/api/v1/accounts/${account._id}/invitation`).expect(409);
  });
  it("lets an administrator give a waiting person a password, which ends the invitation", async () => {
    await create(admin, { ...patient, phone: "01810000052", email: "late@example.com", mode: "verify" }).expect(201);
    const code = codeFor("late@example.com");
    const [account] = (await admin.get("/api/v1/accounts").query({ search: "late@example.com" }).expect(200)).body.data.items;
    const { temporaryPassword } = (await admin.post(`/api/v1/accounts/${account._id}/password`).expect(200)).body.data;
    await client().post("/api/v1/auth/code/verify").send({ purpose: "setup", identifier: "late@example.com", code }).expect(400);
    await login("late@example.com", temporaryPassword).expect(200);
  });
  it("keeps the account when the email fails, and says so", async () => {
    const made = (await create(admin, { ...nurse, phone: "01700000052", email: "bounce@example.com", mode: "direct", password: "Welcome123" }).expect(201)).body.data;
    expect(made.problem).toBe("The email could not be sent");
    await login("01700000052", "Welcome123").expect(200);
  });
  it("asks for an email and a good password, and refuses details in use without leaving a profile behind", async () => {
    await create(admin, { ...nurse, phone: "01700000053", email: "", mode: "direct", password: "Welcome123" }).expect(400);
    await create(admin, { ...nurse, phone: "01700000053", email: "new@example.com", mode: "direct", password: "short" }).expect(400);
    await create(admin, { ...nurse, phone: "01700000053", mode: "direct", password: "Welcome123" }).expect(409);
    expect((await admin.get("/api/v1/staff").query({ search: "01700000053" }).expect(200)).body.data.total).toBe(0);
  });
  it("leaves administrators to the super admin", async () => {
    const manager = await signIn("01700000021", (await admin.post(`/api/v1/accounts/${(await admin.get("/api/v1/accounts").query({ search: "01700000021" })).body.data.items[0]._id}/password`).expect(200)).body.data.temporaryPassword);
    const direct = { ...nurse, mode: "direct", password: "Welcome123" };
    await create(manager, { ...direct, phone: "01700000054", email: "a@example.com", role: "admin" }).expect(403);
    await create(manager, { ...direct, phone: "01700000054", email: "a@example.com" }).expect(201);
    await create(admin, { ...direct, phone: "01700000055", email: "b@example.com", role: "admin" }).expect(201);
    await create(desk, { ...patient, phone: "01810000055", email: "c@example.com", mode: "verify" }).expect(403);
  });
  it("makes a doctor with a profile", async () => {
    const department = (await admin.get("/api/v1/departments").expect(200)).body.data[0]._id;
    const doctorInput = { role: "doctor", name: "Dr. New", phone: "01700000056", email: "dr.new@example.com", departmentId: department, specialization: "Medicine", qualifications: "MBBS", bmdcNo: "T-56", experienceYears: 1, consultationFee: 50_000 };
    await create(admin, { ...doctorInput, mode: "direct", password: "Welcome123" }).expect(201);
    const agent = await signIn("01700000056", "Welcome123");
    expect((await agent.get("/api/v1/doctors/me").expect(200)).body.data.bmdcNo).toBe("T-56");
  });
});

describe("deleting an account for good", () => {
  const idOf = async (phone: string) => (await admin.get("/api/v1/accounts").query({ search: phone }).expect(200)).body.data.items[0]?._id as string;
  const nurse = { role: "nurse", name: "Gone", phone: "01700000061", email: "gone@example.com", designation: "Nurse", shift: "morning", mode: "direct", password: "Welcome123" };

  it("takes a closed staff account and its profile away, and frees the number and email", async () => {
    await admin.post("/api/v1/accounts").send(nurse).expect(201);
    const agent = await signIn(nurse.phone, nurse.password);
    const staffId = (await admin.get("/api/v1/staff").query({ search: nurse.phone }).expect(200)).body.data.items[0]._id;
    await admin.delete(`/api/v1/staff/${staffId}`).expect(200);
    await admin.post("/api/v1/accounts").send(nurse).expect(409);
    const id = await idOf(nurse.phone);
    expect((await admin.delete(`/api/v1/accounts/${id}`).expect(200)).body.data.profileKept).toBe(false);
    await agent.get("/api/v1/auth/me").expect(401);
    expect((await admin.get("/api/v1/staff").query({ search: nurse.phone }).expect(200)).body.data.total).toBe(0);
    await admin.delete(`/api/v1/accounts/${id}`).expect(404);
    await admin.post("/api/v1/accounts").send(nurse).expect(201);
  });
  it("works on an active administrator, but only for a super admin and never on yourself", async () => {
    await admin.post("/api/v1/accounts").send({ ...nurse, role: "admin", phone: "01700000062", email: "boss@example.com" }).expect(201);
    const manager = await signIn("01700000062", nurse.password);
    await manager.delete(`/api/v1/accounts/${await idOf(nurse.phone)}`).expect(403);
    await desk.delete(`/api/v1/accounts/${await idOf(nurse.phone)}`).expect(403);
    await admin.delete(`/api/v1/accounts/${await idOf("01700000001")}`).expect(400);
    await admin.delete(`/api/v1/accounts/${await idOf("01700000062")}`).expect(200);
    await manager.get("/api/v1/dashboard").expect(401);
  });
  it("keeps a doctor and a patient with appointments, without a login", async () => {
    const departmentId = (await admin.get("/api/v1/departments").expect(200)).body.data[0]._id;
    const made = (await admin.post("/api/v1/doctors").send({ name: "Dr. Leaving", phone: "01700000063", departmentId, specialization: "Medicine", qualifications: "MBBS", bmdcNo: "T-63", experienceYears: 1, consultationFee: 50_000 }).expect(201)).body.data;
    const leaving = made.doctor._id as string;
    const visitor = await register("01810000063", "visitor");
    const appointment = await models.AppointmentModel.create({ appointmentNo: "A-DELETE", patientId: visitor.id, doctorId: leaving, departmentId, date: addDays(today, 9), time: "09:00", reason: "Fever", fee: 50_000, bookedBy: "desk", status: "confirmed" });

    expect((await admin.delete(`/api/v1/accounts/${await idOf("01700000063")}`).expect(200)).body.data).toEqual({ profileKept: true, openAppointments: 1 });
    expect((await admin.get(`/api/v1/doctors/${leaving}`).expect(200)).body.data.isActive).toBe(false);
    await client().post("/api/v1/auth/login").send({ identifier: "01700000063", password: made.temporaryPassword }).expect(401);

    expect((await admin.delete(`/api/v1/accounts/${await idOf("01810000063")}`).expect(200)).body.data.profileKept).toBe(true);
    await visitor.agent.get("/api/v1/patients/me").expect(401);
    await admin.get(`/api/v1/patients/${visitor.id}`).expect(200);

    // Both can come back later with a new login
    await admin.post(`/api/v1/doctors/${leaving}/restore`).expect(200);
    const again = (await admin.post(`/api/v1/doctors/${leaving}/login`).expect(200)).body.data.temporaryPassword;
    await signIn("01700000063", again);
    await appointment.deleteOne();
    await admin.delete(`/api/v1/accounts/${await idOf("01700000063")}`).expect(200);
    await admin.get(`/api/v1/doctors/${leaving}`).expect(404);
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

  it("moves an open appointment to another doctor or time", async () => {
    const date = addDays(today, 5);
    const book = async (patientId: string, time: string) => (await desk.post("/api/v1/appointments").send({ patientId, doctorId, date, time }).expect(201)).body.data;
    const [first, second] = [await book(rafiq.id, "09:00"), await book(salma.id, "09:20")];
    const move = (agent: Agent, id: string, to: object) => agent.patch(`/api/v1/appointments/${id}/move`).send({ doctorId, date, time: "09:40", ...to });
    await move(doctor, first._id, {}).expect(403);
    await move(rafiq.agent, first._id, {}).expect(403);
    await move(desk, first._id, { time: "09:20" }).expect(409);
    await move(desk, first._id, { date: addDays(today, 3) }).expect(409);
    const results = await Promise.all([move(desk, first._id, {}), move(desk, second._id, {})]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const other = await move(desk, first._id, { doctorId: otherDoctorId, time: "10:00" }).expect(200);
    expect(other.body.data).toMatchObject({ appointmentNo: first.appointmentNo, status: "confirmed", time: "10:00", doctorId: { _id: otherDoctorId } });
    expect(other.body.data.history.at(-1).note).toContain("Moved from");
    // The old time is free again
    const slots = (await desk.get(`/api/v1/schedules/${doctorId}/slots`).query({ date }).expect(200)).body.data.slots;
    expect(slots.find((s: { time: string }) => s.time === "09:00").available).toBe(true);
    for (const a of [first, second]) await desk.patch(`/api/v1/appointments/${a._id}/status`).send({ status: "cancelled" }).expect(200);
    await move(desk, first._id, {}).expect(409);
    // The other doctor had Rafiq on the list only until the cancellation
    await otherDoctor.get(`/api/v1/patients/${rafiq.id}/record`).expect(403);
  });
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
    await doctor.put(`/api/v1/consultations/${id}`).send({ diagnosis: "Flu", codes: [{ code: "j11.1", title: "my own words" }], notes: "staff only", medicines: [{ name: "Paracetamol" }], complete: true }).expect(200);
    await doctor.put(`/api/v1/consultations/${id}`).send({ diagnosis: "Changed" }).expect(409);
  });
  it("shows the patient the record, without staff notes or unfinished results", async () => {
    const before = (await rafiq.agent.get("/api/v1/patients/me/record").expect(200)).body.data;
    expect(before.consultations[0].diagnosis).toBe("Flu");
    expect(before.consultations[0].codes[0]).toMatchObject({ code: "J11.1", title: expect.stringMatching(/^Influenza/) });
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
  it("refunds no more than what was paid, and takes it off the money received", async () => {
    const refund = (agent: Agent, amount: number) => agent.post(`/api/v1/billing/${invoiceId}/refunds`).send({ amount, method: "cash", reason: "Test not done" });
    await refund(desk, 1000).expect(403);
    const results = await Promise.all([refund(admin, 60000), refund(admin, 60000)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const received = async () => (await admin.get("/api/v1/reports").query({ from: today, to: today }).expect(200)).body.data;
    const report = await received();
    expect(report.totals).toMatchObject({ received: 40000, refunded: 60000 });
    expect(report.methods).toEqual([{ method: "cash", amount: 40000 }]);
    await admin.post(`/api/v1/billing/${invoiceId}/void`).send({ reason: "Mistake" }).expect(409);
    expect((await refund(admin, 40000).expect(200)).body.data).toMatchObject({ status: "refunded", paid: 100000, refunded: 100000, due: 0 });
    // With all money given back the bill can be voided, and the visit billed again
    await admin.post(`/api/v1/billing/${invoiceId}/void`).send({ reason: "Mistake" }).expect(200);
    await refund(admin, 1).expect(409);
    const charges = (await desk.get(`/api/v1/billing/charges/${rafiq.id}`).expect(200)).body.data;
    const again = (await desk.post("/api/v1/billing").send({ patientId: rafiq.id, sources: charges.map((c: { key: string }) => c.key), discount: 20000 }).expect(201)).body.data;
    await desk.post(`/api/v1/billing/${again._id}/payments`).send({ amount: 100000, method: "bkash" }).expect(200);
    expect((await received()).totals.received).toBe(100000);
  });
  it("allows several bills without visits, and shows the money in the report", async () => {
    for (let i = 0; i < 2; i++) await desk.post("/api/v1/billing").send({ patientId: salma.id, extras: [{ description: "Bandage", quantity: 1, unitPrice: 5000 }] }).expect(201);
    const report = (await admin.get("/api/v1/reports").query({ from: today, to: today }).expect(200)).body.data;
    expect(report.totals.received).toBe(100000);
    expect(report.byStatus.completed).toBe(1);
  });
});

describe("online payment", () => {
  const newBill = async (unitPrice = 50000) => (await desk.post("/api/v1/billing").send({ patientId: salma.id, extras: [{ description: "Bandage", quantity: 1, unitPrice }] }).expect(201)).body.data._id as string;
  const start = (agent: Agent, invoiceId: string, by: string) => agent.post("/api/v1/payments").send({ invoiceId, gateway: by });
  const bill = async (id: string) => (await salma.agent.get(`/api/v1/billing/me/${id}`).expect(200)).body.data;
  const tranOf = () => (gateway.started.at(-1)!.get("tran_id") ?? gateway.started.at(-1)!.get("client_reference_id"))!;
  const idOf = async () => (await models.PaymentModel.findOne({ tranId: tranOf() }))!.id as string;
  const check = async () => salma.agent.post(`/api/v1/payments/${await idOf()}/check`);
  // SSLCommerz posts from its own site, without our header or login
  const comeBack = (body: object, where = "return") => request(app).post(`/api/v1/payments/sslcommerz/${where}`).type("form").send(body);

  it("lets only the patient of the bill pay it, for what is due, and tells the gateway nothing medical", async () => {
    const id = await newBill();
    await start(rafiq.agent, id, "stripe").expect(404);
    await start(desk, id, "stripe").expect(403);
    await start(client(), id, "stripe").expect(401);
    expect((await start(salma.agent, id, "sslcommerz").expect(201)).body.data.url).toBe("https://ssl.example/pay");
    expect(gateway.started.at(-1)!.get("total_amount")).toBe("500.00");
    expect(gateway.started.at(-1)!.toString()).not.toContain("Bandage");
    await start(salma.agent, id, "stripe").expect(201);
    expect(gateway.started.at(-1)!.get("line_items[0][price_data][unit_amount]")).toBe("50000");
    await start(salma.agent, await newBill(500), "sslcommerz").expect(400);
    // The desk can't write down an online payment by hand
    await desk.post(`/api/v1/billing/${id}/payments`).send({ amount: 100, method: "online" }).expect(400);
  });
  it("believes SSLCommerz, never the browser, and counts a payment once", async () => {
    const id = await newBill();
    await start(salma.agent, id, "sslcommerz").expect(201);
    const body = { tran_id: tranOf(), val_id: `val_${tranOf()}`, status: "VALID", amount: "500.00" };
    await comeBack(body).expect(303);
    expect((await bill(id)).due).toBe(50000);
    // A try that failed first can still turn out to be paid
    gateway.paid.set(tranOf(), { amount: 50000 });
    const answers = await Promise.all([comeBack(body), comeBack(body, "ipn"), check(), comeBack({ tran_id: tranOf() })]);
    expect(answers[0]!.headers.location).toBe(`http://localhost:3100/patient-portal/billing/${id}?payment=${await idOf()}`);
    const paid = await bill(id);
    expect(paid).toMatchObject({ status: "paid", due: 0, paid: 50000 });
    expect(paid.payments).toHaveLength(1);
    expect(paid.payments[0]).toMatchObject({ method: "online", receivedBy: "SSLCommerz", reference: "B1" });
    expect((await check()).body.data.status).toBe("paid");
    await start(salma.agent, id, "stripe").expect(409);
    const logs = await models.AuditLogModel.find({ targetId: id, action: "billing.payment" });
    expect(logs).toHaveLength(1);
    await comeBack({ tran_id: "nobody" }).expect(303).expect("location", "http://localhost:3100/patient-portal/billing");
    await comeBack({}, "ipn").expect(200);
  });
  it("takes a Stripe payment, also when the patient closed the page and starts again", async () => {
    const id = await newBill();
    await start(salma.agent, id, "stripe").expect(201);
    expect((await check()).body.data.status).toBe("pending");
    expect((await salma.agent.get(`/api/v1/payments/options/${id}`).expect(200)).body.data).toEqual({ gateways: ["sslcommerz", "stripe"], waiting: await idOf() });
    await rafiq.agent.post(`/api/v1/payments/${await idOf()}/check`).expect(404);
    gateway.paid.set(tranOf(), { amount: 50000 });
    await start(salma.agent, id, "stripe").expect(409);
    expect((await bill(id)).payments).toHaveLength(1);
  });
  it("refuses a wrong amount or currency, and survives a gateway that is down", async () => {
    const id = await newBill();
    await start(salma.agent, id, "stripe").expect(201);
    gateway.paid.set(tranOf(), { amount: 100 });
    expect((await check()).status).toBe(409);
    gateway.paid.set(tranOf(), { amount: 50000, currency: "usd" });
    expect((await check()).status).toBe(409);
    gateway.down = true;
    expect((await check()).status).toBe(502);
    await start(salma.agent, id, "sslcommerz").expect(502);
    gateway.down = false;
    expect((await bill(id)).due).toBe(50000);
  });
  it("shows the desk money that came for a settled bill, until it is given back", async () => {
    const id = await newBill();
    await start(salma.agent, id, "stripe").expect(201);
    await desk.post(`/api/v1/billing/${id}/payments`).send({ amount: 50000, method: "cash" }).expect(200);
    gateway.paid.set(tranOf(), { amount: 50000 });
    expect((await check()).body.data.status).toBe("extra");
    expect(await bill(id)).toMatchObject({ paid: 50000, due: 0 });
    const extra = (await desk.get(`/api/v1/payments/extra/${id}`).expect(200)).body.data;
    expect(extra).toHaveLength(1);
    await salma.agent.get(`/api/v1/payments/extra/${id}`).expect(403);
    await desk.post(`/api/v1/payments/${extra[0]._id}/returned`).expect(403);
    await admin.post(`/api/v1/payments/${extra[0]._id}/returned`).expect(200);
    await admin.post(`/api/v1/payments/${extra[0]._id}/returned`).expect(409);
    expect((await check()).body.data.status).toBe("returned");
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

describe("roles", () => {
  let manager: Agent;
  const addStaff = (agent: Agent, phone: string, loginRole: string) => agent.post("/api/v1/staff").send({ name: loginRole, phone, designation: "Officer", loginRole });

  it("keeps administrators from raising anyone above themselves", async () => {
    manager = await signIn("01700000011", (await addStaff(admin, "01700000011", "admin").expect(201)).body.data.temporaryPassword);
    await manager.get("/api/v1/roles").expect(403);
    await manager.get("/api/v1/audit-logs").expect(403);
    await addStaff(manager, "01700000012", "super_admin").expect(403);
    const nurse = (await addStaff(manager, "01700000012", "nurse").expect(201)).body.data.staff;
    await manager.patch(`/api/v1/staff/${nurse._id}`).send({ name: "nurse", phone: "01700000012", designation: "Officer", loginRole: "super_admin" }).expect(403);
    const owner = (await manager.get("/api/v1/staff").query({ search: "01700000001" }).expect(200)).body.data.items[0];
    await manager.post(`/api/v1/staff/${owner._id}/login`).expect(403);
    await manager.delete(`/api/v1/staff/${owner._id}`).expect(403);
  });
  it("applies a changed role at once", async () => {
    const before = (await admin.get("/api/v1/roles").expect(200)).body.data.find((r: { key: string }) => r.key === "receptionist").permissions;
    await desk.get("/api/v1/reports").query({ from: today, to: today }).expect(403);
    await admin.put("/api/v1/roles/receptionist").send({ permissions: [...before, "report.view"] }).expect(200);
    await desk.get("/api/v1/reports").query({ from: today, to: today }).expect(200);
    await admin.put("/api/v1/roles/receptionist").send({ permissions: before }).expect(200);
    await desk.get("/api/v1/reports").query({ from: today, to: today }).expect(403);
  });
  it("never opens what belongs to a doctor or the super admin", async () => {
    const put = (key: string, permissions: string[]) => admin.put(`/api/v1/roles/${key}`).send({ permissions });
    await put("receptionist", ["consultation.write"]).expect(400);
    await put("admin", ["role.manage"]).expect(400);
    await put("super_admin", []).expect(400);
    await put("patient", ["patient.view"]).expect(400);
  });
});

describe("settings", () => {
  const settings = { name: "City Hospital", phone: "02-5501234", address: "", workingHours: [{ day: "sat", start: "08:00", end: "20:00" }], facilities: ["icu"], invoicePrefix: "bill", paperSize: "A5" };
  it("saves the hospital, and numbers new bills with its prefix", async () => {
    await desk.put("/api/v1/settings").send(settings).expect(403);
    await admin.put("/api/v1/settings").send({ ...settings, workingHours: [{ day: "sat", start: "20:00", end: "08:00" }] }).expect(400);
    await admin.put("/api/v1/settings").send(settings).expect(200);
    const hospital = (await request(app).get("/api/v1/public/hospital").expect(200)).body.data;
    expect(hospital).toMatchObject({ name: "City Hospital", phone: "02-5501234", paperSize: "A5" });
    const bill = await desk.post("/api/v1/billing").send({ patientId: salma.id, extras: [{ description: "Bandage", quantity: 1, unitPrice: 5000 }] }).expect(201);
    expect(bill.body.data.invoiceNo).toMatch(/^BILL-/);
  });
  it("shows a doctor's photo to visitors until the doctor leaves", async () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 1]);
    const put = (agent: Agent, path: string, body: Buffer) => agent.put(`/api/v1/doctors/${path}/photo`).set("Content-Type", "application/octet-stream").send(body);
    await put(desk, otherDoctorId, jpg).expect(403);
    await put(desk, "me", jpg).expect(403);
    await put(doctor, otherDoctorId, jpg).expect(403);
    await put(doctor, "me", Buffer.from("not a picture")).expect(400);
    const saved = await put(doctor, "me", jpg).expect(200);
    expect(saved.body.data.photoVersion).toBeGreaterThan(0);
    expect(saved.body.data).not.toHaveProperty("photo");
    await request(app).get(`/api/v1/public/doctors/${doctorId}/photo`).expect(200).expect("Content-Type", /jpeg/);
    await admin.delete(`/api/v1/doctors/${doctorId}/photo`).expect(200);
    await request(app).get(`/api/v1/public/doctors/${doctorId}/photo`).expect(404);
  });
  it("takes pictures only as a logo", async () => {
    const upload = (body: Buffer) => admin.put("/api/v1/settings/logo").set("Content-Type", "application/octet-stream").send(body);
    await request(app).get("/api/v1/public/hospital/logo").expect(404);
    await upload(Buffer.from("%PDF-1.4 test")).expect(400);
    await upload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])).expect(200);
    await request(app).get("/api/v1/public/hospital/logo").expect(200).expect("Content-Type", /png/);
    await admin.delete("/api/v1/settings/logo").expect(200);
    await request(app).get("/api/v1/public/hospital/logo").expect(404);
  });
});

describe("ready for more hospitals", () => {
  it("puts the hospital on every record", async () => {
    for (const model of Object.values(models) as unknown as mongoose.Model<unknown>[]) {
      if (model.modelName === "Hospital") continue;
      expect(await model.countDocuments({ hospitalId: null }), model.modelName).toBe(0);
      expect(model.schema.path("hospitalId"), model.modelName).toBeDefined();
    }
  });
});

describe("audit log", () => {
  it("records who opened a visit or a prescription", async () => {
    const visit = (await models.PrescriptionModel.findOne({ patientId: rafiq.id }))!;
    await doctor.get(`/api/v1/consultations/${visit.appointmentId}`).expect(200);
    await doctor.get(`/api/v1/prescriptions/${visit.id}`).expect(200);
    const actions = (await admin.get("/api/v1/audit-logs").query({ module: "record" }).expect(200)).body.data.items.map((l: { action: string }) => l.action);
    expect(actions.slice(0, 2)).toEqual(["record.prescription", "record.visit"]);
  });
  it("records who opened a medical history", async () => {
    await doctor.get(`/api/v1/patients/${rafiq.id}/record`).expect(200);
    const logs = (await admin.get("/api/v1/audit-logs").query({ module: "record" }).expect(200)).body.data;
    expect(logs.items[0]).toMatchObject({ action: "record.view", actorRole: "doctor" });
  });
});
