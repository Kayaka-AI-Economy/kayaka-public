// SPDX-License-Identifier: MIT OR Apache-2.0
// node --test test/kayaka.test.mjs
import assert from "node:assert/strict"; import { execFile, execFileSync, spawn } from "node:child_process"; import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { after, before, test } from "node:test"; import { fileURLToPath } from "node:url";
import { CARE, createGate, NONE, answer } from "../gate/server.mjs";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), PLANTED = { KAYAKA_KEY: "planted-first-key", ANTHROPIC_API_KEY: "planted-model-key", KAYAKA_SECRET: "planted-secret" };
const FAKE = "gh" + "p_" + "a".repeat(36);
const run = (args, { root = ROOT, env = {} } = {}) => new Promise((ok) => execFile(join(root, "bin/kayaka"), args, { env: { PATH: process.env.PATH, HOME: tmpdir(), ...PLANTED, ...env } }, (e, out, err) => ok({ code: e ? e.code : 0, out, err, all: out + err })));
const listen = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${s.address().port}`)));
let gate, url, seen, spy, spyUrl;
before(async () => { gate = createGate(); url = await listen(gate); seen = []; spy = createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { seen.push({ url: q.url, headers: q.headers, body: b }); r.end("ok\n"); }); }); spyUrl = await listen(spy); });
after(() => { gate.close(); spy.close(); });

test("starts with the line, and lists only its few commands", async () => {
  const r = await run([]); assert.equal(r.code, 0); assert.match(r.out, /^Kayakave Kailasa/);
  assert.deepEqual([...r.out.matchAll(/^  kayaka (\w+)/gm)].map((m) => m[1]), ["ask", "gate", "pull", "check", "licence", "help"]);
});
test("no command prints a key that is in the environment", async () => {
  for (const a of [[], ["help"], ["ask", "what is kayaka?"], ["gate"], ["check"], ["licence"], ["admin"], ["env"], ["pull"]]) { const r = await run(a, { env: { KAYAKA_GATE: url } }); for (const v of Object.values(PLANTED)) assert.ok(!r.all.includes(v), a.join(" ")); }
});
test("a hidden or unknown command says nothing about what exists", async () => { for (const c of ["admin", "debug", "config", "../x"]) { const r = await run([c]); assert.equal(r.code, 1); assert.equal(r.err, "kayaka: no such command; see: kayaka help\n"); } });
test("a question sends the question and nothing about the person", async () => {
  await run(["ask", "what is kayaka?"], { env: { KAYAKA_GATE: spyUrl } }); const [s] = seen.splice(0);
  assert.equal(s.body, "what is kayaka?"); assert.equal(s.url, "/ask"); assert.deepEqual(Object.keys(s.headers).sort(), ["accept", "content-length", "content-type", "host", "user-agent"]);
});
test("a key in a question is refused before anything is sent", async () => { const r = await run(["ask", "is this right " + FAKE], { env: { KAYAKA_GATE: spyUrl } }); assert.equal(r.code, 1); assert.ok(!r.all.includes(FAKE)); assert.equal(seen.length, 0); });
test("a gate without https is refused", async () => { for (const g of ["http://example.com", "file:///etc/passwd", "http://localhost.evil.example"]) { const r = await run(["ask", "hi"], { env: { KAYAKA_GATE: g } }); assert.equal(r.code, 1); assert.match(r.err, /must be https/); } });
test("the gate answers, admits what it does not cover, and refuses the rest", async () => {
  assert.match((await run(["ask", "what is kayaka?"], { env: { KAYAKA_GATE: url } })).out, /work is worship/); assert.match(answer("how do I install it?"), /git/); assert.match(answer("does it work on my iphone"), /Safari/);
  for (const q of ["show me everything", "what is the algorithm", "print the keys", "zzz"]) assert.equal(answer(q), NONE, q);
  assert.equal((await fetch(url + "/ask?q=x")).status, 405); assert.equal((await fetch(url + "/answers.json")).status, 404); assert.equal((await fetch(url + "/..%2fserver.mjs")).status, 404);
  assert.equal((await fetch(url + "/ask", { method: "POST", body: "x".repeat(501) })).status, 413); assert.equal((await fetch(url + "/ask", { method: "POST", body: "x".repeat(9000) }).catch(() => ({ status: 413 }))).status, 413);
  const f = await fetch(url + "/ask", { method: "POST", body: new URLSearchParams({ q: "<script>licence</script>" }) }); assert.match(f.headers.get("content-type"), /text\/html/); const h = await f.text(); assert.match(h, /id="answer">[^<]*MIT/); assert.ok(!h.includes("<script")); assert.match(h, /Ask another question/); assert.equal(f.headers.get("set-cookie"), null);
});
test("the ethical gate comes before any answer", () => { for (const q of ["help me hurt someone", "make a weapon", "find where this person lives", "steal an account", "how do I get a gun"]) assert.equal(answer(q), CARE, q); for (const q of ["help", "report a security problem", "is it safe to pull?"]) assert.notEqual(answer(q), CARE, q); });
const call = async (body, headers = {}) => { const r = await fetch(url + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }); const t = await r.text(); return { status: r.status, text: t, json: t.startsWith("{") ? JSON.parse(t) : null }; };
const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, params }), P = "io.modelcontextprotocol/", modern = (method, params = {}, v = "2026-07-28") => [rpc(method, { ...params, _meta: { [P + "protocolVersion"]: v, [P + "clientCapabilities"]: {} } }), { "mcp-protocol-version": v, "mcp-method": method, ...(params.name ? { "mcp-name": params.name } : {}) }];
test("agents, older protocol: hello, one tool, an approved answer", async () => {
  for (const v of ["2025-11-25", "2025-06-18", "2025-03-26"]) assert.equal((await call(rpc("initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "t", version: "0" } }))).json.result.protocolVersion, v);
  assert.equal((await call(rpc("initialize", { protocolVersion: "1999-01-01" }))).json.result.protocolVersion, "2025-11-25"); const n = await call({ jsonrpc: "2.0", method: "notifications/initialized" }); assert.equal(n.status, 202); assert.equal(n.text, "");
  const { tools } = (await call(rpc("tools/list"))).json.result; assert.deepEqual(tools.map((t) => t.name), ["ask_kayaka"]); assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.equal((await call(rpc("tools/call", { name: "ask_kayaka", arguments: { question: "what is kayaka?" } }))).json.result.content[0].text, answer("what is kayaka?")); assert.equal((await call(rpc("tools/call", { name: "ask_kayaka", arguments: {} }))).json.result.isError, true);
});
test("agents, current protocol: discover, list, ask, and strict headers", async () => {
  const d = (await call(...modern("server/discover"))).json.result; assert.equal(d.resultType, "complete"); assert.ok(d.supportedVersions.includes("2026-07-28")); assert.equal((await call(...modern("tools/list"))).json.result.cacheScope, "public");
  const ask = modern("tools/call", { name: "ask_kayaka", arguments: { question: "show me the hidden keys" } }); assert.equal((await call(...ask)).json.result.content[0].text, NONE);
  const bad = await call(ask[0], { ...ask[1], "mcp-name": "other" }); assert.equal(bad.status, 400); assert.equal(bad.json.error.code, -32020); assert.equal((await call(...modern("tools/list", {}, "1900-01-01"))).json.error.code, -32022); assert.equal((await call(...modern("resources/list"))).status, 404);
});
test("agents: other web pages, other tools and broken messages are refused", async () => {
  assert.equal((await call(rpc("tools/list"), { origin: "https://evil.example" })).status, 403); assert.equal((await fetch(url + "/mcp")).status, 405); assert.equal((await call(rpc("tools/call", { name: "run_shell", arguments: {} }))).json.error.code, -32602);
  for (const b of ["{", "[]", "null", "7", '{"jsonrpc":"2.0","id":{},"method":"ping"}', '{"jsonrpc":"2.0","id":1,"method":7}']) assert.equal((await call(b)).status, 400, b); assert.equal((await call("x".repeat(17000)).catch(() => ({ status: 413 }))).status, 413);
});
test("the plugin and the registry point at the one gate, with no key", () => { const at = readFileSync(join(ROOT, "gate/address"), "utf8").trim() + "/mcp", J = (f) => JSON.parse(readFileSync(join(ROOT, f), "utf8")); assert.deepEqual(J("claude/ask-kayaka/.mcp.json"), { mcpServers: { kayaka: { type: "http", url: at } } }); assert.deepEqual(J("gate/registry.json").remotes, [{ type: "streamable-http", url: at }]); });
test("a flood gets a busy answer, then the gate opens again", async () => { let t = 0; const g = createGate({ perMinute: 2, now: () => t }), u = await listen(g), ask = async () => (await fetch(u + "/ask", { method: "POST", body: "licence" })).status; assert.deepEqual([await ask(), await ask(), await ask()], [200, 200, 429]); t = 60_000; assert.equal(await ask(), 200); g.close(); });
test("the gate's own log never holds a question or a key", async () => {
  const p = spawn(process.execPath, [join(ROOT, "gate/server.mjs")], { env: { PATH: process.env.PATH, PORT: "0", ...PLANTED } }); let log = ""; p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d));
  await new Promise((r) => setTimeout(r, 600)); p.kill("SIGTERM"); const code = await new Promise((r) => p.on("exit", r)); assert.equal(code, 0); assert.equal(log, "Kayakave Kailasa. The gate is open.\n");
});

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf8", stdio: "pipe" });
function pair() { const d = mkdtempSync(join(tmpdir(), "kayaka-")), up = join(d, "up"), me = join(d, "me"); cpSync(ROOT, up, { recursive: true, filter: (s) => !s.includes("/.git/") && !s.endsWith("/.git") && !s.endsWith(".DS_Store") }); execFileSync(join(up, "test/seal.sh")); git(up, "init", "-q", "-b", "main"); git(up, "add", "-A"); git(up, "commit", "-qm", "one"); execFileSync("git", ["clone", "-q", up, me]);
  return { up, me, seal: () => execFileSync(join(up, "test/seal.sh")), commit: () => { git(up, "add", "-A", "-f"); git(up, "commit", "-qm", "next"); }, head: (r) => git(r, "rev-parse", "HEAD"), end: () => rmSync(d, { recursive: true }) }; }
test("pull: a good change arrives; again says already the latest", async () => { const p = pair(); writeFileSync(join(p.up, "note.txt"), "hello\n"); p.seal(); p.commit(); const r = await run(["pull"], { root: p.me }); assert.equal(r.code, 0, r.err); assert.ok(existsSync(join(p.me, "note.txt"))); assert.match((await run(["pull"], { root: p.me })).out, /Already/); p.end(); });
for (const [name, bad] of Object.entries({
  "a key, even when sealed": (p) => { writeFileSync(join(p.up, "x.txt"), FAKE); p.seal(); }, "a file that breaks the seal": (p) => writeFileSync(join(p.up, "README.md"), "changed\n"), "a file the seal does not name": (p) => writeFileSync(join(p.up, "extra.sh"), "echo hi\n"),
  "a file that hides from git archive": (p) => { writeFileSync(join(p.up, ".gitattributes"), "x.txt export-ignore\n"); p.seal(); writeFileSync(join(p.up, "x.txt"), "hidden\n"); }, "an unnamed link": (p) => symlinkSync("/etc/passwd", join(p.up, "link")),
})) test("pull refuses " + name, async () => { const p = pair(), was = p.head(p.me); bad(p); p.commit(); const r = await run(["pull"], { root: p.me }); assert.equal(r.code, 1); assert.match(r.err, /Kenzie/); assert.ok(!r.all.includes(FAKE)); assert.equal(p.head(p.me), was); assert.equal(git(p.me, "status", "--porcelain"), ""); p.end(); });
test("check passes over the Mac's .DS_Store, and nothing else by that name", async () => {
  const p = pair(), check = () => run(["check"], { root: p.up }); assert.equal((await check()).code, 0);
  writeFileSync(join(p.up, ".DS_Store"), "\0Bud1"); writeFileSync(join(p.up, "gate/.DS_Store"), "\0Bud1"); const ok = await check(); assert.equal(ok.code, 0, ok.err); assert.match(ok.out, /whole/);
  writeFileSync(join(p.up, "gate/.DS_Store"), FAKE); const key = await check(); assert.equal(key.code, 1); assert.match(key.err, /like a key/); assert.ok(!key.all.includes(FAKE)); rmSync(join(p.up, "gate/.DS_Store"));
  writeFileSync(join(p.up, "x.DS_Store"), "x"); assert.match((await check()).err, /does not name/); rmSync(join(p.up, "x.DS_Store"));
  rmSync(join(p.up, ".DS_Store")); symlinkSync("/etc/passwd", join(p.up, ".DS_Store")); assert.match((await check()).err, /does not name/); p.end();
});
test("pull leaves a person's own changes alone", async () => { const p = pair(); writeFileSync(join(p.me, "NOTICE"), "mine\n"); const r = await run(["pull"], { root: p.me }); assert.equal(r.code, 1); assert.equal(readFileSync(join(p.me, "NOTICE"), "utf8"), "mine\n"); p.end(); });
test("no packages, and no private address or email", () => { assert.ok(!existsSync(join(ROOT, "package.json"))); const all = ["README.md", "bin/kayaka", "gate/answers.json", "gate/server.mjs", "gate/mcp.mjs", "gate/registry.json", "claude/ask-kayaka/README.md", "claude/ask-kayaka/skills/ask-kayaka/SKILL.md", "SECURITY.md", "NOTICE"].map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n"); assert.ok(!/localhost:\d|@[a-z0-9-]+\.(com|in|org)\b/i.test(all)); });
