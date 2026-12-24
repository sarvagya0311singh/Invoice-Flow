// Node still lists some zones under old names. India matters most here.
const RENAMED: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata" };

export const TIME_ZONES: string[] = [
  ...new Set([
    ...Intl.supportedValuesOf("timeZone").map((zone) => RENAMED[zone] ?? zone),
    "UTC",
  ]),
].sort();
