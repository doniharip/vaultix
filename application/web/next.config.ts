import type { NextConfig } from "next";

// On Vercel a missing address would only show up later, as an app that never loads.
if (process.env.VERCEL && !process.env.BACKEND_URL) throw new Error("BACKEND_URL is required on Vercel");
const backend = (process.env.BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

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
