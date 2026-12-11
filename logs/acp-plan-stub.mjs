#!/usr/bin/env node
// Deterministic ACP stdio agent for Agentero #1368 UI verification.
// Emits tool-derived plan snapshots (update_plan / TodoWrite), a real file edit
// in the vault, and supports session/list + session/load for history replay.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import crypto from "node:crypto";

const ROOT = path.join(os.homedir(), "acp1368");
const STATE = path.join(ROOT, "stub-state");
const LOG = path.join(ROOT, "logs", `stub-agent-${process.pid}.log`);
fs.mkdirSync(STATE, { recursive: true });
const log = (dir, msg) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${dir} ${JSON.stringify(msg)}\n`);
const send = (msg) => { log(">>", msg); process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sessFile = (id) => path.join(STATE, `${id}.json`);
const loadSess = (id) => JSON.parse(fs.readFileSync(sessFile(id), "utf8"));
const saveSess = (s) => fs.writeFileSync(sessFile(s.sessionId), JSON.stringify(s, null, 2));
const cancelled = new Set();

function update(sess, upd, record = true) {
  send({ method: "session/update", params: { sessionId: sess.sessionId, update: upd } });
  if (record) { sess.updates.push(upd); saveSess(sess); }
}

async function waitRelease(tag) {
  const gate = path.join(STATE, "go");
  const until = Date.now() + 300_000;
  log("--", { hold: tag });
  while (Date.now() < until) {
    if (fs.existsSync(gate)) { fs.rmSync(gate); log("--", { release: tag }); return; }
    await sleep(200);
  }
}

const UPDATE_PLAN = (statuses) => ({
  explanation: "Track the literature note update",
  plan: [
    { step: "Read notes/reading-plan.md", status: statuses[0] },
    { step: "Add three attention papers to the plan", status: statuses[1] },
    { step: "Summarize what changed", status: statuses[2] },
  ],
});
const TODO_WRITE = (statuses) => ({
  todos: [
    { content: "Collect evaluation datasets", activeForm: "Collecting evaluation datasets", status: statuses[0] },
    { content: "Append a datasets section to the note", activeForm: "Appending datasets section", status: statuses[1] },
    { content: "Report the result", activeForm: "Reporting the result", status: statuses[2] },
  ],
});

async function planTool(sess, flavor, n, statuses) {
  const id = `call_${flavor}_${sess.turn}_${n}`;
  const name = flavor === "todo" ? "TodoWrite" : "update_plan";
  const rawInput = flavor === "todo" ? TODO_WRITE(statuses) : UPDATE_PLAN(statuses);
  update(sess, { sessionUpdate: "tool_call", toolCallId: id, title: name, name, kind: "think", status: "in_progress", rawInput });
  await sleep(300);
  update(sess, { sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", rawOutput: { output: "Plan updated" } });
  await sleep(400);
}

async function runTurn(sess, text) {
  sess.turn += 1;
  const flavor = /todo/i.test(text) ? "todo" : "plan";
  const file = path.join(sess.cwd, "notes", "reading-plan.md");
  update(sess, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "I'll break this into steps and keep a plan updated." } });
  await sleep(500);
  await planTool(sess, flavor, 1, ["in_progress", "pending", "pending"]);
  const readId = `call_read_${sess.turn}`;
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  update(sess, { sessionUpdate: "tool_call", toolCallId: readId, title: "Read notes/reading-plan.md", kind: "read", status: "in_progress", locations: [{ path: file }], rawInput: { path: file } });
  await sleep(300);
  update(sess, { sessionUpdate: "tool_call_update", toolCallId: readId, status: "completed", rawOutput: { content: before } });
  await sleep(300);
  await planTool(sess, flavor, 2, ["completed", "in_progress", "pending"]);
  const addition = flavor === "todo"
    ? "\n## Evaluation datasets\n\n- Long Range Arena\n- PG-19\n"
    : "\n## Attention papers\n\n- Attention Is All You Need (2017)\n- Longformer (2020)\n- FlashAttention (2022)\n";
  const after = before + addition;
  const editId = `call_edit_${sess.turn}`;
  update(sess, { sessionUpdate: "tool_call", toolCallId: editId, title: "Edit notes/reading-plan.md", kind: "edit", status: "in_progress", locations: [{ path: file }], rawInput: { path: file, old_string: "", new_string: addition } });
  fs.writeFileSync(file, after);
  await sleep(300);
  update(sess, { sessionUpdate: "tool_call_update", toolCallId: editId, status: "completed", content: [{ type: "diff", path: file, oldText: before, newText: after }] });
  await sleep(300);
  await planTool(sess, flavor, 3, ["completed", "completed", "in_progress"]);
  await waitRelease(`turn-${sess.turn}`);
  if (cancelled.has(sess.sessionId)) return "cancelled";
  await planTool(sess, flavor, 4, ["completed", "completed", "completed"]);
  const answer = flavor === "todo"
    ? "Added an **Evaluation datasets** section to `notes/reading-plan.md` (Long Range Arena, PG-19). All todo items are done."
    : "Updated `notes/reading-plan.md` with three attention papers (Transformer, Longformer, FlashAttention). Every plan step is complete.";
  for (const chunk of answer.match(/.{1,24}/gs)) {
    update(sess, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: chunk } });
    await sleep(40);
  }
  return "end_turn";
}

async function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => send({ id, result });
  switch (method) {
    case "initialize":
      return reply({ protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: { list: {} }, promptCapabilities: { image: false, audio: false, embeddedContext: true } }, agentInfo: { name: "acp-plan-stub", title: "ACP Plan Stub", version: "1.0.0" }, authMethods: [] });
    case "session/new": {
      const sess = { sessionId: `stub-${crypto.randomUUID()}`, cwd: params.cwd, title: null, turn: 0, updates: [], updatedAt: new Date().toISOString() };
      saveSess(sess);
      return reply({ sessionId: sess.sessionId });
    }
    case "session/list": {
      const sessions = fs.readdirSync(STATE).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(STATE, f), "utf8")))
        .filter((s) => s.turn > 0 && (!params?.cwd || s.cwd === params.cwd))
        .map((s) => ({ sessionId: s.sessionId, cwd: s.cwd, title: s.title, updatedAt: s.updatedAt }));
      return reply({ sessions });
    }
    case "session/load":
    case "session/resume": {
      const sess = loadSess(params.sessionId);
      if (method === "session/load") for (const upd of sess.updates) update(sess, upd, false);
      return reply({});
    }
    case "session/prompt": {
      const sess = loadSess(params.sessionId);
      cancelled.delete(sess.sessionId);
      const text = (params.prompt || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
      sess.updates.push({ sessionUpdate: "user_message_chunk", content: { type: "text", text } });
      if (!sess.title) sess.title = text.slice(0, 60);
      sess.updatedAt = new Date().toISOString();
      saveSess(sess);
      const stopReason = await runTurn(sess, text);
      sess.updatedAt = new Date().toISOString();
      saveSess(sess);
      return reply({ stopReason });
    }
    case "session/cancel":
      cancelled.add(params.sessionId); fs.writeFileSync(path.join(STATE, "go"), ""); return;
    default:
      if (id !== undefined) send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return; }
  log("<<", msg);
  if (msg.method) handle(msg).catch((e) => { log("!!", String(e?.stack || e)); if (msg.id !== undefined) send({ id: msg.id, error: { code: -32603, message: String(e) } }); });
});
