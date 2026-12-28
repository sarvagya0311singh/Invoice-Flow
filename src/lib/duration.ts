export const MAX_MINUTES = 24 * 60;

const HELP = "Enter a time such as 1:30, 1h 30m, 90m or 1.5h.";

/**
 * Turns "1:30", "1h 30m", "90m" or "1.5h" into whole minutes. Works on the
 * digits as text, because decimal maths is not exact in JavaScript.
 */
export function parseDuration(
  input: string,
): { minutes: number } | { error: string } {
  const text = input.trim().toLowerCase();
  if (/^\d+([.,]\d+)?$/.test(text)) {
    return {
      error: `"${text.slice(0, 10)}" could mean hours or minutes. Add h or m, such as 1h 30m or 90m.`,
    };
  }
  const minutes = readMinutes(text);
  if (minutes === null) return { error: HELP };
  if (Number.isNaN(minutes)) {
    return { error: "That is not a whole number of minutes. Try 1h 20m." };
  }
  if (minutes < 1 || minutes > MAX_MINUTES) {
    return { error: "Enter a time from 1 minute to 24 hours." };
  }
  return { minutes };
}

/** null: not a time. NaN: a time, but not a whole number of minutes. */
function readMinutes(text: string): number | null {
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(text);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  const decimal = /^(\d{1,4})\.(\d{1,6})\s*h$/.exec(text);
  if (decimal) {
    // 1.25h is 1 hour and 25 * 60 / 100 minutes.
    const [, hours, fraction] = decimal;
    const part = Number(fraction) * 60;
    const scale = 10 ** fraction.length;
    return part % scale === 0 ? Number(hours) * 60 + part / scale : Number.NaN;
  }

  const hours = /^(\d{1,4})\s*h(?:\s*([0-5]?\d)\s*m)?$/.exec(text);
  if (hours) return Number(hours[1]) * 60 + Number(hours[2] ?? 0);

  const minutes = /^(\d{1,5})\s*m$/.exec(text);
  return minutes ? Number(minutes[1]) : null;
}

/** 90 becomes "1h 30m", 120 becomes "2h" and 45 becomes "45m". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
