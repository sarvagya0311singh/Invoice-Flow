import { afterEach, describe, expect, it, vi } from "vitest";
import { getEmailSender } from "@/email/sender";
import { verifyEmailEmail } from "@/email/templates";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("emails", () => {
  it("escapes names in the HTML", () => {
    const { html } = verifyEmailEmail(
      { name: `<img src=x onerror="alert('hi')">`, email: "a@example.test" },
      "http://localhost:3000/verify?a=1&b=2",
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(&#39;hi&#39;)");
    expect(html).toContain('href="http://localhost:3000/verify?a=1&amp;b=2"');
  });

  it("refuses to run in production without a real sender", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getEmailSender()).toThrow("No email sender is configured");
  });
});
