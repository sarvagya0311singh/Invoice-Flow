type AuthError = { status: number; code?: string };

/** Turns an error from the auth client into text for the person using the form. */
export function authErrorMessage({ status, code }: AuthError) {
  if (status === 429) {
    return "Too many attempts. Wait a minute, then try again.";
  }
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password do not match.";
    case "EMAIL_NOT_VERIFIED":
      return "Confirm your email first. We have sent you a new link.";
    case "INVALID_EMAIL":
      return "Enter a valid email address.";
    case "PASSWORD_TOO_SHORT":
      return "That password is too short.";
    case "PASSWORD_TOO_LONG":
      return "That password is too long.";
    default:
      return "Something went wrong. Please try again.";
  }
}
