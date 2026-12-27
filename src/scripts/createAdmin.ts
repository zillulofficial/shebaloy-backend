import { connectDB, disconnectDB } from "../config/db.js";
import { StaffModel } from "../modules/staff/staff.model.js";
import { createStaff } from "../modules/staff/staff.service.js";
import { staffSchema } from "../modules/staff/staff.validator.js";

// npm run admin:create -- "Full Name" 017XXXXXXXX [email]
const [name, phone, email] = process.argv.slice(2);
const input = staffSchema.safeParse({ name, phone, email, designation: "Super admin", loginRole: "super_admin" });
if (!input.success) {
  console.error('Usage: npm run admin:create -- "Full Name" 017XXXXXXXX [email]');
  process.exit(1);
}
await connectDB();
await StaffModel.init();
const { temporaryPassword } = await createStaff(input.data);
console.log(`Super admin ready. Sign in with ${input.data.phone} and the temporary password ${temporaryPassword}. You will be asked to change it.`);
await disconnectDB();
