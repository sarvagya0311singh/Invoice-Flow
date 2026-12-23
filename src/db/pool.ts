import { Pool, type PoolConfig } from "pg";

/**
 * Every connection is created here, so every connection uses UTC.
 * Better Auth's tables store times without a time zone. If the server used
 * another zone, links and sessions would expire hours early or late.
 */
export function createPool(connectionString: string, config?: PoolConfig) {
  return new Pool({ ...config, connectionString, options: "-c timezone=UTC" });
}
