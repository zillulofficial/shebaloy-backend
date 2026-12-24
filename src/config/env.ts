import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5100),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is missing. Add it to .env, or run `npm run dev:demo` for sample data."),
  CLIENT_URL: z.url().default("http://localhost:3100"),
  SESSION_DAYS: z.coerce.number().min(1).max(30).default(7),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:\n" + parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
