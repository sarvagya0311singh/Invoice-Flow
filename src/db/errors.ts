/** True if a query failed because of this foreign key. */
export function isForeignKeyError(error: unknown, constraint: string) {
  // Drizzle wraps the Postgres error and keeps the original as the cause.
  const cause = (error as { cause?: { code?: string; constraint?: string } })
    ?.cause;
  return cause?.code === "23503" && cause.constraint === constraint;
}
