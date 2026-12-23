import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  // Our forms decide where to go next, so the client must not redirect by itself.
  disableDefaultFetchPlugins: true,
});
