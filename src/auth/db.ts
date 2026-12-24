// Connects as invoiceflow_auth, the only runtime role that can read the "auth"
// schema. ESLint stops code outside the auth and workspace modules importing it.
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../db/schema/auth";
import { createPool } from "../db/pool";
import { authEnv } from "./env";

export const authPool = createPool(authEnv.DATABASE_AUTH_URL);

export const authDb = drizzle({ client: authPool, schema });
