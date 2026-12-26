import { hashPassword } from "../utils/crypto.js";
import { nextCount, nextNumber } from "../utils/counter.js";
import { addDays, dayOf, localDate, localTime, startOfDay, toMinutes, toTime, type Day } from "../utils/time.js";
import { DEFAULT_HOSPITAL_ID } from "../config/hospital.js";
import * as m from "../modules/models.js";
import type { Role } from "../config/permissions.js";

/** Sample accounts for the in-memory demo database only. Invented people, invented numbers. */
export const DEMO_PASSWORD = "Shebaloy123";
export const DEMO_LOGINS = { super_admin: "01700000001", admin: "01700000007", nurse: "01700000004", accountant: "01700000008", receptionist: "01700000002", lab_technician: "01700000003", doctor: "01710000001", patient: "01810000001" };

// Repeatable "random" numbers, so the demo looks the same each time
let seed = 42;
const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;

const DEPARTMENTS = [
  ["Cardiology", "CARD", "heart-pulse", "Heart and blood vessel care, from check-ups to long-term follow-up.", "Heart check-ups\nBlood pressure care\nChest pain clinic\nCare after a heart attack", "ECG\nLipid profile\nX-ray chest"],
  ["Medicine", "MED", "stethoscope", "Fever, diabetes, blood pressure and everyday illness in adults.", "Fever and infections\nDiabetes care\nBlood pressure care\nYearly health check", "Complete blood count\nRandom blood sugar\nUrine routine"],
  ["Paediatrics", "PED", "baby", "Care for newborns, children and teenagers.", "Newborn check-ups\nGrowth and feeding advice\nFever and cough in children", "Complete blood count\nUrine routine"],
  ["Gynaecology", "GYN", "flower", "Pregnancy, childbirth and women's health.", "Pregnancy check-ups\nBirth planning\nWomen's health", "Ultrasound, whole abdomen\nComplete blood count\nThyroid (TSH)"],
  ["Orthopaedics", "ORTH", "bone", "Bones, joints, sports injuries and fractures.", "Fracture care\nJoint and back pain\nSports injuries", "X-ray chest\nSerum creatinine"],
  ["Neurology", "NEUR", "brain", "Headache, stroke, epilepsy and nerve problems.", "Headache clinic\nStroke follow-up\nEpilepsy care", "Random blood sugar\nLipid profile"],
  ["Eye", "EYE", "eye", "Vision tests, cataract and eye infections.", "Vision tests\nCataract check\nEye infections", "Random blood sugar"],
  ["Dental", "DENT", "smile", "Teeth and gums, for all ages.", "Fillings\nCleaning\nTooth removal\nGum care", "Complete blood count"],
] as const;
const DOCTORS = [
  ["Dr. Farhana Kabir", "Cardiology", "Interventional cardiologist", "MBBS, FCPS (Medicine), MD (Cardiology)", 14, 1200],
  ["Dr. Imtiaz Rahman", "Medicine", "Internal medicine specialist", "MBBS, FCPS (Medicine)", 11, 800],
  ["Dr. Nusrat Jahan", "Paediatrics", "Child specialist", "MBBS, DCH, FCPS (Paediatrics)", 9, 800],
  ["Dr. Shirin Akter", "Gynaecology", "Gynaecologist and obstetrician", "MBBS, FCPS (Gynae and Obs)", 16, 1000],
  ["Dr. Tanvir Hossain", "Orthopaedics", "Orthopaedic surgeon", "MBBS, MS (Orthopaedics)", 12, 1000],
  ["Dr. Rezaul Karim", "Neurology", "Neurologist", "MBBS, MD (Neurology)", 18, 1300],
  ["Dr. Sabrina Chowdhury", "Eye", "Eye specialist", "MBBS, DO, FCPS (Ophthalmology)", 8, 700],
  ["Dr. Mahmudul Hasan", "Dental", "Dental surgeon", "BDS, FCPS (Dentistry)", 7, 600],
] as const;
const PATIENTS = ["Rafiq Islam", "Salma Begum", "Kamal Uddin", "Ayesha Siddika", "Jahangir Alam", "Mitu Rani Das", "Sohel Rana", "Fatema Khatun", "Arif Chowdhury", "Rokeya Sultana", "Biplob Kumar Saha", "Nasrin Akter", "Habibur Rahman", "Sharmin Sultana", "Delwar Hossain", "Lipi Akter", "Anwar Hossain", "Tania Islam", "Monirul Islam", "Shahida Parvin", "Rakib Hasan", "Jannatul Ferdous", "Abdul Malek", "Sumaiya Rahman", "Liton Mia", "Parveen Akter", "Zahid Hasan", "Rehana Begum"];
const TESTS = [
  ["CBC", "Complete blood count", "Blood", 400, "g/dL", "12 - 16", "13.4"], ["RBS", "Random blood sugar", "Blood", 200, "mmol/L", "below 7.8", "9.6"], ["LIPID", "Lipid profile", "Blood", 1100, "mg/dL", "below 200", "184"],
  ["CREA", "Serum creatinine", "Blood", 400, "mg/dL", "0.6 - 1.2", "0.9"], ["TSH", "Thyroid (TSH)", "Hormone", 800, "mIU/L", "0.4 - 4.0", "2.1"], ["URINE", "Urine routine", "Urine", 250, "", "", "Clear, no infection"],
  ["ECG", "ECG", "Heart", 350, "", "", "Normal sinus rhythm"], ["XRAY-C", "X-ray chest", "Imaging", 500, "", "", "Clear lung fields"], ["USG", "Ultrasound, whole abdomen", "Imaging", 1500, "", "", "No abnormality seen"],
] as const;
const VISITS = [
  { codes: [{ code: "I20.9", title: "Angina pectoris, unspecified" }, { code: "I10", title: "High blood pressure (essential hypertension)" }], symptoms: "Chest discomfort when climbing stairs", diagnosis: "Stable angina, blood pressure high", medicines: [["Bisoprolol 2.5 mg", "1 tablet", "Once a day", "30 days", "After breakfast"], ["Aspirin 75 mg", "1 tablet", "Once a day", "30 days", "After lunch"]], advice: "Less salt. Walk 30 minutes a day." },
  { codes: [{ code: "J06.9", title: "Acute upper respiratory infection, unspecified" }], symptoms: "Fever and cough for three days", diagnosis: "Viral upper respiratory infection", medicines: [["Paracetamol 500 mg", "1 tablet", "Three times a day", "5 days", "After food"], ["Fexofenadine 120 mg", "1 tablet", "Once a day", "7 days", "At night"]], advice: "Rest and plenty of water." },
  { codes: [{ code: "E11.9", title: "Type 2 diabetes mellitus without complications" }], symptoms: "Tired and thirsty for some weeks", diagnosis: "Type 2 diabetes", medicines: [["Metformin 500 mg", "1 tablet", "Twice a day", "30 days", "With food"]], advice: "Check blood sugar twice a week. Avoid sweet drinks." },
  { codes: [{ code: "M62.6", title: "Muscle strain" }], symptoms: "Pain in the lower back", diagnosis: "Muscle strain", medicines: [["Naproxen 250 mg", "1 tablet", "Twice a day", "5 days", "After food"], ["Omeprazole 20 mg", "1 capsule", "Once a day", "5 days", "Before breakfast"]], advice: "No heavy lifting for two weeks." },
];

export async function seedDemo() {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const addUser = (name: string, phone: string, role: Role, link: object) => m.UserModel.create({ name, phone, role, passwordHash, ...link });
  const today = localDate();

  // Shown on the public pages, bills and prescriptions of the demo
  await m.HospitalModel.create({ _id: DEFAULT_HOSPITAL_ID, name: "Shebaloy", tagline: "A house of care", phone: "02-00000000", emergencyPhone: "02-00000001", email: "hello@example.com", address: "Sample Road, Dhaka", visitingHours: "4 pm to 7 pm, two visitors at a time", workingHours: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"].map((day) => ({ day, start: day === "fri" ? "15:00" : "08:00", end: "21:00" })), facilities: ["emergency", "icu", "laboratory", "pharmacy", "imaging", "ambulance", "rooms"], about: "This is sample text. The hospital writes its own story in Settings.", invoiceNote: "Please keep this bill. Refunds need the original." });

  const departments = await m.DepartmentModel.create(DEPARTMENTS.map(([name, code, icon, description, services, commonTests]) => ({ name, code, icon, description, services, commonTests })));
  const staffRows = [["Nabila Haque", "Hospital owner", "super_admin"], ["Sadia Afrin", "Front desk officer", "receptionist"], ["Rubel Ahmed", "Lab technician", "lab_technician"], ["Morium Begum", "Senior nurse", "nurse"], ["Jashim Uddin", "Ward assistant", undefined], ["Kohinoor Akter", "Nurse", undefined], ["Tariq Aziz", "Hospital manager", "admin"], ["Shaila Noor", "Accountant", "accountant"]] as const;
  for (const [i, [name, designation, loginRole]] of staffRows.entries()) {
    const phone = `0170000000${i + 1}`;
    const staff = await m.StaffModel.create({ staffNo: await nextNumber("S"), name, phone, designation, loginRole, shift: i % 3 === 2 ? "evening" : "morning", joinedOn: "2025-02-01", departmentId: i > 2 && i < 6 ? departments[1]!._id : undefined });
    if (loginRole) await m.StaffModel.updateOne({ _id: staff._id }, { userId: (await addUser(name, phone, loginRole, { staffId: staff._id }))._id });
  }

  const week: Day[] = ["sat", "sun", "mon", "tue", "wed", "thu"];
  const doctors = [];
  for (const [i, [name, department, specialization, qualifications, experienceYears, fee]] of DOCTORS.entries()) {
    const phone = `0171000000${i + 1}`;
    // The first doctor also works on Friday, so the demo login always has a queue
    const days: Day[] = i === 0 ? [...week, "fri"] : week.filter((_, d) => (d + i) % 3 !== 0);
    const doctor = await m.DoctorModel.create({ doctorNo: await nextNumber("D"), departmentId: departments.find((d) => d.name === department)!._id, name, phone, specialization, qualifications, experienceYears, bmdcNo: `DEMO-${1001 + i}`, consultationFee: fee * 100, chamber: `Room ${201 + i}`, bio: `${name.replace("Dr. ", "Dr ")} has cared for patients for ${experienceYears} years, and takes time to explain each step of the treatment.`, weeklySchedule: days.flatMap((day) => [{ day, start: "09:00", end: "13:00" }, { day, start: "16:00", end: "20:00" }]) });
    await m.DoctorModel.updateOne({ _id: doctor._id }, { userId: (await addUser(name, phone, "doctor", { doctorId: doctor._id }))._id });
    doctors.push(doctor);
  }

  const patients = [];
  for (const [i, name] of PATIENTS.entries()) {
    const createdAt = new Date(startOfDay(addDays(today, -Math.floor(((PATIENTS.length - i) / PATIENTS.length) * 29))).getTime() + 10 * 3600_000);
    const phone = `018100000${String(i + 1).padStart(2, "0")}`;
    const female = /Begum|Ayesha|Rani|Fatema|Rokeya|Nasrin|Sharmin|Lipi|Tania|Shahida|Jannatul|Sumaiya|Parveen/.test(name);
    const [patient] = await m.PatientModel.create([{ patientNo: await nextNumber("P"), name, phone, gender: female ? "female" : "male", dateOfBirth: `${1950 + Math.floor(random() * 65)}-0${1 + Math.floor(random() * 9)}-1${Math.floor(random() * 9)}`, bloodGroup: pick(["A+", "B+", "O+", "AB+", "O-"] as const), address: pick(["Mirpur, Dhaka", "Uttara, Dhaka", "Agrabad, Chattogram", "Savar, Dhaka", "Zindabazar, Sylhet"]), allergies: i % 6 === 0 ? "Penicillin" : undefined, conditions: i % 5 === 0 ? "High blood pressure" : undefined, createdAt }], { timestamps: false });
    if (i === 0) await m.PatientModel.updateOne({ _id: patient!._id }, { userId: (await addUser(name, phone, "patient", { patientId: patient!._id }))._id });
    patients.push(patient!);
  }

  // People waiting for approval
  for (const [name, phone, email, gender] of [["Imran Hossain", "01910000001", "imran@example.com", "male"], ["Farzana Yasmin", "01910000002", undefined, "female"]] as const) {
    await m.AccountRequestModel.create({ name, phone, email, gender, dateOfBirth: "1994-03-12", channel: email ? "email" : "sms" });
  }

  const tests = await m.LabTestModel.create(TESTS.map(([code, name, category, price, unit, referenceRange]) => ({ code, name, category, price: price * 100, unit, referenceRange })));
  const rooms = await m.RoomModel.create(([["101", "ward", "1st", 6, 800], ["102", "ward", "1st", 6, 800], ["201", "cabin", "2nd", 1, 3500], ["202", "cabin", "2nd", 1, 3500], ["203", "cabin", "2nd", 2, 2500], ["301", "icu", "3rd", 4, 12000]] as const).map(([roomNo, type, floor, beds, rate]) => ({ roomNo, type, floor, beds, dailyRate: rate * 100 })));
  for (const [i, [room, bed]] of ([[0, 1], [0, 3], [1, 2], [2, 1], [5, 1]] as const).entries()) {
    await m.AdmissionModel.create({ admissionNo: await nextNumber("AD"), patientId: patients[10 + i]!._id, roomId: rooms[room]!._id, bed, dailyRate: rooms[room]!.dailyRate, admittedAt: new Date(Date.now() - (i + 1) * 20 * 3600_000) });
  }

  const now = localTime();
  for (let offset = -29; offset <= 5; offset++) {
    const date = addDays(today, offset);
    for (const [d, doctor] of doctors.entries()) {
      if (!doctor.weeklySchedule.some((s) => s.day === dayOf(date))) continue;
      const count = offset === 0 ? (d === 0 ? 7 : 2) : offset > 0 ? 1 : 1 + Math.floor(random() * 3);
      const first = Math.floor(random() * patients.length);
      for (let n = 0; n < count; n++) {
        const patient = offset % 9 === 0 && d === 0 && n === 0 ? patients[0]! : patients[(first + n * 5 + d) % patients.length]!;
        const time = toTime(9 * 60 + n * 20 + (n > 3 ? 5 * 60 : 0));
        const past = offset < 0 || (offset === 0 && n < 2);
        const roll = random();
        const status = past ? (offset === 0 || roll < 0.84 ? "completed" : roll < 0.93 ? "cancelled" : "no_show") : offset === 0 ? (n === 2 ? "checked_in" : n === 6 ? "requested" : "confirmed") : roll < 0.5 ? "requested" : "confirmed";
        const holdsSlot = !["completed", "cancelled", "no_show"].includes(status);
        if (await m.AppointmentModel.exists({ patientId: patient._id, date, time })) continue;
        const at = new Date(startOfDay(date).getTime() + toMinutes(time) * 60_000);
        const token = ["completed", "checked_in"].includes(status) ? await nextCount(`token-${doctor.id}-${date}`) : undefined;
        const visit = VISITS[(d + n) % VISITS.length]!;
        const appointment = await m.AppointmentModel.create({ appointmentNo: await nextNumber("A"), patientId: patient._id, doctorId: doctor._id, departmentId: doctor.departmentId, date, time, status, holdsSlot, token, reason: visit.symptoms, fee: doctor.consultationFee, bookedBy: n % 2 ? "patient" : "desk", history: [{ status, by: "Sadia Afrin" }] });
        if (status !== "completed") continue;

        const link = { appointmentId: appointment._id, patientId: patient._id, doctorId: doctor._id };
        const stamp = { createdAt: at, updatedAt: at };
        await m.ConsultationModel.create([{ ...link, date, symptoms: visit.symptoms, diagnosis: visit.diagnosis, codes: visit.codes, vitals: { bloodPressure: pick(["120/80", "135/85", "142/90"]), pulse: pick(["72", "78", "84"]), temperature: "98.4", weight: pick(["58", "64", "71"]), oxygen: "98" }, ...stamp }], { timestamps: false });
        await m.PrescriptionModel.create([{ ...link, prescriptionNo: await nextNumber("RX"), diagnosis: visit.diagnosis, advice: visit.advice, followUpDate: addDays(date, 14), medicines: visit.medicines.map(([name, dose, frequency, duration, instructions]) => ({ name, dose, frequency, duration, instructions })), ...stamp }], { timestamps: false });

        const items = [{ description: `Consultation, ${doctor.name} (${date})`, quantity: 1, unitPrice: doctor.consultationFee, amount: doctor.consultationFee }];
        const sourceKeys = [`appointment:${appointment.id}`];
        if (n === 0) {
          const t = Math.floor(random() * tests.length);
          const chosen = [tests[t]!, tests[(t + 1) % tests.length]!];
          const done = offset < -1;
          const order = await m.LabOrderModel.create([{ ...link, orderNo: await nextNumber("L"), tests: chosen.map((x) => ({ testId: x._id, name: x.name, price: x.price, unit: x.unit, referenceRange: x.referenceRange })), status: done ? "completed" : offset === -1 ? "sample_collected" : "requested", ...(done && { results: chosen.map((x) => ({ testId: x._id, value: TESTS.find((row) => row[0] === x.code)![6], flag: x.code === "RBS" ? "high" : "normal" })), completedBy: "Rubel Ahmed", completedAt: at }), ...stamp }], { timestamps: false });
          const price = chosen.reduce((sum, x) => sum + x.price, 0);
          items.push({ description: `Lab ${order[0]!.orderNo}: ${chosen.map((x) => x.name).join(", ")}`, quantity: 1, unitPrice: price, amount: price });
          sourceKeys.push(`lab:${order[0]!.id}`);
        }
        if (offset === 0) continue; // today's visits are still waiting for the billing desk
        const total = items.reduce((sum, i) => sum + i.amount, 0);
        const paid = random() < 0.85 ? total : Math.floor(total / 200) * 100;
        await m.InvoiceModel.create([{ invoiceNo: await nextNumber("INV"), patientId: patient._id, items, sourceKeys, subtotal: total, total, paid, due: total - paid, status: paid === total ? "paid" : "partial", payments: [{ amount: paid, method: pick(["cash", "bkash", "card", "nagad"] as const), receivedBy: "Sadia Afrin", at }], createdByName: "Sadia Afrin", ...stamp }], { timestamps: false });
      }
    }
  }
  const activity = [["Sadia Afrin", "receptionist", "appointment.status", "A-26-00141 is now checked in"], ["Sadia Afrin", "receptionist", "billing.payment", "Received 1200.00 BDT by cash for INV-26-00118"], ["Rubel Ahmed", "lab_technician", "lab.results", "Sent the results of L-26-00061"], ["Tariq Aziz", "admin", "department.update", "Updated the Cardiology department"], ["Dr. Farhana Kabir", "doctor", "consultation.complete", "Finished the visit A-26-00139"]] as const;
  await m.AuditLogModel.create(activity.map(([actorName, actorRole, action, description], i) => ({ actorName, actorRole, action, description, createdAt: new Date(Date.now() - (i + 1) * 11 * 60_000) })));
  await m.MessageModel.create({ name: "Karim Mia", phone: "01812345678", message: "Are you open on Friday morning?" });
  console.log(`Sample data ready for ${today} ${now}`);
}
