import type { Email } from "./sender";

type Recipient = { name?: string; email: string };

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
  const { to, message, action, footer } = options;
  const greeting = to.name ? `Hi ${to.name},` : "Hi,";
  return {
    to: to.email,
    // Names can appear in the subject, which must stay on one line.
    subject: options.subject.replace(/\s+/g, " "),
    text: [
      greeting,
      message,
      `${action.label}: ${action.url}`,
      footer,
      "",
    ].join("\n\n"),
    html: [
      `<p>${escapeHtml(greeting)}</p>`,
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

export function inviteEmail(options: {
  to: string;
  inviterName: string;
  workspaceName: string;
  url: string;
}) {
  const { to, inviterName, workspaceName, url } = options;
  return buildEmail({
    to: { email: to },
    subject: `Join ${workspaceName} on InvoiceFlow`,
    message: `${inviterName} has invited you to join ${workspaceName} on InvoiceFlow. Use this email address to sign in or sign up.`,
    action: { label: "Open the invite", url },
    footer:
      "This invite works for 48 hours. If you were not expecting it, ignore this email.",
  });
}
