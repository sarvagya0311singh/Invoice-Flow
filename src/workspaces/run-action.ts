import "server-only";
import type { z } from "zod";
import { UserFacingError } from "./errors";

export type ActionResult = { error: string } | { success: string };

/** Checks untrusted input. Throws the first problem as a message to show. */
export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new UserFacingError(result.error.issues[0].message);
  }
  return result.data;
}

/** Shows expected errors to the person. Redirects and real bugs pass through. */
export async function runAction(
  work: () => Promise<string>,
): Promise<ActionResult> {
  try {
    return { success: await work() };
  } catch (error) {
    if (error instanceof UserFacingError) return { error: error.message };
    throw error;
  }
}
