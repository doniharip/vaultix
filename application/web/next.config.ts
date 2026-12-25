import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:4000";

export default {
  // The API shares this origin, so the session cookie never has to work across sites.
  rewrites: async () => [{ source: "/api/:path*", destination: `${backend}/:path*` }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
} satisfies NextConfig;
