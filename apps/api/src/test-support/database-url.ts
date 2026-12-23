import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** DATABASE_URL from the environment, else apps/api/.env. For tests that need real Postgres. */
export function testDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
  const text = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  const value = /^\s*DATABASE_URL=(.+?)\s*$/m.exec(text)?.[1]?.replace(/^"(.*)"$/, "$1");
  if (!value) {
    throw new Error(`DATABASE_URL is required for this test (not set, and not in ${envPath})`);
  }
  return value;
}
