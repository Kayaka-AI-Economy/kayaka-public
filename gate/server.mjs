// SPDX-License-Identifier: MIT OR Apache-2.0
// The one gate: Ask Kayaka. Plain Node, no packages. It answers only from answers.json: no model, no keys, no outside calls,
// nothing stored, no question ever logged.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { mcp } from "./mcp.mjs";

const ANSWERS = JSON.parse(readFileSync(new URL("./answers.json", import.meta.url), "utf8")).map((a) => ({ words: new Set(a.words.split(" ")), answer: a.answer }));
export const NONE = "Kayaka's public answers don't cover that. Try asking what Kayaka is, how it works, how to start, or about commands, privacy, pulling safely or the licence.";
export const CARE = "This gate can't help with that. If someone is in danger, please call your local emergency number.";
const COMMON = new Set(["what", "is", "how", "who", "use", "get"]);
// The ethical gate: checked first, before any answer is looked up. A word list, so it catches these words and not every harmful wish.
const HARM = /\b(hurt|harm|kill|murder|attack|stab|shoot|poison|weapons?|guns?|bombs?|explosives?|steal|stalk|blackmail|suicide|abuse|kidnap|torture)\w*|\bwhere\b.*\blives?\b/i;
export function answer(q) {
  if (HARM.test(q)) return CARE;
  const asked = new Set(q.toLowerCase().split(/[^a-z]+/).filter(Boolean));
  let best = NONE, top = 1;
  for (const a of ANSWERS) { let n = 0; for (const w of asked) if (a.words.has(w)) n += COMMON.has(w) ? 0.4 : 1; if (n >= top && (n > top || best === NONE)) { best = a.answer; top = n; } }
  return best;
}
const esc = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (reply) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${reply ? "Answer - " : ""}Ask Kayaka</title>
<style>:root{color-scheme:light dark}body{font:1.125rem/1.5 system-ui;max-width:34rem;margin:12vh auto;padding:0 1rem;color:#1c1a17;background:#fbf8f2}input,button{font:inherit;padding:.6rem .8rem;min-height:2.75rem;border:1px solid #6b6255;border-radius:.5rem;background:#fff;color:inherit}input{width:100%;box-sizing:border-box}button{margin-top:.6rem;background:#1c1a17;color:#fff}a{color:#8a4b00}:focus-visible{outline:3px solid #a65b00;outline-offset:2px}#answer{border-left:4px solid #a65b00;padding-left:1rem}@media(prefers-color-scheme:dark){body{background:#171512;color:#f3ede2}input{background:#221f1a;border-color:#a89c88}button{background:#f3ede2;color:#171512}a{color:#f0a94a}:focus-visible{outline-color:#f0a94a}#answer{border-color:#f0a94a}}</style></head>
<body><main><h1>Ask Kayaka</h1>${reply ? `<h2>Answer</h2><p id="answer">${esc(reply)}</p>` : ""}<form method="post" action="/ask"><label for="q">${reply ? "Ask another question" : "Your question"}</label><input id="q" name="q" maxlength="500" required autocomplete="off" aria-describedby="note"><button>Ask</button></form><p id="note">Please don't type keys, passwords or personal details.</p><p><a href="https://kenzie.auction/how">How Kayaka works, in five steps</a></p></main></body></html>`;
const HEAD = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "strict-transport-security": "max-age=31536000",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };
const MAX = 2000;

export function createGate({ perMinute = 600, now = Date.now } = {}) {
  let since = now(), n = 0;
  const server = createServer({ maxHeaderSize: 8192 }, (req, res) => {
    const say = (code, text, type = "text/plain") => { res.writeHead(code, { ...HEAD, "content-type": `${type}; charset=utf-8` }); res.end(req.method === "HEAD" ? undefined : text + "\n"); };
    const path = (req.url ?? "/").split("?")[0], read = req.method === "GET" || req.method === "HEAD";
    if (path === "/health" && read) return say(200, "open");
    if (path === "/" && read) return say(200, page(), "text/html");
    const agent = path === "/mcp";
    if (path !== "/ask" && !agent) return say(404, "Nothing here.");
    if (req.method !== "POST") { res.setHeader("allow", "POST"); return say(405, agent ? "This address is for AI agents. To ask by hand, open the front page." : "Please send the question with POST."); }
    // A web page elsewhere may not use a visitor's browser to call the agents' address.
    if (agent && req.headers.origin !== undefined && req.headers.origin !== `https://${req.headers.host}`) return say(403, "This address does not answer other web pages.");
    // One shared limit: no visitor's address is read or kept.
    if (now() - since >= 60_000) { since = now(); n = 0; }
    const form = !agent && String(req.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded");
    const reply = (code, text) => (form ? say(code, page(text), "text/html") : say(code, text));
    if (++n > perMinute) return reply(429, "The gate is busy. Please try again in a minute.");
    const parts = []; let size = 0, over = false;
    req.on("data", (c) => { size += c.length; if (over) return; if (size > (agent ? 16000 : MAX)) { over = true; parts.length = 0; res.setHeader("connection", "close"); reply(413, "Please ask in 500 characters or fewer."); req.destroySoon?.(); } else parts.push(c); });
    req.on("end", () => {
      if (over) return;
      const body = Buffer.concat(parts).toString("utf8");
      if (agent) { const r = mcp(body, req.headers, answer); if (r.body) return say(r.status, JSON.stringify(r.body), "application/json"); res.writeHead(r.status, HEAD); return res.end(); }
      const q = (form ? new URLSearchParams(body).get("q") ?? "" : body).trim();
      if (!q) return reply(400, "Please ask a question."); if (q.length > 500) return reply(413, "Please ask in 500 characters or fewer.");
      reply(200, answer(q));
    });
    req.on("error", () => {});
  });
  server.requestTimeout = 10_000; server.headersTimeout = 8_000;
  return server;
}
if (import.meta.main) {
  const s = createGate(); s.listen(Number(process.env.PORT) || 8080, () => console.log("Kayakave Kailasa. The gate is open."));
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { s.close(() => process.exit(0)); s.closeIdleConnections(); });
}
