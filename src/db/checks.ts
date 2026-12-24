import { sql, type SQLWrapper } from "drizzle-orm";
import { check } from "drizzle-orm/pg-core";
import { GSTIN_PATTERN } from "../lib/gstin";

export const lengthCheck = (
  name: string,
  column: SQLWrapper,
  min: number,
  max: number,
) =>
  check(
    name,
    sql`char_length(${column}) between ${sql.raw(`${min}`)} and ${sql.raw(`${max}`)}`,
  );

export const gstinCheck = (name: string, column: SQLWrapper) =>
  check(name, sql`${column} ~ ${sql.raw(`'${GSTIN_PATTERN}'`)}`);
