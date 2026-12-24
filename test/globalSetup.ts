import { MongoMemoryServer } from "mongodb-memory-server";

/** Tests never touch a real database. Set before the app loads, so dotenv does not replace it. */
let mongo: MongoMemoryServer | undefined;

export async function setup() {
  mongo = await MongoMemoryServer.create();
  Object.assign(process.env, { NODE_ENV: "test", MONGODB_URI: mongo.getUri("shebaloy_test"), CLIENT_URL: "http://localhost:3100" });
}
export async function teardown() {
  await mongo?.stop();
}
