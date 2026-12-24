export const ROLES = ["admin", "doctor", "receptionist", "lab_technician", "patient"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Every permission in the system. Routes ask for a key, never for a role,
 * so a new role only needs a new line in ROLE_PERMISSIONS.
 */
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
  "billing.view", "billing.create", "billing.collect", "billing.void",
  "report.view", "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // Clinical notes and lab results are written by clinicians only, so admin has no consultation.write or lab.process
  admin: PERMISSIONS.filter((p) => !["consultation.write", "lab.order", "lab.process"].includes(p)),
  doctor: ["patient.view", "record.view", "doctor.view", "appointment.view", "consultation.write", "lab.order", "document.upload"],
  receptionist: ["patient.view", "patient.create", "patient.update", "doctor.view", "schedule.manage", "appointment.view", "appointment.book", "appointment.manage", "room.view", "room.allocate", "billing.view", "billing.create", "billing.collect"],
  lab_technician: ["lab.process"],
  // Patients only reach their own data, through the /me routes
  patient: [],
};

export const can = (role: Role, permission: Permission) => ROLE_PERMISSIONS[role].includes(permission);
