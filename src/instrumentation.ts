export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Stop a production server from starting without a real email sender.
  // Otherwise sign-up would seem to work but no email would ever arrive.
  const { getEmailSender } = await import("./email/sender");
  getEmailSender();
}
