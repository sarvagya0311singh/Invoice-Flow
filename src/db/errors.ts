/** Drizzle wraps the Postgres error and keeps the original as the cause. */
function failedOn(error: unknown, code: string, constraint: string) {
  const cause = (error as { cause?: { code?: string; constraint?: string } })
    ?.cause;
  return cause?.code === code && cause.constraint === constraint;
}

/** True if a query failed because of this foreign key. */
export const isForeignKeyError = (error: unknown, constraint: string) =>
  failedOn(error, "23503", constraint);

/** True if a query failed because of this unique index. */
export const isUniqueError = (error: unknown, constraint: string) =>
  failedOn(error, "23505", constraint);
