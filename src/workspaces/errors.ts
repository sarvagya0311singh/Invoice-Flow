/** An error whose message is safe and useful to show to the person. */
export class UserFacingError extends Error {}

export class PermissionError extends UserFacingError {
  constructor() {
    super("You do not have permission to do that.");
  }
}
