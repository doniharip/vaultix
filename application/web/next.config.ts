import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// On Vercel the API runs inside this project, see app/api. Anywhere else it is a separate process.
const local = process.env.VERCEL ? undefined : "http://127.0.0.1:4000";
const backend = (process.env.BACKEND_URL || local)?.replace(/\/+$/, "");
if (!backend && !process.env.DATABASE_URL) throw new Error("DATABASE_URL is required on Vercel");
/** The API route uses the code in ../backend, so files outside this folder have to be readable too. */
const root = fileURLToPath(new URL("..", import.meta.url));

export default {
  // The API shares this origin, so the session cookie never has to work across sites.
  rewrites: async () => (backend ? [{ source: "/api/:path*", destination: `${backend}/:path*` }] : []),
  outputFileTracingRoot: root,
  turbopack: { root },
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
