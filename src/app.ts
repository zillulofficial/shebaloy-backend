import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { connectDB } from "./config/db.js";
import { env, isProd } from "./config/env.js";
import { requireClientHeader } from "./middlewares/csrf.middleware.js";
import { errorHandler, notFound } from "./middlewares/error.middleware.js";
import { apiRateLimiter } from "./middlewares/rateLimit.middleware.js";
import accountRequestRoutes from "./modules/account-request/accountRequest.route.js";
import appointmentRoutes from "./modules/appointment/appointment.route.js";
import auditLogRoutes from "./modules/audit-log/auditLog.route.js";
import authRoutes from "./modules/auth/auth.route.js";
import billingRoutes from "./modules/billing/billing.route.js";
import consultationRoutes from "./modules/consultation/consultation.route.js";
import dashboardRoutes from "./modules/dashboard/dashboard.route.js";
import departmentRoutes from "./modules/department/department.route.js";
import doctorRoutes from "./modules/doctor/doctor.route.js";
import documentRoutes from "./modules/document/document.route.js";
import healthRoutes from "./modules/health/health.route.js";
import labRoutes from "./modules/lab/lab.route.js";
import messageRoutes from "./modules/message/message.route.js";
import patientRoutes from "./modules/patient/patient.route.js";
import paymentRoutes, { gatewayRoutes } from "./modules/payment/payment.route.js";
import prescriptionRoutes from "./modules/prescription/prescription.route.js";
import publicRoutes from "./modules/public/public.route.js";
import reportRoutes from "./modules/report/report.route.js";
import roleRoutes from "./modules/role/role.route.js";
import roomRoutes from "./modules/room/room.route.js";
import scheduleRoutes from "./modules/schedule/schedule.route.js";
import settingRoutes from "./modules/setting/setting.route.js";
import staffRoutes from "./modules/staff/staff.route.js";
import accountRoutes from "./modules/user/user.route.js";

const app = express();

// One proxy hop in production. Check it when the host is chosen: the rate limits need the real client IP.
app.set("trust proxy", isProd ? 1 : false);
app.disable("x-powered-by");

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(compression());
// On a serverless host there is no start-up step, so the first request connects
app.use(async (_req, _res, next) => {
  await connectDB();
  next();
});
app.use("/api/v1/health", healthRoutes);
app.use("/api/v1", apiRateLimiter);
app.use(express.json({ limit: "200kb" }));
app.use(cookieParser());
// The payment gateway posts here itself, so before our own header is asked for
app.use("/api/v1/payments", gatewayRoutes);
app.use("/api/v1", requireClientHeader);

app.use("/api/v1/public", publicRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/accounts", accountRoutes);
app.use("/api/v1/account-requests", accountRequestRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/patients", patientRoutes);
app.use("/api/v1/doctors", doctorRoutes);
app.use("/api/v1/schedules", scheduleRoutes);
app.use("/api/v1/staff", staffRoutes);
app.use("/api/v1/departments", departmentRoutes);
app.use("/api/v1/appointments", appointmentRoutes);
app.use("/api/v1/consultations", consultationRoutes);
app.use("/api/v1/prescriptions", prescriptionRoutes);
app.use("/api/v1/lab", labRoutes);
app.use("/api/v1/documents", documentRoutes);
app.use("/api/v1/rooms", roomRoutes);
app.use("/api/v1/billing", billingRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/reports", reportRoutes);
app.use("/api/v1/roles", roleRoutes);
app.use("/api/v1/settings", settingRoutes);
app.use("/api/v1/messages", messageRoutes);
app.use("/api/v1/audit-logs", auditLogRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
