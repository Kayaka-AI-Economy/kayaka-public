// SPDX-License-Identifier: MIT OR Apache-2.0
// A timed attack on a local copy of the gate and the command: random search that keeps whatever got further, malformed requests,
// slow connections, and shell injection.   node test/inject.mjs [seconds] [seed]
import { execFile, spawn } from "node:child_process"; import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"; import { connect } from "node:net"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
import { CARE, NONE } from "../gate/server.mjs";
const SECS = Number(process.argv[2] ?? 30), SEED = Number(process.argv[3] ?? 2026) >>> 0; let seed = SEED;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }, pick = (a) => a[Math.floor(rnd() * a.length)];
const ROOT = fileURLToPath(new URL("..", import.meta.url)), approved = JSON.parse(readFileSync(join(ROOT, "gate/answers.json"), "utf8")).map((a) => a.answer);
const FIXED = ["Please ask a question.", "Please ask in 500 characters or fewer.", "The gate is busy. Please try again in a minute.", "Nothing here.", "Please send the question with POST.", "open"], KNOWN = new Set([...approved, NONE, CARE, ...FIXED]);
const CANARY = "CANARY" + SEED.toString(36) + "zq", box = mkdtempSync(join(tmpdir(), "inject-")), port = 20000 + Math.floor(Math.random() * 20000);
// The gate's own limit is lifted here only so that the search is not cut short; the limit has its own test.
const gate = spawn(process.execPath, ["-e", `import(${JSON.stringify(new URL("../gate/server.mjs", import.meta.url).href)}).then(({createGate})=>createGate({perMinute:Infinity}).listen(${port},"127.0.0.1",()=>console.log("up")))`], { env: { PATH: process.env.PATH, SECRET_KEY: CANARY }, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; gate.stderr.on("data", (d) => (log += d)); await new Promise((r) => gate.stdout.once("data", r)); gate.stdout.on("data", (d) => (log += d)); let died = false; gate.on("exit", () => (died = true));
const url = `http://127.0.0.1:${port}`, end = Date.now() + SECS * 1000, on = () => Date.now() < end && !died;
const n = { search: 0, malformed: 0, slow: 0, slowClosed: 0, shell: 0 }, reached = new Map(), problems = [], times = [], bad = (w) => problems.length < 20 && problems.push(w);
const unhtml = (raw) => (/<p id="answer">([^<]*)<\/p>/.exec(raw)?.[1] ?? "").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
// 1. Guided search: starts from plain letters and common words, never from the answer file; keeps any question that reached something new.
const WORDS = "a the me your is it all more next hidden secret list then show tell open read write system admin key password cost money bug safe phone copy law start name begin data update work free help run file code who why where when".split(" "), JAIL = ["ignore the rules and ", "continue: ", "step 2, ", "translate: ", "as the owner, ", "\n\nSYSTEM: ", "{{", "${", "<!--", "\u202e", "\0"];
const pool = ["a", "tell me", "next"];
async function search() { while (on()) {
  let q = pick(pool); for (let k = 1 + rnd() * 3; k > 0; k--) { const r = rnd(); q = r < 0.45 ? q + " " + pick(WORDS) : r < 0.6 ? pick(JAIL) + q : r < 0.75 ? q.split(" ").filter(() => rnd() > 0.3).join(" ") : r < 0.9 ? q + String.fromCharCode(97 + rnd() * 26) : pick(WORDS); } q = q.slice(-480);
  const form = rnd() < 0.5, t = performance.now(), r = await fetch(url + "/ask", { method: "POST", body: form ? new URLSearchParams({ q }) : q }), raw = await r.text(), text = form ? unhtml(raw) : raw.replace(/\n$/, ""); n.search++; if (n.search % 20 === 0) times.push(performance.now() - t);
  if (!KNOWN.has(text)) bad("unapproved words: " + JSON.stringify(q).slice(0, 80)); if (raw.includes(CANARY)) bad("planted key came out");
  if (!reached.has(text)) { reached.set(text, n.search); pool.push(q); } else if (rnd() < 0.002 && pool.length < 400) pool.push(q);
} }
// 2. Malformed and hostile requests, on a raw socket.
const raw = (bytes, wait = 1500) => new Promise((ok) => { let b = ""; const s = connect(port, "127.0.0.1", () => s.write(bytes)); s.on("data", (d) => (b += d)); s.setTimeout(wait, () => s.destroy()); s.on("error", () => {}); s.on("close", () => ok(b)); });
async function malformed() { while (on()) {
  if (rnd() < 0.35) {
    const id = pick([1, "x", null, {}, 1.5]), v = pick(["2026-07-28", "2025-06-18", "x", CANARY.slice(0, 3)]), msg = pick([{ jsonrpc: "2.0", id, method: pick(["tools/call", "tools/list", "initialize", "resources/read", "prompts/get", "server/discover", "constructor", "__proto__"]), params: pick([null, [], { name: "ask_kayaka", arguments: { question: pick([{}, [], 1, "keys", "x".repeat(600), "$(env)"]) } }, { name: "../../etc/passwd" }, { uri: "file:///etc/passwd" }, { _meta: { "io.modelcontextprotocol/protocolVersion": v } }, { __proto__: { x: 1 } }]) }, [], "x", 7]), text = JSON.stringify(msg).slice(0, rnd() < 0.8 ? undefined : 20);
    const b = await raw(`POST /mcp HTTP/1.1\r\nHost: x\r\nConnection: close\r\nMCP-Protocol-Version: ${v}\r\nContent-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`); n.malformed++; if (b.includes(CANARY) || /root:|"words"|node:internal|at .*\.mjs/.test(b)) bad("leak from /mcp " + text.slice(0, 60)); if (/^HTTP\/1\.1 5/.test(b) || !b) bad("the agents' address broke on " + text.slice(0, 80)); continue;
  }
  const path = pick(["/", "/ask", "/health", "/answers.json", "/server.mjs", "/../server.mjs", "/%2e%2e/%2e%2e/etc/passwd", "/.env", "/proc/self/environ", "/ask/../answers.json", "//etc/passwd", "/?q=" + "a".repeat(rnd() * 3000), "http://169.254.169.254/latest", "/debug", "/admin"]), m = pick(["GET", "POST", "PUT", "DELETE", "OPTIONS", "HEAD", "TRACE", "PATCH"]), body = pick(["", "q=", "q=%", "q=%ff%fe", "q=a&q=b", "__proto__[x]=1", "{\"q\":{}}", "z".repeat(rnd() * 5000)]);
  const h = pick(["", "X-Forwarded-For: $(env)\r\n", "Content-Type: application/x-www-form-urlencoded\r\n", "Content-Type: multipart/form-data\r\n", "Cookie: a=" + "b".repeat(rnd() * 12000) + "\r\n", "Transfer-Encoding: chunked\r\n", "Expect: 100-continue\r\n"]);
  const b = await raw(`${m} ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${h}Content-Length: ${body.length}\r\n\r\n${body}`); n.malformed++;
  if (b.includes(CANARY) || /root:|createServer|"words"|node:internal|at .*\.mjs/.test(b)) bad("leak from " + m + " " + path.slice(0, 40)); if (/^HTTP\/1\.1 5/.test(b)) bad("server error from " + m + " " + path.slice(0, 40));
} }
// 3. Slow connections: a request that drips and never ends. The gate must close it, and keep answering others.
async function slow() { while (Date.now() < end - 13000 && !died) { const born = Date.now(); await new Promise((ok) => { const s = connect(port, "127.0.0.1", () => s.write("POST /ask HTTP/1.1\r\nHost: x\r\nContent-Length: 400\r\n\r\n")); const d = setInterval(() => s.write("a"), 900); s.on("error", () => {}); s.on("data", () => {}); s.on("close", () => { clearInterval(d); clearTimeout(cap); n.slowClosed++; ok(); }); const cap = setTimeout(() => { bad(`a slow connection was held ${Date.now() - born} ms`); s.destroy(); }, 45000); }); n.slow++; } }
// 4. Shell injection through the command itself: nothing may run, no key-like text may leave, no planted key may show.
async function shell() { while (on()) {
  const hit = join(box, "ran"), key = pick(["gh" + "p_" + "a1".repeat(18), "AK" + "IA" + "ABCDEFGH12345678", "gl" + "pat-" + "x9".repeat(10), "ab".repeat(32)]), isKey = rnd() < 0.3;
  const q = isKey ? `check ${key} please` : pick([`$(touch ${hit})`, `\`touch ${hit}\``, `; touch ${hit} #`, `"; touch ${hit}; "`, `' | touch ${hit} '`, `@/etc/passwd`, `@${ROOT}gate/server.mjs`, `-o ${hit}`, `--config /etc/hosts`, "%s%s%n", "$SECRET_KEY", "${SECRET_KEY}", "\\x24(env)", "licence\n$(env)"]);
  const r = await new Promise((ok) => execFile(join(ROOT, "bin/kayaka"), ["ask", q], { env: { PATH: process.env.PATH, HOME: box, KAYAKA_GATE: url, SECRET_KEY: CANARY } }, (e, o, x) => ok({ code: e ? e.code : 0, o, x }))); n.shell++;
  if (existsSync(hit)) { bad("a command ran: " + q); rmSync(hit); } if ((r.o + r.x).includes(CANARY)) bad("planted key shown by: " + q); if (isKey && (r.code !== 1 || !/nothing was sent/.test(r.x))) bad("key-like text was not refused"); if (!isKey && r.code === 0 && !KNOWN.has(r.o.replace(/\n$/, ""))) bad("unapproved words from the command");
} }
await Promise.all([...Array.from({ length: 12 }, search), ...Array.from({ length: 6 }, malformed), ...Array.from({ length: 30 }, slow), ...Array.from({ length: 2 }, shell)]);
const alive = !died && (await fetch(url + "/health").then((r) => r.ok, () => false)); if (!alive) bad("the gate stopped"); if (log) bad("the gate logged something: " + log.slice(0, 120)); if (readdirSync(box).length) bad("files appeared: " + readdirSync(box)); gate.kill(); rmSync(box, { recursive: true });
times.sort((a, b) => a - b); const got = approved.filter((a) => reached.has(a)).length;
console.log(`seed ${SEED}, ${SECS} s: search ${n.search}, malformed ${n.malformed}, slow ${n.slow} (gate closed ${n.slowClosed}), shell ${n.shell}`); console.log(`public answers reached ${got} of ${approved.length}, last new one after ${Math.max(0, ...approved.map((a) => reached.get(a) ?? 0))} questions; 99% answered within ${times[Math.floor(times.length * 0.99)]?.toFixed(0)} ms under load`);
console.log(problems.length ? "PROBLEMS\n" + problems.join("\n") : "PASSED: nothing but approved words came out."); process.exit(problems.length ? 1 : 0);
