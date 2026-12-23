// No "server-only" here: the Better Auth CLI and the tests load this file too.
import { z } from "zod";

const authEnvSchema = z.object({
  DATABASE_AUTH_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});

export const authEnv = authEnvSchema.parse(process.env);
