import { z } from "zod";
import { parseDate } from "@/lib/dates";
import { parseDuration } from "@/lib/duration";
import { optionalText } from "@/lib/form-fields";

const projectId = z.uuid("Choose a project.");
const note = optionalText("note", 500);

export const durationField = z
  .string("Enter a duration.")
  .transform((text, ctx) => {
    const result = parseDuration(text);
    if ("minutes" in result) return result.minutes;
    ctx.addIssue({ code: "custom", message: result.error });
    return z.NEVER;
  });

export const timerFormSchema = z.object({ projectId, note });

export const entryFormSchema = z.object({
  projectId,
  note,
  workDate: z
    .string("Enter a valid date.")
    .transform(parseDate)
    .pipe(z.string("Enter a valid date.")),
  durationMinutes: durationField,
  // A browser sends "on" for a ticked box and nothing for an empty one.
  billable: z
    .string()
    .optional()
    .transform((value) => value === "on"),
});

export type TimerInput = z.output<typeof timerFormSchema>;
export type EntryInput = z.output<typeof entryFormSchema>;
