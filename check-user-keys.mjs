import { drizzle } from "drizzle-orm/mysql2";
import { userApiKeys } from "./drizzle/schema.ts";

const db = drizzle(process.env.DATABASE_URL);
const keys = await db.select().from(userApiKeys);
console.log("User API keys:", JSON.stringify(keys, null, 2));
