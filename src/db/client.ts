import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "@/env";
import { createPool } from "./pool";

// The raw connection has no workspace set, so it sees no tenant rows.
// Feature code uses withWorkspace instead, and ESLint enforces that.
export const appDb = drizzle({ client: createPool(env.DATABASE_URL) });
