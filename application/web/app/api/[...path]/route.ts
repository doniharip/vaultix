import { after } from "next/server";
import { handle } from "../../../../backend/src/serverless.ts";

/** Runs the backend inside this project. Only used on Vercel, because next.config.ts sends /api elsewhere when there is a backend process. */
const answer = (request: Request) => handle(request, (task) => after(() => task));

export const maxDuration = 300;
export { answer as GET, answer as POST, answer as PATCH };
