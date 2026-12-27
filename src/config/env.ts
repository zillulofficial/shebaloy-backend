import "dotenv/config";
import { z } from "zod";

/** An empty line in .env counts as not set. */
const optional = z.string().trim().transform((v) => v || undefined).optional();

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5100),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is missing. Add it to .env, or run `npm run dev:demo` for sample data."),
  CLIENT_URL: z.url().default("http://localhost:3100"),
  // Codes by email: a Gmail account with an app password. Left empty, codes are printed in the terminal while developing.
  EMAIL_USER: optional,
  // Google shows it in groups of four, with spaces
  EMAIL_APP_PASSWORD: optional.transform((v) => v?.replace(/\s/g, "")),
  // Planned: codes by SMS (sms.net.bd). They are off until this key is set.
  SMS_API_KEY: optional,
  // Online payment, in test mode. A gateway without its key is not offered.
  SSLCOMMERZ_STORE_ID: optional,
  SSLCOMMERZ_STORE_PASSWORD: optional,
  STRIPE_SECRET_KEY: optional.refine((v) => !v || /^(sk|rk)_test_/.test(v), "Only a test key works for now. It starts with sk_test_."),
  SESSION_DAYS: z.coerce.number().min(1).max(30).default(7),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:\n" + parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
