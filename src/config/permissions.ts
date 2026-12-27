export const ROLES = ["super_admin", "admin", "doctor", "receptionist", "nurse", "accountant", "lab_technician", "patient"] as const;
export type Role = (typeof ROLES)[number];
/** Roles for people on the staff list. Doctors and patients get theirs with their own profile. */
export const LOGIN_ROLES = ["super_admin", "admin", "receptionist", "nurse", "accountant", "lab_technician"] as const;

/** Every permission in the system. Routes ask for one of these, never for a role. */
export const PERMISSIONS = [
  "patient.view", "patient.create", "patient.update", "patient.delete",
  "record.view",
  "doctor.view", "doctor.manage",
  "staff.manage", "department.manage",
  "schedule.manage",
  "appointment.view", "appointment.book", "appointment.manage",
  "consultation.write",
  "lab.order", "lab.process", "lab.catalog",
  "document.upload",
  "room.view", "room.allocate", "room.manage",
  "billing.view", "billing.create", "billing.collect", "billing.refund", "billing.void",
  "message.manage",
  "account.approve", "account.manage",
  "report.view", "audit.view",
  "settings.manage", "role.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const without = (...hidden: Permission[]) => PERMISSIONS.filter((p) => !hidden.includes(p));

/** What each role may do until the super admin changes it on the Roles page. */
export const DEFAULT_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // Diagnoses and lab results are written by clinicians only, so no administrator has them
  super_admin: without("consultation.write", "lab.order", "lab.process"),
  admin: without("consultation.write", "lab.order", "lab.process", "audit.view", "settings.manage", "role.manage"),
  doctor: ["patient.view", "record.view", "doctor.view", "appointment.view", "consultation.write", "lab.order", "document.upload"],
  receptionist: ["patient.view", "patient.create", "patient.update", "doctor.view", "schedule.manage", "appointment.view", "appointment.book", "appointment.manage", "room.view", "room.allocate", "billing.view", "billing.create", "billing.collect", "message.manage"],
  nurse: ["patient.view", "record.view", "doctor.view", "appointment.view", "document.upload", "room.view", "room.allocate"],
  accountant: ["patient.view", "billing.view", "billing.create", "billing.collect", "report.view"],
  lab_technician: ["lab.process"],
  // Patients only reach their own data, through the /me routes
  patient: [],
};

/** The super admin always keeps full access, and patients never get staff permissions. */
export const isLocked = (role: Role) => role === "super_admin" || role === "patient";

/** What the super admin may switch on for a role. Visits need a doctor's profile, and only the super admin edits roles. */
export const grantable = (role: Role): readonly Permission[] => (role === "doctor" ? without("role.manage") : without("role.manage", "consultation.write", "lab.order"));

/** Whoever hands out a role with one of these must have it too, so nobody can raise their own access. */
export const PRIVILEGED: readonly Permission[] = ["staff.manage", "account.manage", "audit.view", "settings.manage", "role.manage"];
