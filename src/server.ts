import app from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";

process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));

try {
  await connectDB();
  const server = app.listen(env.PORT, () => console.log(`Shebaloy API running on port ${env.PORT}`));
  server.on("error", (err) => {
    console.error("Server failed:", err.message);
    process.exit(1);
  });
  const shutdown = async () => {
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (err) {
  console.error("Could not start:", err instanceof Error ? err.message : err);
  process.exit(1);
}
