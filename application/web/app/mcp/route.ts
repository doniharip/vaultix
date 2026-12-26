import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";

export const maxDuration = 60;
/** The largest request is a few hundred bytes. */
const MAX_BODY = 32 * 1024;

// Everything here is public and read-only and no cookie is used, so other websites may call it too.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id",
};
const refuse = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { ...CORS, ...headers } });

/** The address of this website. The Host header is only trusted on your own computer. */
const siteOf = (request: Request) =>
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `http://localhost:${new URL(request.url).port || 3000}`;

export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > MAX_BODY) return refuse(413, "The request is too large");
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return refuse(400, "The request is not valid JSON");
  }
  // Every request stands alone, because the next one can reach another copy of the server.
  const server = await createMcpServer(siteOf(request));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request, { parsedBody: message });
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value);
  return response;
}

const onlyPost = () => refuse(405, "This is an MCP server. Add its address to an AI assistant. See /docs/mcp.", { allow: "POST, OPTIONS" });
export { onlyPost as GET, onlyPost as DELETE };
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
