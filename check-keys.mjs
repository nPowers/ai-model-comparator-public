import { drizzle } from "drizzle-orm/mysql2";
import { systemConfig } from "./drizzle/schema.ts";
import { like } from "drizzle-orm";

const db = drizzle(process.env.DATABASE_URL);

const keys = await db.select().from(systemConfig).where(like(systemConfig.key, 'api_key_%'));

console.log("API keys in system_config:");
console.log(JSON.stringify(keys, null, 2));

process.exit(0);
