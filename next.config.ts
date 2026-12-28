import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  logging: {
    incomingRequests: {
      // These addresses contain secret links, so keep them out of the console.
      ignore: [
        /[?&]token=/,
        /\/api\/auth\/reset-password\//,
        /(\/|%2F)invite(\/|%2F)/i,
      ],
    },
    // This would print the arguments, such as invite ids and email addresses.
    serverFunctions: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
