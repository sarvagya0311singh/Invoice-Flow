import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export interface EmailSender {
  send(email: Email): Promise<void>;
}

/** Development only: writes each email to a folder instead of sending it. */
class OutboxEmailSender implements EmailSender {
  constructor(private readonly folder: string) {}

  async send({ to, subject, html, text }: Email) {
    await mkdir(this.folder, { recursive: true });
    const time = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(this.folder, `${time}-${randomUUID().slice(0, 8)}`);
    await writeFile(
      `${file}.html`,
      `<!doctype html><meta charset="utf-8">${html}`,
    );
    await writeFile(`${file}.txt`, `To: ${to}\nSubject: ${subject}\n\n${text}`);
  }
}

export function getEmailSender(): EmailSender {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "No email sender is configured for production. The .outbox sender is for development only.",
    );
  }
  return new OutboxEmailSender(process.env.EMAIL_OUTBOX_DIR ?? ".outbox");
}
