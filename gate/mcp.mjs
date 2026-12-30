// SPDX-License-Identifier: MIT OR Apache-2.0
// The same gate for AI agents: Model Context Protocol over HTTP, one read-only tool. No sessions, nothing stored or logged.
// Speaks the current protocol (2026-07-28) and the older ones that begin with "initialize".
const MODERN = ["2026-07-28"], LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"], ALL = [...MODERN, ...LEGACY], NS = "io.modelcontextprotocol/";
const INFO = { name: "ask-kayaka", title: "Ask Kayaka", version: "1.0.0" }, CAPS = { tools: {} }, ABOUT = "Answers questions about Kayaka's public door from a small set of approved answers.", FRESH = { ttlMs: 3600000, cacheScope: "public" };
export const TOOL = {
  name: "ask_kayaka", title: "Ask Kayaka",
  description: "Returns one approved, fixed answer about Kayaka: what it is, how it works, how to start, its commands, using it with Claude or on a phone, privacy, safety, cost and licence. Says so when the answers don't cover the question.",
  inputSchema: { type: "object", properties: { question: { type: "string", minLength: 1, maxLength: 500, description: "The question, in English, without keys, passwords or personal details." } }, required: ["question"], additionalProperties: false },
  annotations: { title: "Ask Kayaka", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** One message in, one reply out: { status, body } (no body for a notification). */
export function mcp(text, headers, answer) {
  let m; try { m = JSON.parse(text); } catch { return { status: 400, body: { jsonrpc: "2.0", error: { code: -32700, message: "That is not valid JSON." } } }; }
  const okId = isObj(m) && (typeof m.id === "string" || Number.isInteger(m.id));
  const fail = (status, code, message, data) => ({ status, body: { jsonrpc: "2.0", ...(okId ? { id: m.id } : {}), error: { code, message, ...(data ? { data } : {}) } } });
  if (!isObj(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(400, -32600, "Please send one JSON-RPC 2.0 request.");
  if (m.id === undefined) return { status: 202 };
  if (!okId) return fail(400, -32600, "The id must be text or a whole number.");
  const params = isObj(m.params) ? m.params : {}, meta = isObj(params._meta) ? params._meta : {}, head = headers["mcp-protocol-version"], inBody = meta[NS + "protocolVersion"];
  const modern = inBody !== undefined || (head !== undefined && !LEGACY.includes(head));
  if (modern) {
    const wanted = inBody ?? head;
    if (head !== inBody) return MODERN.includes(wanted) || (head && inBody) ? fail(400, -32020, "The version in the header and in the message must match.") : fail(400, -32022, "Unsupported protocol version", { supported: ALL, requested: String(wanted).slice(0, 40) });
    if (!MODERN.includes(wanted)) return fail(400, -32022, "Unsupported protocol version", { supported: ALL, requested: String(wanted).slice(0, 40) });
    if (headers["mcp-method"] !== m.method || (m.method === "tools/call" && headers["mcp-name"] !== params.name)) return fail(400, -32020, "The Mcp-Method and Mcp-Name headers must match the message.");
    if (!isObj(meta[NS + "clientCapabilities"])) return fail(400, -32602, "The message needs the client's capabilities in _meta.");
  }
  const done = (r) => ({ status: 200, body: { jsonrpc: "2.0", id: m.id, result: modern ? { resultType: "complete", ...r, _meta: { [NS + "serverInfo"]: INFO } } : r } });
  switch (m.method) {
    case "server/discover": if (modern) return done({ supportedVersions: ALL, capabilities: CAPS, instructions: ABOUT, ...FRESH }); break;
    case "initialize": if (!modern) return done({ protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0], capabilities: CAPS, serverInfo: INFO, instructions: ABOUT }); break;
    case "ping": if (!modern) return done({}); break;
    case "tools/list": return done({ tools: [TOOL], ...(modern ? FRESH : {}) });
    case "tools/call": {
      if (params.name !== TOOL.name) return fail(modern ? 400 : 200, -32602, "There is no such tool. The one tool here is ask_kayaka.");
      const q = isObj(params.arguments) ? params.arguments.question : undefined, say = (t, isError) => done({ content: [{ type: "text", text: t }], isError });
      if (typeof q !== "string" || !q.trim()) return say("Please ask a question.", true);
      if (q.length > 500) return say("Please ask in 500 characters or fewer.", true);
      return say(answer(q.trim()), false);
    }
  }
  return fail(modern ? 404 : 200, -32601, "Method not found");
}
