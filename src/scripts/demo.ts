import { MongoMemoryServer } from "mongodb-memory-server";

// Runs the API on a private in-memory database with sample data. Nothing is kept after it stops.
const mongo = await MongoMemoryServer.create();
Object.assign(process.env, { NODE_ENV: "development", MONGODB_URI: mongo.getUri("shebaloy_demo") });

const { connectDB } = await import("../config/db.js");
const models = await import("../modules/models.js");
const { DEMO_LOGINS, DEMO_PASSWORD, seedDemo } = await import("./demoData.js");

await connectDB();
for (const model of Object.values(models)) await model.init();
await seedDemo();
console.table(Object.entries(DEMO_LOGINS).map(([role, phone]) => ({ role, phone, password: DEMO_PASSWORD })));
await import("../server.js");
