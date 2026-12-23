import type { Email } from "./sender";

type Recipient = { name: string; email: string };

export function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildEmail(options: {
  to: Recipient;
  subject: string;
  message: string;
  action: { label: string; url: string };
  footer: string;
}): Email {
  const { to, subject, message, action, footer } = options;
  return {
    to: to.email,
    subject,
    text: [
      `Hi ${to.name},`,
      message,
      `${action.label}: ${action.url}`,
      footer,
      "",
    ].join("\n\n"),
    html: [
      `<p>Hi ${escapeHtml(to.name)},</p>`,
      `<p>${escapeHtml(message)}</p>`,
      `<p><a href="${escapeHtml(action.url)}">${escapeHtml(action.label)}</a></p>`,
      `<p>${escapeHtml(footer)}</p>`,
    ].join("\n"),
  };
}

export function verifyEmailEmail(to: Recipient, url: string) {
  return buildEmail({
    to,
    subject: "Confirm your email for InvoiceFlow",
    message: "Please confirm your email address to finish setting up.",
    action: { label: "Confirm email", url },
    footer:
      "This link works for 1 hour. If you did not sign up, ignore this email.",
  });
}

export function resetPasswordEmail(to: Recipient, url: string) {
  return buildEmail({
    to,
    subject: "Reset your InvoiceFlow password",
    message: "Use this link to choose a new password.",
    action: { label: "Choose a new password", url },
    footer:
      "This link works once, for 1 hour. If you did not ask for it, ignore this email.",
  });
}

export function existingAccountEmail(to: Recipient, siteUrl: string) {
  return buildEmail({
    to,
    subject: "You already have an InvoiceFlow account",
    message:
      "Someone tried to sign up with this email address, but it already has an account. Sign in instead, or reset your password if you have forgotten it.",
    action: { label: "Sign in", url: new URL("/sign-in", siteUrl).href },
    footer: "If this was not you, ignore this email. Nothing has changed.",
  });
}
