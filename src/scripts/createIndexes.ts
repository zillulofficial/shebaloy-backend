import { connectDB, disconnectDB } from "../config/db.js";
import * as models from "../modules/models.js";

// Run once on a new database, and after a change to any index
await connectDB();
for (const model of Object.values(models)) {
  await model.createIndexes();
  console.log(`Indexes ready: ${model.modelName}`);
}
await disconnectDB();
