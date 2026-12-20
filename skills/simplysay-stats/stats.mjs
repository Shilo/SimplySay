#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, createReadStream, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, cpus, homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import * as zlib from 'node:zlib';

// Codex compresses older chats to .jsonl.zst. Node 22.15 and later can read them.
export const canReadZstd = typeof zlib.createZstdDecompress === 'function' && typeof zlib.zstdDecompressSync === 'function';

// Brysbaert (2019): adults read English non-fiction silently at 238 words per minute on average. The time saved uses
// that mean. The spread for slow and fast readers (175 to 300) is in docs/stats-command.md, "Reading rate".
export const READING_RATE = 238;
const MIN_WITH = 20; // matched prompts with SimplySay before a saving is shown
const MIN_SESSIONS = 5; // ...in at least this many chats (sessions)
const MIN_GROUP_WITH = 5; // prompts with SimplySay a group (agent, model, kind of work) needs to count
const MIN_WITHOUT = 10; // prompts without SimplySay a group needs to count
const WINDOW_DAYS = 30; // baseline: the newest prompts without SimplySay, from this many days before the first with it
const BASE_TARGET = 30; // ...widened to older prompts until a group has this many
const BOOTSTRAP_ROUNDS = 400;
const PLACEBO_POINTS = 10; // a placebo drop this large, outside its range of chance, prints a warning
const DAY = 864e5;

// The first sentence of every released SimplySay text. Add the new one when a text ships (docs/versions.md).
export const releasedMarkers = [
  'Keep replies to people short, because they want to read less.', // n6s
  'Keep replies to people short and easy to read, but never at the cost of a fact they need.', // j1
  'Keep replies to people tiny.', // i1
  'Only shorten messages sent directly to people.', // bare
  'Give the shortest natural answer that fully serves the reader.', // earlier wording
  'Only for chat directly to people.', // earlier wording
];

// The first sentence of the text in this package, so a new release is found without a code change.
export function firstSentence(skill) {
  const body = skill.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const line = body.split('\n').find(text => text.trim() && !text.startsWith('#'));
  return line?.match(/^.*?[.!?](?=\s|$)/)?.[0].trim();
}

function packageMarker() {
  try {
    return firstSentence(readFileSync(new URL('../simplysay/SKILL.md', import.meta.url), 'utf8'));
  } catch {
    return undefined; // installed without the main skill next to it
  }
}

// Hosts and orchestrators that send an agent's message as a prompt. The reply goes to an agent, not a person.
const fromAgent = /^\s*(\[T3 Code: the agent|Delegated task|\[Historical|Another Claude session|Context handoff|Background command|Update on pull request)/i;
// Host text, not a person: system tags, interruptions, compaction, and this command's own run.
// Host tags are lowercase words joined by - or _ (<local-command-stdout>, <environment_context>) or a few known words.
// A person's own "<Button> crashes" stays a prompt.
const notPrompt = /^\s*(<(?!command-name|command-message)([a-z]+[-_][\w-]*|image|skill|system|user_instructions)[\s>]|\[Request interrupted|This session is being continued|<command-(name|message)>\/?(compact|clear|(simplysay:)?simplysay-stats)\b)/;
// Host messages that start separate work (a background task's result, an interruption). In Codex they end the open
// turn, so the agent's reply to them is not added to the person's prompt. Other Codex host text is context and is skipped.
const separateWork = /^\s*<(task-notification|turn_aborted|subagent_notification)\b/;
// IDE context blocks that come before the person's own words in the same prompt.
const leadingContext = /^\s*(<(ide_[\w-]+|system-reminder)>[\s\S]*?<\/\2>\s*)+/;
const noSpaces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const splitter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
// A word is a run of text between spaces (or dashes) with at least one letter or digit, as a reader sees it:
// src/file.ts:42, C:\Users\x, 1,234 and a URL are one word each. Link targets in [text](url) are not shown, so not
// counted; list numbers and bullets are not words. Code-block words are also counted apart, as code.
// Chinese, Japanese, Thai and similar scripts have no spaces between words, so a word splitter counts them.
const fence = /^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?)?(?:\n {0,3}\1[`~]*[ \t]*(?=\n|$)|$(?![\s\S]))/gm;
const chunk = /[^\s\u2013\u2014]+/g;
const wordy = /[\p{L}\p{N}]/u;
const listMark = /^[ \t]*(?:\d+[.)]|[-*+])[ \t]+/gm;
const linkTarget = /\]\([^)\s]*(?:\s+"[^"]*")?\)/g;
export function measure(text) {
  let code = 0, codeCjk = 0;
  const prose = String(text).replace(fence, block => { for (const piece of block.replace(/^[^\n]*\n?/, '').replace(/\n? {0,3}[`~]{3,}[ \t]*$/, '').match(chunk) ?? []) if (wordy.test(piece)) { code++; if (noSpaces.test(piece)) codeCjk++; } return '\n'; })
    .replace(linkTarget, ']').replace(listMark, '');
  let words = 0;
  let cjk = 0;
  for (const piece of prose.match(chunk) ?? []) {
    if (!wordy.test(piece)) continue;
    if (!splitter || !noSpaces.test(piece)) { words++; continue; }
    for (const part of splitter.segment(piece)) if (part.isWordLike) { words++; if (noSpaces.test(part.segment)) cjk++; }
  }
  return { words, code, cjk: cjk + codeCjk };
}
export const countWords = text => measure(text).words;

// One turn is one prompt from the person and every text message the agent showed before the next prompt.
// Replies arrive as word counts: extraction counts them, so no reply text is kept in memory.
class Chat {
  constructor(host, turns, since, session) { Object.assign(this, { host, turns, since, session, on: false, estimated: false, turn: null, model: undefined, agentChat: false, prompts: 0 }); }
  // In Claude Code, host text in the prompt's place (a task notification, command output) ends the open turn,
  // so the replies after it are not added to the person's prompt. Codex sends context such as
  // <environment_context> between the prompt and its reply, so there only host text that starts separate work ends it.
  prompt(text, at, sig = text) {
    text = text.replace(leadingContext, '');
    if (!text.trim() || notPrompt.test(text)) return this.host === 'Claude Code' || separateWork.test(text) ? this.close() : undefined;
    // A chat that an agent started (a delegated task) never reaches a person directly.
    if (fromAgent.test(text)) { if (!this.prompts++) this.agentChat = true; return this.close(); }
    this.prompts++;
    this.close();
    if (this.agentChat) return null;
    this.turn = { host: this.host, session: this.session, on: this.on, estimated: this.estimated, model: this.model, text, sig, at, tools: 0, messages: new Map(), result: null };
    return this.turn;
  }
  // A resumed Claude Code file repeats a prompt that an earlier file already counted. Its new replies belong to that turn.
  reopen(turn) {
    this.close();
    this.session = turn.session; // the resumed chat: its new turns join the same session
    if (turn.result) { turn.result.dropped = true; turn.result = null; }
    this.turn = turn;
  }
  say(id, counts) {
    if (!this.turn || counts == null) return; // null: no text at all. 0 words: text that was all code, still a message
    const sum = this.turn.messages.get(id) ?? { words: 0, code: 0, cjk: 0 };
    this.turn.messages.set(id, { words: sum.words + counts.words, code: sum.code + counts.code, cjk: sum.cjk + counts.cjk });
  }
  close() {
    const turn = this.turn;
    this.turn = null;
    if (!turn || !turn.messages.size || !(turn.at >= this.since)) return;
    let read = 0, code = 0, cjk = 0;
    // People read commands and code too, so code-block words count as read words.
    for (const counts of turn.messages.values()) { read += counts.words + counts.code; code += counts.code; cjk += counts.cjk; }
    turn.result = { host: turn.host, session: turn.session, on: turn.on, model: turn.model ?? 'unknown', kind: turn.tools ? 'task' : 'question', tools: turn.tools,
      text: turn.text, sig: turn.sig, at: turn.at, read, code, cjk, ...(turn.estimated ? { estimated: true } : {}) };
    this.turns.push(turn.result);
  }
}

const walk = (folder, compressed = false) => {
  let entries;
  try { entries = readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap(entry => {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'subagents' ? [] : walk(file, compressed);
    return entry.name.endsWith('.jsonl') || (compressed && entry.name.endsWith('.jsonl.zst')) ? [file] : [];
  });
};
const isZst = file => file.endsWith('.zst');
// Read in 4 MB pieces with bounded memory. Each line is first judged from its first 4 KB (decide(head, false)):
// 'skip' or 'tool' is handed out at once and the rest of the line is passed over without being kept, so a huge
// tool output never sits in memory. 'need' keeps the line; a short line is judged whole (decide(bytes, true)).
// Most bytes in these logs are tool output, so only the few lines that can hold a prompt or reply are decoded.
const HEAD = 4096;
class LineReader {
  constructor(decide) { Object.assign(this, { decide, parts: [], length: 0, passing: false }); }
  // The lines judged in one piece. The caller may reuse the piece only when no parts are kept (parts.length === 0).
  *feed(chunk, size) {
    const { decide } = this;
    let start = 0;
    while (start < size) {
      let end = chunk.indexOf(10, start);
      if (end === -1 || end >= size) end = -1;
      const stop = end === -1 ? size : end;
      if (!this.passing) {
        this.parts.push(chunk.subarray(start, stop));
        this.length += stop - start;
        if (end === -1 && this.length >= HEAD) {
          const head = Buffer.concat(this.parts).subarray(0, HEAD);
          const kind = decide(head, false);
          if (kind !== 'need') { yield { kind, bytes: head }; this.parts = []; this.length = 0; this.passing = true; }
        } else if (end !== -1) {
          const bytes = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts);
          this.parts = []; this.length = 0;
          const kind = bytes.length > HEAD ? decide(bytes.subarray(0, HEAD), false) : decide(bytes, true);
          if (kind === 'need') yield { kind: decide(bytes, true), bytes };
          else if (kind) yield { kind, bytes: bytes.subarray(0, HEAD) };
        }
      }
      if (end === -1) break;
      this.passing = false;
      start = end + 1;
    }
  }
  *end() {
    if (this.parts.length && !this.passing) { const bytes = Buffer.concat(this.parts); const kind = this.decide(bytes, true); if (kind && kind !== 'need') yield { kind, bytes }; }
  }
}
function* lines(file, decide) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return; }
  try {
    const reader = new LineReader(decide);
    let chunk = Buffer.allocUnsafe(1 << 22);
    for (;;) {
      if (reader.parts.length) chunk = Buffer.allocUnsafe(1 << 22); // parts still point into the last one; otherwise reuse it
      const size = readSync(fd, chunk, 0, chunk.length, null);
      if (!size) break;
      yield* reader.feed(chunk, size);
    }
    yield* reader.end();
  } finally { closeSync(fd); }
}
// A compressed Codex chat, decompressed as a stream: the reader can stop at the first rows (a subagent, a script or
// a chat another agent started) without decompressing the rest. Memory stays bounded, as for plain files.
async function* zstLines(file, decide) {
  const source = createReadStream(file, { highWaterMark: 1 << 16 });
  const stream = zlib.createZstdDecompress();
  source.on('error', error => stream.destroy(error));
  source.pipe(stream);
  try {
    const reader = new LineReader(decide);
    for await (const chunk of stream) yield* reader.feed(chunk, chunk.length);
    yield* reader.end();
  } finally { source.destroy(); stream.destroy(); }
}
// The same, all at once, for the rare file needed only to look up a fork's base thread.
function* zstLinesSync(file, decide) {
  const data = zlib.zstdDecompressSync(readFileSync(file));
  const reader = new LineReader(decide);
  yield* reader.feed(data, data.length);
  yield* reader.end();
}

const parse = bytes => { try { return JSON.parse(bytes.toString('utf8')); } catch { return null; } }; // a live log can end in half a line
const has = (bytes, text) => bytes.indexOf(text) !== -1;
// Inside JSON strings quotes are escaped, so these exact pieces only match the log's own structure.
// Returns 'parse', 'tool' (a tool call: only that fact is needed), 'need' (judge the whole line) or nothing (skip).
// Claude Code writes one content block per row, and the block type sits near the start of the row.
function claudeKind(bytes, whole) {
  if (!whole) {
    if (has(bytes, '"type":"tool_result"')) return undefined;
    if (has(bytes, '"type":"text"')) return 'need';
    if (has(bytes, '"type":"tool_use"')) return 'tool';
    return 'need';
  }
  if (has(bytes, '"type":"user"')) return has(bytes, '"type":"tool_result"') ? undefined : 'parse';
  if (has(bytes, '"type":"assistant"')) return has(bytes, '"type":"text"') ? 'parse' : has(bytes, '"type":"tool_use"') ? 'tool' : undefined;
  if (has(bytes, '"type":"attachment"') && has(bytes, 'SessionStart')) return 'parse';
}
// The payload type of a Codex row, read from the bytes when it comes first, as Codex writes it.
function codexPayloadType(head) {
  const at = head.indexOf('"payload":{"type":"');
  if (at === -1) return null;
  const start = at + 19;
  const end = head.indexOf('"', start);
  return end > start && end - start < 64 ? head.toString('latin1', start, end) : null;
}
const fileTime = file => { try { const stat = statSync(file); return { mtime: stat.mtimeMs, size: stat.size }; } catch { return { mtime: -Infinity, size: 0 }; } };
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text ?? '').join('\n') : '';

// Prompts are kept only as far as the filters read them, plus a short fingerprint of the whole text to find copies.
const PROMPT_CHARS = 2000;
const wordsOf = text => text.trim() ? measure(text) : null;
const fingerprint = text => { let hash = 2166136261; for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619); return `${text.length}:${hash >>> 0}`; };
// A chat is automated when it ran from a script or SDK, or in a system temp folder (test runs).
const automatedEntry = entry => /^sdk/.test(entry ?? '');

// Reading a file and replaying it are split, so files can be read in parallel worker threads and then
// replayed in a fixed order. Extraction keeps only what the replay needs: prompts, reply text and a few flags.
// A tool call's own id, read from the bytes. It comes right after the block type, near the start of the row,
// so it is inside the first 4 KB even when the tool input is huge.
const TOOL_ID = '"type":"tool_use","id":"';
const toolId = bytes => {
  const at = bytes.indexOf(TOOL_ID);
  if (at === -1) return undefined;
  const start = at + TOOL_ID.length, end = bytes.indexOf('"', start);
  return end > start && end - start < 80 ? 'tool:' + bytes.toString('latin1', start, end) : undefined;
};
export function extractClaude(file, markers, roots) {
  const hasMark = text => markers.some(marker => text.includes(marker));
  const events = [];
  let cwd;
  for (const { kind, bytes } of lines(file, claudeKind)) {
    // A tool call: only the fact and its id, so a resumed file's copy counts once.
    if (kind === 'tool') { if (!has(bytes, '"isSidechain":true')) events.push({ k: 'tool', uuid: toolId(bytes) }); continue; }
    if (kind !== 'parse') continue;
    const row = parse(bytes);
    if (!row || row.isSidechain) continue;
    // The first row that names its entry point or folder decides for the whole chat, so automated chats stop early.
    if (automatedEntry(row.entrypoint) || (row.cwd && cwd === undefined && insideAny(row.cwd, roots))) return { automated: true };
    if (row.cwd && cwd === undefined) cwd = row.cwd;
    if (row.type === 'attachment') { if (row.attachment?.hookEvent === 'SessionStart' && hasMark(JSON.stringify(row.attachment))) events.push({ k: 'on' }); continue; }
    if (row.type !== 'user' && row.type !== 'assistant') continue; // progress rows and others hold copies of subagent messages
    const content = row.message?.content;
    if (row.type === 'user') {
      if (row.isMeta) { if (hasMark(textOf(content))) events.push({ k: 'meta' }); continue; } // the /simplysay skill text, right after the prompt that called it
      if (row.isCompactSummary || (Array.isArray(content) && content.some(part => part?.type === 'tool_result'))) continue;
      if (row.origin?.kind && row.origin.kind !== 'human') events.push({ k: 'host', uuid: row.uuid });
      else { const text = textOf(content); events.push({ k: 'prompt', uuid: row.uuid, text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: Date.parse(row.timestamp) }); }
    } else if (row.message?.model !== '<synthetic>' && Array.isArray(content)) {
      events.push({ k: 'reply', uuid: row.uuid, id: row.message.id ?? row.uuid, model: row.message.model, tools: content.filter(part => part?.type === 'tool_use').length,
        words: wordsOf(content.filter(part => part?.type === 'text').map(part => part.text).join('\n')) });
    }
  }
  return { cwd, events };
}

function replayClaude({ cwd, events }, since, turns, seen, openTurns, hiddenIn, session) {
  const chat = new Chat('Claude Code', turns, since, session);
  const first = turns.length;
  for (const event of events) {
    if (event.k === 'tool') { if (event.uuid) { if (seen.has(event.uuid)) continue; seen.add(event.uuid); } if (chat.turn) chat.turn.tools++; continue; }
    if (event.k === 'on') { chat.on = true; continue; }
    // Before the duplicate check: a resumed file copies this row, and the new turns still had SimplySay.
    if (event.k === 'meta') { chat.on = true; if (chat.turn) chat.turn.on = true; continue; }
    if (event.uuid && seen.has(event.uuid)) {
      // A copied prompt: later new replies in this file continue the turn it started.
      if (event.k === 'prompt') { const turn = openTurns.get(event.uuid); if (turn) chat.reopen(turn); else chat.close(); }
      continue;
    }
    if (event.uuid) seen.add(event.uuid);
    if (event.k === 'host') chat.close();
    else if (event.k === 'prompt') { const turn = chat.prompt(event.text, event.at, event.sig); if (turn && event.uuid) openTurns.set(event.uuid, turn); }
    else if (chat.turn) {
      if (event.model) chat.turn.model = event.model;
      chat.turn.tools += event.tools;
      chat.say(event.id, event.words);
    }
  }
  chat.close();
  // SimplySay in a CLAUDE.md leaves no trace in the log, so "without" is unknown for these turns.
  if (cwd && hiddenIn(cwd)) for (let i = first; i < turns.length; i++) if (!turns[i].on) turns[i].on = null;
}

const threadId = file => basename(file).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
// Instructions Codex sends as a user message: AGENTS.md, or <user_instructions> in older versions.
const agentsMessage = payload => payload?.type === 'message' && payload.role === 'user' && /^(# AGENTS\.md|<user_instructions>)/.test(textOf(payload.content));
// Rows of a Codex file that matter: session and turn settings, and messages. Tool calls only count as a fact.
// The row type and payload type come first in each row, so the first 4 KB decide.
function codexKind(bytes) {
  if (has(bytes, '"type":"response_item"')) {
    const type = codexPayloadType(bytes);
    if (type === 'message' || !type) return 'parse';
    return type.endsWith('_call') ? 'tool' : undefined;
  }
  if (has(bytes, '"type":"session_meta"') || has(bytes, '"type":"turn_context"')) return 'parse';
}
const codexDecide = bytes => codexKind(bytes) === 'parse' ? 'need' : codexKind(bytes);
const codexLine = (bytes, whole) => whole ? codexKind(bytes) : codexDecide(bytes);
const codexRow = ({ kind, bytes }) => kind === 'tool' ? { type: 'response_item', payload: { type: 'tool_call' } } : kind === 'parse' ? parse(bytes) : null;

// Reads Codex rows one by one. row() returns a result to stop early: a subagent, an automated chat, or a chat that
// another agent started (its first prompt is an agent's message, so the whole chat is left out at replay anyway).
// With head set, a chat without SimplySay stops at its first prompt as { deferred: true }: it is read in full only
// if its dates can matter (see collect).
function codexExtractor(markers, roots, head = false) {
  const hasMark = text => markers.some(marker => text.includes(marker));
  const events = [];
  let base = null;
  let marked = false; // the file's own AGENTS.md message holds SimplySay, for threads that continue it
  let first = true;
  return {
    row({ type, payload, timestamp }) {
      if (type === 'session_meta') {
        // Subagents are left out quietly. codex exec runs and temp folders are automated.
        if (payload?.source && typeof payload.source === 'object' && 'subagent' in payload.source) return { subagent: true };
        if (payload?.source === 'exec' || payload?.originator === 'codex_exec' || (payload?.cwd && insideAny(payload.cwd, roots))) return { automated: true };
        if (payload?.history_base) { base = payload.history_base.thread_id ?? null; events.push({ k: 'inherit' }); }
      }
      if (type === 'turn_context' && payload?.model) events.push({ k: 'model', model: payload.model });
      if (type !== 'response_item' || !payload) return;
      if (/_call$/.test(payload.type ?? '')) { events.push({ k: 'tool' }); return; }
      if (payload.type !== 'message') return;
      const text = textOf(payload.content);
      if (payload.role === 'user') {
        if (agentsMessage(payload)) { if (hasMark(text)) { marked = true; events.push({ k: 'on' }); } return; } // a later instructions message without the text must not undo it
        if (/^\s*<skill\b/.test(text)) { if (hasMark(text)) events.push({ k: 'skill' }); return; } // $simplysay
        const kinds = payload.internal_chat_message_metadata_passthrough?.content_item_kinds;
        if (kinds && !kinds.includes('user.text')) return;
        if (first) {
          const own = text.replace(leadingContext, '');
          if (own.trim() && !notPrompt.test(own)) {
            first = false;
            if (fromAgent.test(own)) return { base, marked, agentChat: true };
            if (head && !marked && base === null) return { deferred: true, base, marked };
          }
        }
        events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: Date.parse(timestamp) });
      } else if (payload.role === 'assistant') events.push({ k: 'reply', id: payload.id ?? timestamp, words: wordsOf(text) });
    },
    result: () => ({ base, marked, events }),
  };
}
export function extractCodex(file, markers, roots) {
  const reader = codexExtractor(markers, roots);
  for (const line of isZst(file) ? zstLinesSync(file, codexLine) : lines(file, codexLine)) {
    const row = codexRow(line);
    const stop = row && reader.row(row);
    if (stop) return stop;
  }
  return reader.result();
}
// The start of a compressed chat: zstd can decompress the first bytes of a file on their own, so this reads a
// growing start (16 KB, then 4 times more) until the first prompt decides, without a stream or the thread pool.
export function extractCodexZstHead(file, markers, roots) {
  const fd = openSync(file, 'r');
  try {
    const size = statSync(file).size;
    for (let take = 1 << 14; ; take *= 4) {
      const length = Math.min(take, size);
      const bytes = Buffer.allocUnsafe(length);
      readSync(fd, bytes, 0, length, 0);
      const data = zlib.zstdDecompressSync(bytes, { finishFlush: zlib.constants.ZSTD_e_flush });
      const reader = codexExtractor(markers, roots, true);
      const split = new LineReader(codexLine);
      const whole = length === size;
      for (const line of whole ? [...split.feed(data, data.length), ...split.end()] : split.feed(data, data.length)) {
        const row = codexRow(line);
        const stop = row && reader.row(row);
        if (stop) return stop;
      }
      if (whole) return reader.result();
    }
  } finally { closeSync(fd); }
}
// A whole compressed chat. Up to 32 MB it is decompressed at once; a larger one goes through a stream, so memory
// stays bounded.
const ZST_AT_ONCE = 32 << 20;
export async function extractCodexZst(file, markers, roots) {
  if (statSync(file).size <= ZST_AT_ONCE) return extractCodex(file, markers, roots);
  const reader = codexExtractor(markers, roots);
  for await (const line of zstLines(file, codexLine)) {
    const row = codexRow(line);
    const stop = row && reader.row(row);
    if (stop) return stop;
  }
  return reader.result();
}

function replayCodex({ events }, since, turns, inheritedOn, session) {
  const chat = new Chat('Codex', turns, since, session);
  for (const event of events) {
    if (event.k === 'inherit') chat.on = inheritedOn();
    else if (event.k === 'on') chat.on = true;
    // The next turn's context can arrive before its prompt, so never relabel a turn that already has replies.
    else if (event.k === 'model') { chat.model = event.model; if (chat.turn && !chat.turn.messages.size) chat.turn.model = event.model; }
    else if (event.k === 'tool') { if (chat.turn) chat.turn.tools++; }
    else if (event.k === 'skill') { chat.on = true; if (chat.turn) chat.turn.on = true; }
    else if (event.k === 'prompt') chat.prompt(event.text, event.at, event.sig);
    else if (event.k === 'reply') chat.say(event.id, event.words);
  }
  chat.close();
}

// Extract files, in parallel worker threads when there are many. Results come back in the given order.
// A file that cannot be read gives { failed: true } in both ways. If a worker fails, the rest is read here.
// The pool is kept for the whole run, because collect reads in up to three passes.
const WORKER_FLAG = 'simplysay-stats-worker';
const extractOneSync = (host, file, markers, roots) => { try { return (host === 'claude' ? extractClaude : extractCodex)(file, markers, roots); } catch { return { failed: true }; } };
const extractOne = async ({ host, file, head }, markers, roots) => {
  if (host !== 'codex' || !isZst(file)) return extractOneSync(host, file, markers, roots);
  try { return head ? extractCodexZstHead(file, markers, roots) : await extractCodexZst(file, markers, roots); } catch { return { failed: true }; }
};
export const lastRun = { workers: 0 };
function workerPool(markers, roots) {
  let workers = null;
  let broken = false;
  const close = () => { for (const worker of workers ?? []) worker.terminate(); workers = null; };
  const run = async jobs => {
    const results = new Array(jobs.length);
    if (!workers && !broken) {
      let cores = 1;
      try { cores = typeof availableParallelism === 'function' ? availableParallelism() : cpus().length; } catch { /* one */ }
      const count = Math.min(cores - 1, 8, Math.floor(jobs.length / 8));
      if (count >= 2) workers = Array.from({ length: count }, () => new Worker(new URL(import.meta.url), { workerData: { flag: WORKER_FLAG, markers, roots } }));
    }
    if (workers && jobs.length) {
      // Largest files first, so no worker is left with a big file at the end.
      const order = jobs.map((job, index) => index).sort((a, b) => (jobs[b].size ?? 0) - (jobs[a].size ?? 0));
      let next = 0;
      try {
        await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
          const done = () => { worker.off('message', onMessage); worker.off('error', onError); worker.off('exit', onExit); };
          const send = () => {
            if (next >= order.length) { done(); resolve(); return; }
            const index = order[next++];
            worker.postMessage({ index, job: { host: jobs[index].host, file: jobs[index].file, head: jobs[index].head } });
          };
          const onMessage = ({ index, result }) => { results[index] = result; send(); };
          const onError = error => { done(); reject(error); };
          const onExit = code => { done(); reject(new Error(`worker stopped with code ${code}`)); };
          worker.on('message', onMessage);
          worker.on('error', onError);
          worker.on('exit', onExit);
          send();
        })));
        lastRun.workers = workers.length;
      } catch { broken = true; close(); /* read what is missing below */ }
    }
    for (let i = 0; i < jobs.length; i++) if (!results[i]) results[i] = await extractOne(jobs[i], markers, roots);
    return results;
  };
  return { run, close };
}
if (!isMainThread && workerData?.flag === WORKER_FLAG) {
  parentPort.on('message', async ({ index, job }) => parentPort.postMessage({ index, result: await extractOne(job, workerData.markers, workerData.roots) }));
}

// The standard system temp folders on Windows, macOS and Linux, compared without case and with / as the separator.
// They come from the home folder and fixed paths only, never from TMP, TEMP, TMPDIR or os.tmpdir(): those belong to
// the process that runs this command, and the same logs must give the same result in a terminal, in Claude Code or
// in any other host.
export function tempRoots({ home = homedir() } = {}) {
  return [join(home, 'AppData', 'Local', 'Temp'), 'C:\\Windows\\Temp',
    '/tmp', '/var/tmp', '/private/tmp', '/private/var/folders', '/var/folders', '/dev/shm']
    .filter(Boolean).map(folder => folder.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase());
}
export const insideAny = (path, roots) => {
  const target = String(path).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return roots.some(root => target === root || target.startsWith(root + '/'));
};

// Other agents. Each reader turns one agent's stored chats into the same events as above, and decides per chat
// whether SimplySay was on, in this order:
//  a. The agent recorded the instruction text the chat used: the marker means on, recorded text without it means off.
//  b. Otherwise the setup receipt's install and removal times for that agent: a chat that started between an install
//     and its removal was on, any other chat off. These turns are "estimated".
//  c. Otherwise unknown (null): the chat is left out of both sides, and the agent is named as "Not split".
// A chat whose status is unknown is not read at all, which keeps the run fast.
export function decideOn({ recorded, windows, at, recordedMayMiss = false }) {
  if (recorded === true) return { on: true };
  if (recorded === false && !recordedMayMiss) return { on: false };
  const periods = windows?.periods ?? [];
  if (!periods.length || !Number.isFinite(at)) return { on: null };
  if (periods.some(w => at >= w.from && (w.to == null || at < w.to))) return { on: true, estimated: true };
  // Before the first recorded install, SimplySay may have been on from an older setup that kept no times, or from a
  // copy the person made. Only a first period that setup marked "fresh" (no SimplySay for that agent before it) says off.
  if (at < periods[0].from && !windows.fresh) return { on: null };
  return { on: false, estimated: true };
}
// Install and removal times per agent, from the setup receipt (installs: { host: [{ enabled, removed }] }, local ISO
// times with the zone). An agent whose last period is still open counts only while a file setup wrote for it still
// holds SimplySay: a person may have taken SimplySay out by hand, and the receipt would not know.
export function installWindows({ file, hasMark }) {
  const out = new Map();
  let receipt;
  try { receipt = JSON.parse(readFileSync(file, 'utf8')); } catch { return out; }
  if (!receipt || typeof receipt.installs !== 'object' || Array.isArray(receipt.installs)) return out;
  const holds = path => { try { const text = readFileSync(path, 'utf8'); return text.includes('simplysay:begin') || hasMark(text) || /simplysay/i.test(basename(path)); } catch { return false; } };
  for (const [host, list] of Object.entries(receipt.installs)) {
    if (!Array.isArray(list) || !list.length) continue;
    const periods = list.map(period => ({ from: Date.parse(period?.enabled), to: period?.removed == null ? null : Date.parse(period.removed) }));
    if (periods.some(period => !Number.isFinite(period.from) || (period.to !== null && !(period.to >= period.from)))) continue;
    periods.sort((a, b) => a.from - b.from);
    if (periods.at(-1).to === null) {
      const files = (Array.isArray(receipt.files) ? receipt.files : []).filter(item => Array.isArray(item?.hosts) && item.hosts.includes(host)).map(item => item.path);
      if (!files.some(holds)) continue;
    }
    out.set(host, { periods, fresh: list[0]?.fresh === true });
  }
  return out;
}
export function replayEvents(host, events, since, turns, session, decision) {
  const chat = new Chat(host, turns, since, session);
  chat.on = decision.on;
  chat.estimated = !!decision.estimated;
  for (const event of events) {
    if (event.k === 'model') { chat.model = event.model; if (chat.turn && !chat.turn.messages.size) chat.turn.model = event.model; }
    else if (event.k === 'tool') { if (chat.turn) chat.turn.tools += event.count ?? 1; }
    else if (event.k === 'prompt') chat.prompt(event.text, event.at, event.sig);
    else if (event.k === 'reply') chat.say(event.id, event.words);
    else if (event.k === 'end') chat.close(); // host text in the person's place: the open turn ends
  }
  chat.close();
}
// node:sqlite, for agents that keep chats in SQLite. Node 22.13 and later load it without a flag. Its "experimental"
// warning is not shown, because the person cannot act on it.
let sqliteModule;
export async function loadSqlite() {
  if (sqliteModule !== undefined) return sqliteModule;
  const emit = process.emitWarning;
  process.emitWarning = (warning, ...rest) => { if (!/SQLite/i.test(String(warning?.message ?? warning))) emit.call(process, warning, ...rest); };
  try { sqliteModule = (await import('node:sqlite')).DatabaseSync ?? null; } catch { sqliteModule = null; } finally { process.emitWarning = emit; }
  return sqliteModule;
}
const openSqlite = (Database, file) => { try { return new Database(file, { readOnly: true }); } catch { return null; } };
const tableColumns = (db, table) => { try { return new Set(db.prepare(`select name from pragma_table_info('${table}')`).all().map(row => row.name)); } catch { return new Set(); } };

// OpenCode keeps chats in SQLite. Newer versions (session_v2, session_message) record the instruction texts each chat
// loaded (instruction_state maps sources such as core/instructions to texts in instruction_blob). A plugin's system
// text is not recorded, so while a SimplySay plugin may have been installed, recorded texts without the marker do not
// prove "off". Child sessions (subagents) are left out; a fork is the same chat as its source.
// Since version 2.4, an assistant step's content parts can live in session_part (one row per part, by ordinal) and the
// step's own data then has none; both places are read. Chats that exist only in the older tables (session, message,
// part) record no instructions, so they count only by install times; synthetic and ignored text parts are not read.
export function readOpenCode({ file, Database, since, list, roots, windows, pluginFile }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  if (!Database || !existsSync(file)) return out;
  const db = openSqlite(Database, file);
  if (!db) { out.failed = true; return out; }
  try {
    const sessionCols = tableColumns(db, 'session_v2'), messageCols = tableColumns(db, 'session_message');
    const stateCols = tableColumns(db, 'instruction_state'), blobCols = tableColumns(db, 'instruction_blob');
    const v2 = ['id', 'parent_id', 'directory', 'time_created', 'time_updated'].every(col => sessionCols.has(col)) && ['session_id', 'type', 'seq', 'time_created', 'data'].every(col => messageCols.has(col));
    const oldCols = [tableColumns(db, 'session'), tableColumns(db, 'message'), tableColumns(db, 'part')];
    const v1 = ['id', 'parent_id', 'directory', 'time_created', 'time_updated'].every(col => oldCols[0].has(col)) &&
      ['id', 'session_id', 'time_created', 'data'].every(col => oldCols[1].has(col)) && ['message_id', 'data'].every(col => oldCols[2].has(col));
    if (!v2 && !v1) return out;
    out.found = true;
    const seen = new Set();
    if (v2) {
    const recordable = ['session_id', 'initial_values', 'current_values'].every(col => stateCols.has(col)) && ['hash', 'value'].every(col => blobCols.has(col));
    const marked = new Set();
    if (recordable) for (const marker of list) for (const row of db.prepare('select hash from instruction_blob where instr(value, ?) > 0').all(marker)) marked.add(row.hash);
    // core/instructions is a JSON array of { path, content }. Setup 0.2.12 and later adds SimplySay as
    // <OpenCode config folder>/simplysay.md, so that path also shows it, even for a text newer than this script.
    if (recordable) for (const row of db.prepare(`select hash from instruction_blob where lower(value) like '%opencode/simplysay.md"%' or lower(value) like '%opencode\\\\simplysay.md"%'`).all()) marked.add(row.hash);
    const states = new Map();
    if (recordable) for (const row of db.prepare('select session_id, initial_values, current_values from instruction_state').iterate()) {
      let hashes = [];
      try { hashes = [...Object.values(JSON.parse(row.initial_values) ?? {}), ...Object.values(JSON.parse(row.current_values) ?? {})]; } catch {}
      states.set(row.session_id, hashes.some(hash => marked.has(hash)));
    }
    // Setup now adds SimplySay through opencode.json "instructions", which is recorded. A chat may still come from the
    // plugin: while the plugin file exists, or before the first install the receipt recorded (older setup used the plugin).
    const plugin = existsSync(pluginFile);
    const firstInstall = windows?.periods?.length && !windows.fresh ? windows.periods[0].from : -Infinity;
    const forkOf = sessionCols.has('fork_session_id');
    const sessions = db.prepare(`select id, parent_id, directory, time_created, time_updated${forkOf ? ', fork_session_id' : ''} from session_v2`).all();
    const rootOf = new Map(sessions.map(row => [row.id, row.fork_session_id ?? null]));
    const root = id => { const seen = new Set(); while (rootOf.get(id) && !seen.has(id)) { seen.add(id); id = rootOf.get(id); } return id; };
    const parts = ['message_id', 'ordinal', 'type', 'data'].every(col => tableColumns(db, 'session_part').has(col));
    const inline = kind => kind === 'text'
      ? `(select group_concat(json_extract(c.value, '$.text'), char(10)) from json_each(m.data, '$.content') c where json_extract(c.value, '$.type') = 'text')`
      : `(select count(*) from json_each(m.data, '$.content') c where json_extract(c.value, '$.type') = 'tool')`;
    const stored = kind => kind === 'text'
      ? `(select group_concat(t, char(10)) from (select json_extract(p.data, '$.text') t from session_part p where p.message_id = m.id and p.type = 'text' order by p.ordinal))`
      : `(select count(*) from session_part p where p.message_id = m.id and p.type = 'tool')`;
    const either = kind => parts ? `case when exists (select 1 from session_part p where p.message_id = m.id) then ${stored(kind)} else ${inline(kind)} end` : inline(kind);
    const rows = db.prepare(`select m.type, m.seq, m.time_created at, case when m.type = 'user' then json_extract(m.data, '$.text') else ${either('text')} end txt,
      case when m.type = 'assistant' then ${either('tool')} end tools,
      json_extract(m.data, '$.model.id') model from session_message m where m.session_id = ? and m.type in ('user', 'assistant') order by m.seq`);
    for (const session of sessions) {
      seen.add(session.id);
      if (session.parent_id || !(session.time_updated >= since)) continue;
      if (session.directory && insideAny(session.directory, roots)) { out.chats.push({ automated: true }); continue; }
      const recorded = states.has(session.id) ? states.get(session.id) : undefined;
      const decision = decideOn({ recorded, windows, at: session.time_created, recordedMayMiss: plugin || session.time_created < firstInstall });
      if (decision.on === null) { out.notSplit = true; continue; }
      const events = [];
      for (const row of rows.iterate(session.id)) {
        if (row.type === 'user') { const text = String(row.txt ?? ''); events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: row.at }); }
        else {
          if (row.model) events.push({ k: 'model', model: row.model });
          if (row.tools) events.push({ k: 'tool', count: row.tools });
          events.push({ k: 'reply', id: `${session.id}:${row.seq}`, words: row.txt ? wordsOf(row.txt) : null });
        }
      }
      out.chats.push({ session: `opencode:${root(session.id)}`, events, decision });
    }
    }
    if (v1) {
      const rows = db.prepare(`select m.id, m.time_created at, json_extract(m.data, '$.role') role,
        coalesce(json_extract(m.data, '$.modelID'), json_extract(m.data, '$.model.modelID')) model,
        (select group_concat(json_extract(p.data, '$.text'), char(10)) from part p where p.message_id = m.id and json_extract(p.data, '$.type') = 'text'
          and not coalesce(json_extract(p.data, '$.synthetic'), 0) and not coalesce(json_extract(p.data, '$.ignored'), 0)) txt,
        (select count(*) from part p where p.message_id = m.id and json_extract(p.data, '$.type') = 'tool') tools
        from message m where m.session_id = ? order by m.time_created, m.id`);
      for (const session of db.prepare('select id, parent_id, directory, time_created, time_updated from session').all()) {
        if (seen.has(session.id) || session.parent_id || !(session.time_updated >= since)) continue;
        if (session.directory && insideAny(session.directory, roots)) { out.chats.push({ automated: true }); continue; }
        const decision = decideOn({ recorded: undefined, windows, at: session.time_created });
        if (decision.on === null) { out.notSplit = true; continue; }
        const events = [];
        for (const row of rows.iterate(session.id)) {
          if (row.role === 'user') { const text = String(row.txt ?? ''); events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: row.at }); }
          else if (row.role === 'assistant') {
            if (row.model) events.push({ k: 'model', model: row.model });
            if (row.tools) events.push({ k: 'tool', count: row.tools });
            events.push({ k: 'reply', id: row.id, words: row.txt ? wordsOf(row.txt) : null });
          }
        }
        out.chats.push({ session: `opencode:${session.id}`, events, decision });
      }
    }
  } catch { out.failed = true; } finally { db.close(); }
  return out;
}

// Gemini CLI keeps one file per chat in <GEMINI_CLI_HOME or home>/.gemini/tmp/<project>/chats (.cache/.gemini under the
// macOS sandbox): session-*.json (before version 0.39) or session-*.jsonl. A .jsonl file has a metadata line, message
// lines (a message written again with the same id replaces it in place), "$set" updates (an old "$set.messages" holds
// the whole chat), "$rewindTo" cuts (that message and all after it go), and "$patch" edits (since 0.64). This follows
// Gemini CLI's own loader. A subagent's chat sits in a folder named after its parent and has kind "subagent".
// The global GEMINI.md, where setup adds SimplySay, goes into the system prompt, which is not recorded. A recorded
// <session_context> with the marker shows "on", but recorded text without it never shows "off".
function parseGemini(file) {
  try {
    const text = readFileSync(file, 'utf8');
    if (file.endsWith('.json')) { const chat = JSON.parse(text); return typeof chat?.sessionId === 'string' && Array.isArray(chat.messages) ? chat : null; }
    const chat = {};
    let messages = new Map();
    const patch = change => { const message = messages.get(change?.id); if (message && change.content !== undefined) message.content = change.content; };
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let record;
      try { record = JSON.parse(line); } catch { continue; }
      if (!record || typeof record !== 'object') continue;
      if (typeof record.$rewindTo === 'string') {
        if (!messages.has(record.$rewindTo)) messages.clear();
        else { let found = false; for (const id of [...messages.keys()]) { if (id === record.$rewindTo) found = true; if (found) messages.delete(id); } }
      } else if (record.$patch && typeof record.$patch === 'object') {
        const change = record.$patch;
        if (typeof change.id === 'string') patch(change);
        if (Array.isArray(change.updates)) change.updates.forEach(patch);
        if (Array.isArray(change.removeIds)) change.removeIds.forEach(id => messages.delete(id));
        if (Array.isArray(change.orderIds)) {
          const ordered = change.orderIds.filter(id => messages.has(id));
          const set = new Set(ordered);
          messages = new Map([...[...messages].filter(([id]) => !set.has(id)), ...ordered.map(id => [id, messages.get(id)])]);
        }
      } else if (typeof record.id === 'string') messages.set(record.id, { ...record });
      else if (record.$set && typeof record.$set === 'object') {
        const { messages: list, ...rest } = record.$set;
        Object.assign(chat, rest);
        if (Array.isArray(list)) messages = new Map(list.filter(message => typeof message?.id === 'string').map(message => [message.id, { ...message }]));
      } else if (typeof record.sessionId === 'string') { const { messages: list, ...rest } = record; Object.assign(chat, rest); }
    }
    chat.messages = [...messages.values()];
    return typeof chat.sessionId === 'string' ? chat : null;
  } catch { return null; }
}
const partsText = parts => typeof parts === 'string' ? parts : Array.isArray(parts) ? parts.map(part => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '').join('') : '';
export function readGemini({ home, since, list, roots, windows }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const chats = new Map(); // one copy per chat id: the copy with the most messages
  for (const base of [join(home, '.gemini'), join(home, '.cache', '.gemini')]) {
  let projects;
  try { projects = readdirSync(join(base, 'tmp'), { withFileTypes: true }).filter(entry => entry.isDirectory()); } catch { continue; }
  // projects.json maps each project folder to its short name in tmp.
  let named = {};
  try { named = JSON.parse(readFileSync(join(base, 'projects.json'), 'utf8'))?.projects ?? {}; } catch {}
  const folderOf = new Map(Object.entries(named).map(([folder, short]) => [short, folder]));
  for (const project of projects) {
    const folder = join(base, 'tmp', project.name, 'chats');
    let files;
    try { files = readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile() && /^session-.*\.jsonl?$/.test(entry.name)).map(entry => join(folder, entry.name)); } catch { continue; }
    if (files.length) out.found = true;
    for (const file of files) {
      if (!(fileTime(file).mtime >= since)) continue;
      const chat = parseGemini(file);
      if (!chat) { out.failed = true; continue; }
      if (chat.kind === 'subagent') continue;
      const where = [folderOf.get(project.name), ...(Array.isArray(chat.directories) ? chat.directories : [])].filter(Boolean);
      const known = chats.get(chat.sessionId);
      if (!known || chat.messages.length > known.chat.messages.length) chats.set(chat.sessionId, { chat, automated: where.some(path => insideAny(path, roots)) });
    }
  }
  }
  for (const [id, { chat, automated }] of chats) {
    if (automated) { out.chats.push({ automated: true }); continue; }
    let recorded;
    for (const message of chat.messages) {
      if (message?.type !== 'user') continue;
      const text = partsText(message.content);
      if (/^\s*<(session_context|loaded_context)>/.test(text) && list.some(marker => text.includes(marker))) recorded = true;
    }
    const start = Date.parse(chat.startTime ?? chat.messages[0]?.timestamp);
    const decision = decideOn({ recorded, windows, at: start, recordedMayMiss: true });
    if (decision.on === null) { out.notSplit = true; continue; }
    const events = [];
    for (const message of chat.messages) {
      const at = Date.parse(message?.timestamp);
      if (message?.type === 'user') {
        // Tool results come back as user messages with a functionResponse part.
        if (Array.isArray(message.content) && message.content.some(part => part?.functionResponse)) continue;
        const text = partsText(message.displayContent ?? message.content);
        // Gemini CLI itself leaves out commands (/ and ?) when it rebuilds a chat.
        if (/^\s*[/?]/.test(text)) continue;
        events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at });
      } else if (message?.type === 'gemini') {
        if (typeof message.model === 'string') events.push({ k: 'model', model: message.model });
        if (Array.isArray(message.toolCalls) && message.toolCalls.length) events.push({ k: 'tool', count: message.toolCalls.length });
        events.push({ k: 'reply', id: message.id, words: typeof message.content === 'string' ? wordsOf(message.content) : wordsOf(partsText(message.content)) });
      }
    }
    out.chats.push({ session: `gemini:${id}`, events, decision });
  }
  return out;
}

// Copilot CLI keeps each chat in <COPILOT_HOME or ~/.copilot>/session-state/<id>/events.jsonl: one event a line,
// { type, data, id, timestamp }. session.start has the start time, the model ("auto" until
// session.auto_mode_resolved names it) and the folder. system.message holds the full system prompt, with the
// personal and repository instructions inlined in <custom_instruction> blocks, so a recorded prompt without the
// marker means off. user.message data.content is the typed prompt (transformedContent adds hook text);
// assistant.message has content, toolRequests and model. Messages with parentToolCallId belong to a subagent.
export function readCopilot({ home, since, list, roots, windows }) {
  const out = { chats: [], notSplit: false, failed: false, found: false, ids: new Set() };
  const state = join(home, 'session-state');
  let folders;
  try { folders = readdirSync(state, { withFileTypes: true }).filter(entry => entry.isDirectory()); } catch { return out; }
  for (const folder of folders) {
    const file = join(state, folder.name, 'events.jsonl');
    if (!existsSync(file)) continue;
    out.found = true;
    if (!(fileTime(file).mtime >= since)) continue;
    let text;
    try { text = readFileSync(file, 'utf8'); } catch { out.failed = true; continue; }
    let start, cwd, recorded, sessionId = folder.name, known = false;
    const events = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      const data = event?.data ?? {};
      const at = Date.parse(event?.timestamp);
      if (event?.type === 'session.start') {
        known = true;
        start = Date.parse(data.startTime ?? event.timestamp);
        cwd = data.context?.cwd;
        if (typeof data.sessionId === 'string') sessionId = data.sessionId;
        if (typeof data.selectedModel === 'string' && data.selectedModel !== 'auto') events.push({ k: 'model', model: data.selectedModel });
      } else if (event?.type === 'session.auto_mode_resolved' && typeof data.chosenModel === 'string') events.push({ k: 'model', model: data.chosenModel });
      else if (event?.type === 'system.message' && typeof data.content === 'string') recorded = recorded === true || list.some(marker => data.content.includes(marker));
      else if (event?.type === 'user.message' && typeof data.content === 'string' && !data.parentToolCallId) {
        events.push({ k: 'prompt', text: data.content.slice(0, PROMPT_CHARS), sig: fingerprint(data.content), at });
      } else if (event?.type === 'assistant.message' && !data.parentToolCallId) {
        if (typeof data.model === 'string') events.push({ k: 'model', model: data.model });
        if (Array.isArray(data.toolRequests) && data.toolRequests.length) events.push({ k: 'tool', count: data.toolRequests.length });
        events.push({ k: 'reply', id: data.messageId ?? event.id, words: typeof data.content === 'string' ? wordsOf(data.content) : null });
      }
    }
    if (!known) { out.failed = true; continue; }
    out.ids.add(sessionId);
    if (cwd && insideAny(cwd, roots)) { out.chats.push({ automated: true }); continue; }
    const decision = decideOn({ recorded, windows, at: start });
    if (decision.on === null) { out.notSplit = true; continue; }
    out.chats.push({ session: `copilot:${sessionId}`, events, decision });
  }
  return out;
}

// The Cursor CLI (cursor-agent) keeps each chat in ~/.cursor/chats/<folder hash>/<chat id>/store.db (ACP chats in
// ~/.cursor/acp-sessions/<id>/store.db), with meta.json beside it (createdAtMs, updatedAtMs, cwd). Undocumented; this
// follows the files as found. store.db has meta (key "0": hex of JSON with latestRootBlobId, createdAt and, for a
// subagent, subagentInfo) and blobs (id, data). The root blob is protobuf: its repeated field 1 lists the ids of the
// chat's message blobs in order. A message blob is JSON { role, content }: system, user, assistant (text, reasoning
// and tool-call parts) or tool. The first user message holds the rules (<rules>, <user_rules>,
// <always_applied_workspace_rules>); a prompt is the text inside <user_query>. Messages carry no times or model, so
// every turn takes the chat's start time and the model is unknown. Rules come from Cursor's settings and rule files;
// whether rules from a Cursor plugin, which setup installs, are inlined there is not known, so while that plugin
// exists, or the receipt lists Cursor, recorded rules without the marker do not prove "off".
function protobufIds(bytes) {
  const ids = [];
  let i = 0;
  const varint = () => { let value = 0, shift = 0, byte; do { if (i >= bytes.length) throw new Error('end'); byte = bytes[i++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128); return value; };
  try {
    while (i < bytes.length) {
      const key = varint(), field = Math.floor(key / 8), wire = key % 8;
      if (wire === 0) varint();
      else if (wire === 1) i += 8;
      else if (wire === 5) i += 4;
      else if (wire === 2) { const length = varint(); if (field === 1 && length === 32) ids.push(Buffer.from(bytes.subarray(i, i + 32)).toString('hex')); i += length; }
      else return null;
    }
  } catch { return null; }
  return i === bytes.length ? ids : null;
}
const cursorText = content => typeof content === 'string' ? content : Array.isArray(content) ? content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n') : '';
export function readCursorCli({ home, Database, since, list, roots, windows, pluginDir }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const stores = [];
  for (const [base, depth] of [[join(home, '.cursor', 'chats'), 2], [join(home, '.cursor', 'acp-sessions'), 1]]) {
    let level = [base];
    for (let d = 0; d < depth; d++) level = level.flatMap(folder => { try { return readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => join(folder, entry.name)); } catch { return []; } });
    for (const folder of level) if (existsSync(join(folder, 'store.db'))) stores.push(folder);
  }
  if (!stores.length) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  out.found = true;
  const pluginMayHide = !!windows?.periods?.length || existsSync(pluginDir);
  for (const folder of stores) {
    let info = {};
    try { info = JSON.parse(readFileSync(join(folder, 'meta.json'), 'utf8')) ?? {}; } catch {}
    const updated = Number.isFinite(info.updatedAtMs) ? info.updatedAtMs : fileTime(join(folder, 'store.db')).mtime;
    if (!(updated >= since)) continue;
    const db = openSqlite(Database, join(folder, 'store.db'));
    if (!db) { out.failed = true; continue; }
    try {
      const metaRow = db.prepare("select value from meta where key = '0'").get();
      const meta = JSON.parse(Buffer.from(String(metaRow?.value ?? ''), 'hex').toString('utf8'));
      if (meta?.subagentInfo) continue;
      const blob = db.prepare('select data from blobs where id = ?');
      const rootBlob = blob.get(String(meta?.latestRootBlobId ?? ''))?.data;
      const ids = rootBlob ? protobufIds(new Uint8Array(rootBlob)) : null;
      if (!ids) { out.failed = true; continue; }
      if (info.cwd && insideAny(info.cwd, roots)) { out.chats.push({ automated: true }); continue; }
      const start = Number.isFinite(info.createdAtMs) ? info.createdAtMs : Number(meta.createdAt);
      const messages = ids.map(id => { try { return { id, ...JSON.parse(Buffer.from(blob.get(id)?.data ?? []).toString('utf8')) }; } catch { return null; } }).filter(Boolean);
      let recorded;
      for (const message of messages) {
        if (message.role !== 'user') continue;
        const text = cursorText(message.content);
        if (/<(rules|user_rules|always_applied_workspace_rules)>/.test(text)) recorded = recorded === true || list.some(marker => text.includes(marker));
      }
      const decision = decideOn({ recorded, windows, at: start, recordedMayMiss: pluginMayHide });
      if (decision.on === null) { out.notSplit = true; continue; }
      const events = [];
      let n = 0;
      for (const message of messages) {
        if (message.role === 'user') {
          const text = cursorText(message.content);
          const query = text.match(/<user_query>([\s\S]*?)<\/user_query>/);
          if (!query && /^\s*</.test(text)) continue; // context only: rules, user info, skills
          const prompt = (query ? query[1] : text).trim();
          events.push({ k: 'prompt', text: prompt.slice(0, PROMPT_CHARS), sig: fingerprint(prompt), at: start + n++ });
        } else if (message.role === 'assistant') {
          const tools = Array.isArray(message.content) ? message.content.filter(part => part?.type === 'tool-call').length : 0;
          if (tools) events.push({ k: 'tool', count: tools });
          events.push({ k: 'reply', id: message.id, words: wordsOf(cursorText(message.content)) });
        }
      }
      out.chats.push({ session: `cursor:${meta.agentId ?? folder}`, events, decision });
    } catch { out.failed = true; } finally { db.close(); }
  }
  return out;
}

// The Cursor IDE keeps chats in <Cursor user folder>/globalStorage/state.vscdb, table cursorDiskKV. Undocumented; this
// follows the store as found. composerData:<id> is one chat: createdAt (ms), fullConversationHeadersOnly (its
// bubbles in order), subagentComposerIds and subComposerIds (child chats, left out), and conversationState: "~" and
// base64 of protobuf whose repeated field 1 lists blobs (agentKv:blob:<id>) in the same JSON form as the Cursor CLI,
// so the first user message's <rules> are recorded evidence. bubbleId:<chat>:<bubble> holds the visible turns:
// type 1 is the person (text, modelInfo.modelName), type 2 the agent (text; toolFormerData marks a tool call),
// createdAt an ISO time. Only key ranges are read: a full scan of a large store takes seconds.
// A file URI as a path: file:///c%3A/work gives c:/work, file:///tmp/job gives /tmp/job, on any system.
const fileFolder = uri => { try { return typeof uri === 'string' && uri.startsWith('file:') ? decodeURIComponent(new URL(uri).pathname).replace(/^\/([a-z]:)/i, '$1') : null; } catch { return null; } };
export function readCursorIde({ file, Database, since, list, roots, windows, pluginDir }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  if (!existsSync(file)) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  const db = openSqlite(Database, file);
  if (!db) { out.failed = true; return out; }
  try {
    const cols = tableColumns(db, 'cursorDiskKV');
    if (!cols.has('key') || !cols.has('value')) return out;
    const text = value => value == null ? '' : typeof value === 'string' ? value : Buffer.from(value).toString('utf8');
    const parse = value => { try { return JSON.parse(text(value)); } catch { return null; } };
    const composers = db.prepare("select value from cursorDiskKV where key >= 'composerData:' and key < 'composerData;'").all().map(row => parse(row.value)).filter(chat => chat?.composerId);
    if (!composers.length) return out;
    out.found = true;
    const children = new Set(composers.flatMap(chat => [...(chat.subagentComposerIds ?? []), ...(chat.subComposerIds ?? [])]));
    const blob = db.prepare('select value from cursorDiskKV where key = ?');
    const bubbles = db.prepare('select key, value from cursorDiskKV where key >= ? and key < ?');
    const pluginMayHide = !!windows?.periods?.length || existsSync(pluginDir);
    for (const chat of composers) {
      if (children.has(chat.composerId) || chat.isBestOfNSubcomposer) continue;
      const headers = Array.isArray(chat.fullConversationHeadersOnly) ? chat.fullConversationHeadersOnly : [];
      const updated = Number(chat.lastUpdatedAt ?? chat.createdAt);
      if (!headers.length || !(updated >= since)) continue;
      if (chat.createdFromBackgroundAgent) { out.chats.push({ automated: true }); continue; }
      let recorded;
      const state = typeof chat.conversationState === 'string' ? protobufIds(new Uint8Array(Buffer.from(chat.conversationState.replace(/^~/, ''), 'base64'))) : null;
      for (const id of state ?? []) {
        const message = parse(blob.get(`agentKv:blob:${id}`)?.value);
        if (message?.role !== 'user') continue;
        const body = cursorText(message.content);
        if (/<(rules|user_rules|always_applied_workspace_rules)>/.test(body)) recorded = recorded === true || list.some(marker => body.includes(marker));
      }
      const decision = decideOn({ recorded, windows, at: Number(chat.createdAt), recordedMayMiss: pluginMayHide });
      if (decision.on === null) { out.notSplit = true; continue; }
      const prefix = `bubbleId:${chat.composerId}:`;
      const byId = new Map(bubbles.all(prefix, `bubbleId:${chat.composerId};`).map(row => [row.key.slice(prefix.length), parse(row.value)]));
      const events = [];
      let folder = null;
      for (const header of headers) {
        const bubble = byId.get(header?.bubbleId);
        if (!bubble || bubble.isSimulatedMsg) continue;
        if (bubble.type === 1) {
          folder ??= fileFolder(bubble.workspaceUris?.[0]);
          if (typeof bubble.modelInfo?.modelName === 'string') events.push({ k: 'model', model: bubble.modelInfo.modelName });
          const prompt = String(bubble.text ?? '');
          events.push({ k: 'prompt', text: prompt.slice(0, PROMPT_CHARS), sig: fingerprint(prompt), at: Date.parse(bubble.createdAt) || Number(chat.createdAt) });
        } else if (bubble.type === 2) {
          if (bubble.toolFormerData) events.push({ k: 'tool', count: 1 });
          if (typeof bubble.text === 'string' && bubble.text.trim() && !bubble.toolFormerData) events.push({ k: 'reply', id: header.bubbleId, words: wordsOf(bubble.text) });
        }
      }
      if (folder && insideAny(folder, roots)) { out.chats.push({ automated: true }); continue; }
      out.chats.push({ session: `cursor:${chat.composerId}`, events, decision });
    }
  } catch { out.failed = true; } finally { db.close(); }
  return out;
}
// Where VS Code-based editors keep their user folder on Windows, macOS and Linux.
const editorUserFolders = (home, env, name) => [
  join(env.APPDATA || join(home, 'AppData', 'Roaming'), name, 'User'),
  join(home, 'Library', 'Application Support', name, 'User'),
  join(env.XDG_CONFIG_HOME || join(home, '.config'), name, 'User'),
];

// Copilot Chat in VS Code (also Insiders and VSCodium) keeps each chat in <user folder>/workspaceStorage/<hash>/chatSessions
// and globalStorage/emptyWindowChatSessions: <id>.json (the whole chat) or <id>.jsonl, a log VS Code replays the same way
// as here: kind 0 is the first state, 1 sets the value at path k, 2 cuts the array at k to length i (when given) and
// adds v, 3 removes the value at k. A chat is { sessionId, requests[] }; a request has message.text (the prompt),
// timestamp (ms), modelId and response[] (parts without a kind whose value is text are visible Markdown;
// toolInvocationSerialized parts are tool calls). The instruction text is not recorded, only the files applied:
// variableData.variables[] with kind "promptFile". A SimplySay instructions file there shows "on"; its absence does not
// show "off" (most requests list no files at all), and whether VS Code loads the file setup writes for the Copilot CLI
// is not known, so install times are not used either. Chats with the same id as a Copilot CLI chat are read there.
function replayVsCode(text) {
  let state;
  const parent = (path, make) => { let node = state; for (const key of path.slice(0, -1)) { if (node[key] == null) { if (!make) return null; node[key] = typeof key === 'number' ? [] : {}; } node = node[key]; } return node; };
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line);
    if (entry.kind === 0) { state = entry.v; continue; }
    if (state === undefined || !Array.isArray(entry.k) || !entry.k.length) continue;
    const last = entry.k.at(-1);
    if (entry.kind === 1) parent(entry.k, true)[last] = entry.v;
    else if (entry.kind === 3) { const node = parent(entry.k, false); if (node) node[last] = undefined; }
    else if (entry.kind === 2) {
      const node = parent(entry.k, true);
      const list = Array.isArray(node[last]) ? node[last] : [];
      if (entry.i !== undefined) list.length = entry.i;
      if (Array.isArray(entry.v) && entry.v.length) list.push(...entry.v);
      node[last] = list;
    }
  }
  return state;
}
export function readVsCodeCopilot({ folders, since, roots, skip = new Set() }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const files = [];
  for (const user of folders) {
    let spaces = [];
    try { spaces = readdirSync(join(user, 'workspaceStorage'), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => join(user, 'workspaceStorage', entry.name)); } catch {}
    for (const folder of [...spaces.map(space => join(space, 'chatSessions')), join(user, 'globalStorage', 'emptyWindowChatSessions')]) {
      let names = [];
      try { names = readdirSync(folder).filter(name => /\.jsonl?$/.test(name)); } catch { continue; }
      const space = basename(dirname(folder)) === 'globalStorage' ? null : dirname(folder);
      for (const name of names) files.push({ file: join(folder, name), space });
    }
  }
  if (!files.length) return out;
  out.found = true;
  const chats = new Map(); // one copy per chat id: the copy with the most requests
  const folderOf = new Map();
  for (const { file, space } of files) {
    if (!(fileTime(file).mtime >= since)) continue;
    let chat;
    try { const text = readFileSync(file, 'utf8'); chat = file.endsWith('.jsonl') ? replayVsCode(text) : JSON.parse(text); } catch { out.failed = true; continue; }
    if (typeof chat?.sessionId !== 'string' || !Array.isArray(chat.requests)) { out.failed = true; continue; }
    const known = chats.get(chat.sessionId);
    if (!known || chat.requests.length > known.requests.length) chats.set(chat.sessionId, chat);
    if (space && !folderOf.has(space)) { try { folderOf.set(space, JSON.parse(readFileSync(join(space, 'workspace.json'), 'utf8'))?.folder ?? null); } catch { folderOf.set(space, null); } }
    if (space) chat.space = chat.space ?? space;
  }
  for (const [id, chat] of chats) {
    if (skip.has(id) || !chat.requests.length) continue;
    const where = chat.space ? (() => { const uri = folderOf.get(chat.space); try { return typeof uri === 'string' && uri.startsWith('file:') ? decodeURIComponent(new URL(uri).pathname).replace(/^\/([a-z]:)/i, '$1') : null; } catch { return null; } })() : null;
    if (where && insideAny(where, roots)) { out.chats.push({ automated: true }); continue; }
    const variables = request => { const list = request?.variableData?.variables; return Array.isArray(list) ? list : list && typeof list === 'object' ? Object.values(list) : []; };
    const recorded = chat.requests.some(request => variables(request).some(item => item?.kind === 'promptFile' && /simplysay/i.test(String(item.id ?? item.name ?? '')))) || undefined;
    const decision = decideOn({ recorded, windows: null, at: Number(chat.creationDate ?? chat.requests[0]?.timestamp), recordedMayMiss: true });
    if (decision.on === null) { out.notSplit = true; continue; }
    const events = [];
    chat.requests.forEach((request, index) => {
      const prompt = String(request?.message?.text ?? '');
      if (typeof request?.modelId === 'string') events.push({ k: 'model', model: request.modelId.replace(/^copilot\//, '') });
      events.push({ k: 'prompt', text: prompt.slice(0, PROMPT_CHARS), sig: fingerprint(prompt), at: Number(request?.timestamp) });
      const parts = Array.isArray(request?.response) ? request.response : [];
      const tools = parts.filter(part => part?.kind === 'toolInvocationSerialized').length;
      if (tools) events.push({ k: 'tool', count: tools });
      const visible = parts.map(part => !part?.kind ? (typeof part?.value === 'string' ? part.value : typeof part?.value?.value === 'string' ? part.value.value : '') : part.kind === 'markdownContent' && typeof part.content?.value === 'string' ? part.content.value : '').join('');
      events.push({ k: 'reply', id: `${id}:${index}`, words: wordsOf(visible) });
    });
    out.chats.push({ session: `copilot:${id}`, events, decision });
  }
  return out;
}

const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; } };
const subfolders = folder => { try { return readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => join(folder, entry.name)); } catch { return []; } };

// Grok Build keeps each chat in <GROK_HOME or ~/.grok>/sessions/<URL-encoded folder>/<id>/ (a long folder name is a
// slug plus a hash, with the real path in .cwd). summary.json has created_at and parent_session_id (a fork or restore);
// system_prompt.txt is the rendered system prompt, which includes the rule files ($GROK_HOME/rules, where setup adds
// SimplySay), so it is recorded evidence. updates.jsonl is the conversation, read the way Grok's own session search
// reads it: each line is { method, params } or bare params; params.update.sessionUpdate is user_message_chunk (one
// prompt can come in several chunks: a new _meta.promptIndex, or a chunk after other updates, starts a new prompt;
// _meta.hostTurn or content._meta.bashCommand is not the person), agent_message_chunk (visible text), tool_call, or
// others. A "_x.ai/session/update" line with rewind_marker drops every prompt from target_prompt_index on. Lines have
// no times, so turns take the chat's start time. Child sessions listed in a chat's subagents/ folder are left out.
export function readGrok({ home, since, list, roots, windows }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const sessions = subfolders(join(home, 'sessions')).flatMap(group => subfolders(group).map(folder => ({ group, folder })));
  if (!sessions.length) return out;
  const children = new Set(sessions.flatMap(({ folder }) => subfolders(join(folder, 'subagents')).map(child => basename(child))));
  const parentOf = new Map();
  const found = [];
  for (const { group, folder } of sessions) {
    const id = basename(folder);
    const updates = join(folder, 'updates.jsonl');
    if (!existsSync(updates)) continue;
    out.found = true;
    const summary = readJson(join(folder, 'summary.json')) ?? {};
    if (typeof summary.parent_session_id === 'string') parentOf.set(id, summary.parent_session_id);
    found.push({ group, folder, id, updates, summary });
  }
  const root = id => { const seen = new Set(); while (parentOf.get(id) && !seen.has(id)) { seen.add(id); id = parentOf.get(id); } return id; };
  for (const { group, folder, id, updates, summary } of found) {
    if (children.has(id) || !(fileTime(updates).mtime >= since)) continue;
    let cwd = null;
    try { cwd = existsSync(join(group, '.cwd')) ? readFileSync(join(group, '.cwd'), 'utf8').trim() : decodeURIComponent(basename(group)); } catch {}
    if (cwd && insideAny(cwd, roots)) { out.chats.push({ automated: true }); continue; }
    let prompt;
    try { prompt = readFileSync(join(folder, 'system_prompt.txt'), 'utf8'); } catch {}
    const recorded = prompt === undefined ? undefined : list.some(marker => prompt.includes(marker));
    const start = Date.parse(summary.created_at);
    const decision = decideOn({ recorded, windows, at: start });
    if (decision.on === null) { out.notSplit = true; continue; }
    let lines;
    try { lines = readFileSync(updates, 'utf8').split('\n'); } catch { out.failed = true; continue; }
    // Classify each line, then drop rewound prompts.
    const items = [];
    const starts = [];
    let lastIndex, afterOther = true;
    for (const line of lines) {
      if (!line.trim()) continue;
      let value;
      try { value = JSON.parse(line); } catch { continue; }
      const xai = value?.method === '_x.ai/session/update';
      const update = (value?.method !== undefined ? value.params : value)?.update;
      const tag = update?.sessionUpdate;
      if (xai && tag === 'rewind_marker' && Number.isInteger(update.target_prompt_index)) {
        const cut = starts[update.target_prompt_index] ?? items.length;
        items.length = Math.min(items.length, cut);
        starts.length = Math.min(starts.length, update.target_prompt_index);
        afterOther = true;
        continue;
      }
      if (!xai && tag === 'user_message_chunk' && !update._meta?.hostTurn) {
        const index = update._meta?.promptIndex;
        const opens = index != null ? index !== lastIndex || afterOther : afterOther;
        lastIndex = index;
        afterOther = false;
        if (opens) starts.push(items.length);
        items.push({ kind: 'user', opens, text: update.content?.type === 'text' && !update.content?._meta?.bashCommand ? String(update.content.text ?? '') : null });
        continue;
      }
      afterOther = true;
      if (xai) continue;
      if (tag === 'agent_message_chunk') items.push({ kind: 'text', text: update.content?.type === 'text' ? String(update.content.text ?? '') : '' });
      else if (tag === 'tool_call') items.push({ kind: 'tool' });
      else items.push({ kind: 'other' });
    }
    const events = [];
    let n = 0, reply = '', replies = 0, prompt_ = null;
    const flushReply = () => { if (reply.trim()) events.push({ k: 'reply', id: `${id}:${replies++}`, words: wordsOf(reply) }); reply = ''; };
    const flushPrompt = () => { if (prompt_ !== null) { if (prompt_.trim()) events.push({ k: 'prompt', text: prompt_.slice(0, PROMPT_CHARS), sig: fingerprint(prompt_), at: start + n++ }); else events.push({ k: 'end' }); prompt_ = null; } };
    for (const item of items) {
      if (item.kind === 'user') {
        flushReply();
        if (item.opens) { flushPrompt(); prompt_ = ''; }
        if (item.text !== null && prompt_ !== null) prompt_ += item.text;
        continue;
      }
      flushPrompt();
      if (item.kind === 'text') reply += item.text;
      else { flushReply(); if (item.kind === 'tool') events.push({ k: 'tool', count: 1 }); }
    }
    flushPrompt();
    flushReply();
    if (typeof summary.current_model_id === 'string') events.unshift({ k: 'model', model: summary.current_model_id });
    out.chats.push({ session: `grok:${root(id)}`, events, decision });
  }
  return out;
}

// Antigravity keeps chats in ~/.gemini/antigravity, antigravity-cli and antigravity-ide (and a backup copy). The
// conversation files are encrypted (.pb) or undocumented protobuf in SQLite (.db); the readable copy is
// brain/<id>/.system_generated/logs/transcript_full.jsonl: { type, source, created_at, content, tool_calls }.
// A prompt is type USER_INPUT, the text inside <USER_REQUEST>; replies are PLANNER_RESPONSE content; tool_calls are tool
// calls. The same chat id in two folders is read once. The applied rules (GEMINI.md, where setup adds SimplySay) are not
// in the transcript and no model is recorded, so chats split only by install times.
export function readAntigravity({ home, since, windows }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const best = new Map();
  for (const name of ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-backup']) {
    for (const folder of subfolders(join(home, '.gemini', name, 'brain'))) {
      const file = join(folder, '.system_generated', 'logs', 'transcript_full.jsonl');
      const time = fileTime(file);
      if (!time.size) continue;
      out.found = true;
      const known = best.get(basename(folder));
      if (!known || time.size > known.size) best.set(basename(folder), { file, ...time });
    }
  }
  for (const [id, { file, mtime }] of best) {
    if (!(mtime >= since)) continue;
    let rows;
    try { rows = readFileSync(file, 'utf8').split('\n').filter(line => line.trim()).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean); } catch { out.failed = true; continue; }
    const first = rows.find(row => row.type === 'USER_INPUT');
    const decision = decideOn({ recorded: undefined, windows, at: Date.parse(first?.created_at ?? rows[0]?.created_at) });
    if (decision.on === null) { out.notSplit = true; continue; }
    const events = [];
    for (const row of rows) {
      if (row.type === 'USER_INPUT') {
        const text = String(row.content ?? '');
        const request = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
        const prompt = (request ? request[1] : text).trim();
        events.push({ k: 'prompt', text: prompt.slice(0, PROMPT_CHARS), sig: fingerprint(prompt), at: Date.parse(row.created_at) });
      } else if (row.type === 'PLANNER_RESPONSE' && row.source === 'MODEL') {
        if (Array.isArray(row.tool_calls) && row.tool_calls.length) events.push({ k: 'tool', count: row.tool_calls.length });
        events.push({ k: 'reply', id: `${id}:${row.step_index}`, words: typeof row.content === 'string' ? wordsOf(row.content) : null });
      }
    }
    out.chats.push({ session: `antigravity:${id}`, events, decision });
  }
  return out;
}

// Cline 4 and later keeps each chat in <CLINE_SESSION_DATA_DIR, or CLINE_DATA_DIR/sessions, or CLINE_DIR/data/sessions,
// or ~/.cline/data/sessions>/<id>/<id>.messages.json (Cline's "messages.json contract v1"): { version, agent (lead,
// subagent or teammate), messages[] (role, content blocks text, thinking, tool_use, tool_result; assistant ts and
// modelInfo.id), system_prompt (optional) }. Only "lead" chats are read. A prompt is a user message's text (inside
// <user_input> when present); a user message with only tool results is not a prompt. Older Cline (before 4) kept
// <editor>/User/globalStorage/saoudrizwan.claude-dev/tasks/<id>/ui_messages.json: say "task" and "user_feedback" are the
// person, say "text" and "completion_result" the agent's visible text, "tool" and "command" tool calls, "subagent"
// rows a subagent. A chat in both is read once, from the newer file. Rule files are added when Cline sends a request,
// so the saved system prompt may not hold them: the marker there means on, its absence proves nothing.
export function readCline({ sessionsDir, legacyDirs, since, list, windows }) {
  const out = { chats: [], notSplit: false, failed: false, found: false };
  const seen = new Set();
  const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n') : '';
  for (const folder of subfolders(sessionsDir)) {
    const file = join(folder, `${basename(folder)}.messages.json`);
    if (!existsSync(file)) continue;
    out.found = true;
    seen.add(basename(folder));
    if (!(fileTime(file).mtime >= since)) continue;
    const chat = readJson(file);
    if (!chat || !Array.isArray(chat.messages)) { out.failed = true; continue; }
    if (chat.agent && chat.agent !== 'lead') continue;
    const times = chat.messages.map(message => Number(message?.ts)).filter(Number.isFinite);
    const recorded = typeof chat.system_prompt === 'string' && list.some(marker => chat.system_prompt.includes(marker)) ? true : undefined;
    const decision = decideOn({ recorded, windows, at: times[0] ?? fileTime(file).mtime, recordedMayMiss: true });
    if (decision.on === null) { out.notSplit = true; continue; }
    const events = [];
    chat.messages.forEach((message, index) => {
      if (message?.role === 'user') {
        const text = textOf(message.content);
        if (!text.trim()) return;
        const input = text.match(/<user_input\b[^>]*>([\s\S]*?)<\/user_input>/);
        const prompt = (input ? input[1] : text).trim();
        const at = chat.messages.slice(index).map(next => Number(next?.ts)).find(Number.isFinite) ?? times.at(-1);
        events.push({ k: 'prompt', text: prompt.slice(0, PROMPT_CHARS), sig: fingerprint(prompt), at });
      } else if (message?.role === 'assistant') {
        if (typeof message.modelInfo?.id === 'string') events.push({ k: 'model', model: message.modelInfo.id });
        const tools = Array.isArray(message.content) ? message.content.filter(block => block?.type === 'tool_use').length : 0;
        if (tools) events.push({ k: 'tool', count: tools });
        events.push({ k: 'reply', id: message.id ?? `${basename(folder)}:${index}`, words: wordsOf(textOf(message.content)) });
      }
    });
    out.chats.push({ session: `cline:${basename(folder)}`, events, decision });
  }
  for (const tasks of legacyDirs) {
    for (const folder of subfolders(tasks)) {
      const file = join(folder, 'ui_messages.json');
      if (!existsSync(file) || seen.has(basename(folder))) continue;
      out.found = true;
      seen.add(basename(folder));
      if (!(fileTime(file).mtime >= since)) continue;
      const rows = readJson(file);
      if (!Array.isArray(rows)) { out.failed = true; continue; }
      const decision = decideOn({ recorded: undefined, windows, at: Number(rows[0]?.ts) });
      if (decision.on === null) { out.notSplit = true; continue; }
      const events = [];
      rows.forEach((row, index) => {
        const kind = row?.type === 'say' ? row.say : row?.ask;
        if (row?.say === 'task' || row?.say === 'user_feedback') {
          const text = String(row.text ?? '');
          events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: Number(row.ts) });
        } else if (row?.say === 'text' || row?.say === 'completion_result') {
          if (typeof row.modelInfo?.modelId === 'string') events.push({ k: 'model', model: row.modelInfo.modelId });
          events.push({ k: 'reply', id: `${basename(folder)}:${index}`, words: wordsOf(String(row.text ?? '')) });
        } else if (kind === 'tool' || kind === 'command') events.push({ k: 'tool', count: 1 });
      });
      out.chats.push({ session: `cline:${basename(folder)}`, events, decision });
    }
  }
  return out;
}

export async function collect({ home = homedir(), env = process.env, days, now = Date.now(), markers, temp } = {}) {
  const roots = temp ?? tempRoots({ home });
  const since = days ? now - days * 864e5 : -Infinity;
  const list = (markers ?? [...releasedMarkers, packageMarker()]).filter(Boolean);
  const hasMark = text => list.some(marker => text.includes(marker));
  const claudeHome = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const codexHome = env.CODEX_HOME || join(home, '.codex');
  // Projects where a CLAUDE.md holds SimplySay now. Claude Code does not log that file.
  const holds = path => { try { const text = readFileSync(path, 'utf8'); return text.includes('<!-- simplysay:begin') || hasMark(text); } catch { return false; } };
  const global = holds(join(claudeHome, 'CLAUDE.md'));
  const checked = new Map();
  const hiddenIn = cwd => {
    if (global) return true;
    // Claude Code also loads CLAUDE.md files from every parent folder.
    if (!checked.has(cwd)) {
      const parent = dirname(cwd);
      checked.set(cwd, ['CLAUDE.md', 'CLAUDE.local.md', join('.claude', 'CLAUDE.md')].some(name => holds(join(cwd, name))) || (parent !== cwd && hiddenIn(parent)));
    }
    return checked.get(cwd);
  };

  // Other agents' stores, and what each needs.
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config');
  const dataHome = env.XDG_DATA_HOME || join(home, '.local', 'share');
  // OPENCODE_DB names another database: a file name in OpenCode's data folder, or a full path.
  const openCodeDb = env.OPENCODE_DB ? (isAbsolute(env.OPENCODE_DB) ? env.OPENCODE_DB : join(dataHome, 'opencode', env.OPENCODE_DB)) : join(dataHome, 'opencode', 'opencode.db');
  const cursorIde = editorUserFolders(home, env, 'Cursor').map(folder => join(folder, 'globalStorage', 'state.vscdb')).find(file => existsSync(file));
  const cursorChats = !!cursorIde || [join(home, '.cursor', 'chats'), join(home, '.cursor', 'acp-sessions')].some(folder => existsSync(folder));
  const Database = existsSync(openCodeDb) || cursorChats ? await loadSqlite() : null;
  const windows = installWindows({ file: join(configHome, 'simplysay', 'setup.json'), hasMark });
  // One agent with two stores (an editor and a CLI) gives one result.
  const joinResults = (...results) => results.filter(Boolean).reduce((all, result) => ({ chats: [...all.chats, ...result.chats], notSplit: all.notSplit || result.notSplit,
    failed: all.failed || result.failed, found: all.found || result.found, sqliteMissing: all.sqliteMissing || result.sqliteMissing }));
  const readOthers = () => ({
    OpenCode: readOpenCode({ file: openCodeDb, Database, since, list, roots, windows: windows.get('opencode'), pluginFile: join(configHome, 'opencode', 'plugins', 'simplysay.js') }),
    Copilot: (() => {
      const cli = readCopilot({ home: env.COPILOT_HOME || join(home, '.copilot'), since, list, roots, windows: windows.get('copilot') });
      const editors = ['Code', 'Code - Insiders', 'VSCodium'].flatMap(name => editorUserFolders(home, env, name));
      return joinResults(cli, readVsCodeCopilot({ folders: editors, since, roots, skip: cli.ids }));
    })(),
    Cursor: joinResults(readCursorCli({ home, Database, since, list, roots, windows: windows.get('cursor'), pluginDir: join(home, '.cursor', 'plugins', 'local', 'simplysay') }),
      cursorIde ? readCursorIde({ file: cursorIde, Database, since, list, roots, windows: windows.get('cursor'), pluginDir: join(home, '.cursor', 'plugins', 'local', 'simplysay') }) : null),
    Grok: readGrok({ home: env.GROK_HOME || join(home, '.grok'), since, list, roots, windows: windows.get('grok') }),
    Antigravity: readAntigravity({ home, since, windows: windows.get('antigravity') }),
    Cline: readCline({
      sessionsDir: env.CLINE_SESSION_DATA_DIR || join(env.CLINE_DATA_DIR || join(env.CLINE_DIR || join(home, '.cline'), 'data'), 'sessions'),
      legacyDirs: ['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf'].flatMap(name => editorUserFolders(home, env, name)).map(folder => join(folder, 'globalStorage', 'saoudrizwan.claude-dev', 'tasks')),
      since, list, windows: windows.get('cline') }),
    'Gemini CLI': readGemini({ home: env.GEMINI_CLI_HOME || home, since, list, roots, windows: windows.get('gemini') }),
  });

  const claudeFiles = walk(join(claudeHome, 'projects'));
  const codexAll = [join(codexHome, 'sessions'), join(codexHome, 'archived_sessions')].flatMap(folder => walk(folder, true));
  // A compressed copy next to its plain file is read once, from the plain file.
  const plain = new Set(codexAll.filter(file => !isZst(file)));
  const compressed = codexAll.filter(file => isZst(file) && !plain.has(file.slice(0, -4)));
  const codexFiles = [...plain, ...(canReadZstd ? compressed : [])];
  const zstSkipped = canReadZstd ? 0 : compressed.length;
  const read = [...(claudeFiles.length ? ['Claude Code'] : []), ...(codexFiles.length ? ['Codex'] : [])];
  // Files are skipped by their modified time before they are opened.
  const jobs = [...claudeFiles.map(file => ({ host: 'claude', file })), ...codexFiles.map(file => ({ host: 'codex', file }))]
    .map(job => ({ ...job, ...fileTime(job.file), head: job.host === 'codex' && isZst(job.file) }))
    .filter(job => job.mtime >= since);
  lastRun.workers = 0;
  const pool = workerPool(list, roots);
  let results;
  let build;
  let others = {};
  try {
    // Pass 1: every plain file in full, and only the start of each compressed Codex chat. That start shows a subagent,
    // a script, a chat another agent started, or SimplySay; such chats are done. A compressed chat without SimplySay
    // waits as "deferred".
    // The other agents are read here, while the workers read the Claude Code and Codex files.
    const pass1 = pool.run(jobs);
    others = readOthers();
    results = await pass1;
    build = () => replayAll(jobs, results);
    const deferred = () => jobs.map((job, index) => index).filter(index => results[index].deferred);
    const readFull = async indexes => {
      const full = await pool.run(indexes.map(index => ({ ...jobs[index], head: false })));
      indexes.forEach((index, i) => { results[index] = full[i]; });
    };
    // Pass 2: deferred chats whose last change is inside the baseline window (or later) can hold baseline prompts.
    // A file's modified time is at or after every row in it, so an older file holds only older prompts.
    const firstWith = turns => turns.reduce((low, turn) => turn.on ? Math.min(low, turn.at) : low, Infinity);
    let start = firstWith(build().turns);
    // No prompt with SimplySay at all: a waiting chat may turn it on later ($simplysay). Read them newest first until one does.
    if (!Number.isFinite(start)) {
      const waiting = deferred().sort((a, b) => jobs[b].mtime - jobs[a].mtime);
      for (let next = 0; next < waiting.length && !Number.isFinite(start);) {
        const batch = waiting.slice(next, next + 64);
        next += batch.length;
        await readFull(batch);
        start = firstWith(build().turns);
      }
    }
    if (Number.isFinite(start)) await readFull(deferred().filter(index => jobs[index].mtime >= start - WINDOW_DAYS * DAY));
    // Pass 3: older deferred chats, newest first, only while a Codex group still has fewer than 30 baseline prompts
    // that are newer than every unread file.
    if (Number.isFinite(start)) {
      const older = deferred().sort((a, b) => jobs[b].mtime - jobs[a].mtime);
      for (let next = 0; next < older.length;) {
        const boundary = jobs[older[next]].mtime;
        if (!needsOlder(build().turns, boundary)) break;
        const batch = older.slice(next, next + 64);
        next += batch.length;
        await readFull(batch);
      }
    }
  } finally { pool.close(); }

  function replayAll(jobs, results) {
    const turns = [];
    let automated = 0;
    let failed = 0;
    const seen = new Set(); // resumed Claude Code sessions copy old rows into a new file
    const openTurns = new Map(); // prompt id -> its turn, so a resumed copy can add new replies to it
    // A continued Codex thread carries no AGENTS.md message; it inherits it from its own thread's other files or its base thread.
    const threadFiles = new Map();
    for (const file of codexFiles) { const id = threadId(file); if (id) threadFiles.set(id, [...(threadFiles.get(id) ?? []), file]); }
    const extracted = new Map(jobs.map((job, index) => [job.file, results[index]]));
    const threadOn = new Map();
    const threadResults = new Map();
    const resultsOf = id => {
      if (!threadResults.has(id)) threadResults.set(id, (threadFiles.get(id) ?? []).map(file => extracted.get(file) ?? extractOneSync('codex', file, list, roots)));
      return threadResults.get(id);
    };
    // A fork of a fork inherits through every base thread. Cycles count as not marked.
    const markedThread = id => {
      if (!id) return false;
      if (!threadOn.has(id)) {
        threadOn.set(id, false);
        const found = resultsOf(id);
        threadOn.set(id, found.some(result => result.marked) || found.some(result => result.base && result.base !== id && markedThread(result.base)));
      }
      return threadOn.get(id);
    };
    // The first thread of a chain of continued or forked threads. They are one chat, so the range resamples them together.
    const rootThread = (id, visited = new Set()) => {
      if (!id || visited.has(id)) return id;
      visited.add(id);
      const base = resultsOf(id).map(result => result.base).find(other => other && other !== id);
      return base ? rootThread(base, visited) : id;
    };
    jobs.forEach((job, index) => {
      const result = results[index];
      if (result.automated) { automated++; return; }
      if (result.failed) { failed++; return; }
      if (result.subagent || result.agentChat || result.deferred) return;
      // One session per chat: prompts in one chat are not independent, so the range resamples whole sessions. A Codex
      // chat is a thread with its continuations and forks; a resumed Claude Code file joins the chat it resumes.
      if (job.host === 'claude') replayClaude(result, since, turns, seen, openTurns, hiddenIn, index);
      else {
        const thread = threadId(job.file);
        const root = rootThread(thread ?? result.base) ?? result.base;
        replayCodex(result, since, turns, () => markedThread(thread) || markedThread(result.base), root ? `codex:${root}` : index);
      }
    });
    // Scripts are found by their entry point and folder above, not by repeated prompts: a person may ask the same thing every week.
    const kept = [];
    const unique = new Set();
    for (const { text, sig, dropped, ...turn } of turns) {
      if (dropped) continue; // replaced by the same turn with the replies from a resumed file
      const key = `${turn.host}|${turn.at}|${sig}`;
      if (unique.has(key)) continue;
      unique.add(key);
      kept.push(turn);
    }
    return { turns: kept, automated, failed };
  }
  const { turns: kept, automated, failed } = build();
  // Other agents whose history this cannot read yet, named so the result does not look complete.
  const unsupported = [
    ['OpenCode', join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'opencode')],
    ['Gemini CLI', join(env.GEMINI_CLI_HOME || home, '.gemini')],
    ['Cursor', join(home, '.cursor')],
    ['Copilot', env.COPILOT_HOME || join(home, '.copilot')],
    ['Grok', env.GROK_HOME || join(home, '.grok')],
    ['Cline', env.CLINE_DIR || join(home, '.cline')],
    ['Amp', join(env.XDG_CONFIG_HOME || join(home, '.config'), 'amp')],
    ['Kiro', env.KIRO_HOME || join(home, '.kiro')],
    ['Devin', join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'devin', 'cli', 'sessions.db')],
    ['Devin', join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'devin', 'cli', 'sessions.db')],
    ['Devin', join(home, 'Library', 'Application Support', 'devin', 'cli', 'sessions.db')],
  ].filter(([, path]) => existsSync(path)).map(([name]) => name).filter((name, index, all) => all.indexOf(name) === index);

  // The other agents' chats, replayed after Claude Code and Codex.
  const otherTurns = [];
  const notSplit = [];
  let otherAutomated = 0, otherFailed = 0;
  for (const [name, result] of Object.entries(others)) {
    if (result.found && !read.includes(name)) read.push(name);
    if (result.notSplit) notSplit.push(name);
    if (result.failed) otherFailed++;
    for (const chat of result.chats) {
      if (chat.automated) { otherAutomated++; continue; }
      replayEvents(name, chat.events, since, otherTurns, chat.session, chat.decision);
    }
  }
  const sqliteMissing = [...(existsSync(openCodeDb) && !Database ? ['OpenCode'] : []), ...(others.Cursor?.sqliteMissing ? ['Cursor'] : [])];
  const notRead = unsupported.filter(name => !read.includes(name) && !sqliteMissing.includes(name));
  const all = [...kept, ...otherTurns.map(({ text, sig, ...turn }) => turn)];
  const hidden = kept.filter(turn => turn.on === null).length;
  return { turns: all.filter(turn => turn.on !== null), read, unsupported: notRead, notSplit, sqliteMissing, hidden, days, automated: automated + otherAutomated, failed: failed + otherFailed, zstSkipped };
}

// Compare like with like: with and without SimplySay on the same host, model and kind of work.
// Kind of work is the number of tool calls in the turn: none (a question), 1-5, 6-20 or more.
export const workKind = tools => !tools ? 'question' : tools <= 5 ? 'tools 1-5' : tools <= 20 ? 'tools 6-20' : 'tools 21+';
// The baseline is the newest history without SimplySay: per group, prompts without it from 30 days before the group's
// first prompt with it, and any later ones. If that gives fewer than 30, older prompts are added, newest first.
// Older history drifts (other models, other projects), and a full scan carries that drift into the result.
// True while a Codex group with enough prompts with SimplySay has fewer than 30 baseline prompts that are newer than
// the boundary (the newest unread file), so older files could still change its baseline.
function needsOlder(turns, boundary) {
  const groups = new Map();
  for (const turn of turns) {
    if (turn.host !== 'Codex' || turn.on === null) continue;
    const key = [turn.model, workKind(turn.tools)].join('|');
    if (!groups.has(key)) groups.set(key, { on: 0, newer: 0 });
    const group = groups.get(key);
    if (turn.on) group.on++;
    else if (turn.at >= boundary) group.newer++;
  }
  return [...groups.values()].some(group => group.on >= MIN_GROUP_WITH && group.newer < BASE_TARGET);
}
function matchGroups(turns) {
  const groups = new Map();
  for (const turn of turns) {
    const key = [turn.host, turn.model, workKind(turn.tools)].join('|');
    if (!groups.has(key)) groups.set(key, { host: turn.host, on: [], off: [] });
    groups.get(key)[turn.on ? 'on' : 'off'].push(turn);
  }
  const matched = [];
  for (const group of groups.values()) {
    if (!group.on.length) continue;
    const first = group.on.reduce((low, turn) => Math.min(low, turn.at), Infinity);
    const from = first - WINDOW_DAYS * DAY;
    let base = group.off.filter(turn => turn.at >= from);
    if (base.length < BASE_TARGET) base = base.concat(group.off.filter(turn => turn.at < from).sort((a, b) => b.at - a.at).slice(0, BASE_TARGET - base.length));
    if (group.on.length >= MIN_GROUP_WITH && base.length >= MIN_WITHOUT) matched.push({ host: group.host, on: group.on, off: base, first });
  }
  return matched;
}
const average = (list, pick) => list.reduce((sum, turn) => sum + pick(turn), 0) / list.length;
// Averages, weighted by the prompts with SimplySay in each group, so "without" has the same mix of work as "with".
function side(list) {
  const count = list.reduce((sum, group) => sum + group.on.length, 0);
  if (!count) return null;
  const weigh = (pick, value) => list.reduce((sum, group) => sum + average(group[pick], value) * group.on.length, 0) / count;
  const words = turn => turn.read;
  return {
    count,
    sessions: new Set(list.flatMap(group => group.on.map(turn => turn.session))).size,
    withWords: weigh('on', words), withoutWords: weigh('off', words),
    withoutCount: list.reduce((sum, group) => sum + group.off.length, 0),
  };
}
const percentLess = result => result.withoutWords > 0 ? (1 - result.withWords / result.withoutWords) * 100 : result.withWords > 0 ? -Infinity : 0;
// A 95% range: resample whole sessions, because prompts in one chat are not independent. A fixed seed gives the
// same range for the same logs.
function range(groups, rounds = BOOTSTRAP_ROUNDS) {
  const sessions = new Map();
  groups.forEach((group, index) => {
    for (const pick of ['on', 'off']) for (const turn of group[pick]) {
      if (!sessions.has(turn.session)) sessions.set(turn.session, new Map());
      const sums = sessions.get(turn.session);
      if (!sums.has(index)) sums.set(index, [0, 0, 0, 0]);
      const cell = sums.get(index);
      const at = pick === 'on' ? 0 : 2;
      cell[at] += turn.read;
      cell[at + 1]++;
    }
  });
  const list = [...sessions.values()].map(sums => [...sums]);
  let seed = 20261219;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const results = [];
  for (let round = 0; round < rounds; round++) {
    const totals = groups.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < list.length; i++) {
      for (const [index, cell] of list[Math.floor(random() * list.length)]) { const total = totals[index]; for (let k = 0; k < 4; k++) total[k] += cell[k]; }
    }
    let count = 0, withSum = 0, withoutSum = 0;
    for (const [onWords, onCount, offWords, offCount] of totals) if (onCount && offCount) { count += onCount; withSum += onWords; withoutSum += offWords / offCount * onCount; }
    // A draw whose baseline has no words still counts: more reading (or no change when both are empty). Dropping it
    // would lean the range toward a saving. A group without one of its arms in a draw is left out of that draw.
    if (count) results.push(withoutSum > 0 ? (1 - withSum / withoutSum) * 100 : withSum > 0 ? -Infinity : 0);
  }
  if (results.length < rounds / 2) return null;
  results.sort((a, b) => a - b);
  return { low: results[Math.floor(results.length * 0.025)], high: results[Math.ceil(results.length * 0.975) - 1] };
}

export function summarize(turns) {
  const matched = matchGroups(turns);
  const on = turns.filter(turn => turn.on);
  const overall = side(matched);
  if (overall) { overall.percent = percentLess(overall); Object.assign(overall, range(matched) ?? {}); }
  // One row per agent that had prompts with SimplySay. An agent with too few matched prompts still gets a row.
  // Each agent gets its own range from the same session bootstrap, over its own groups.
  const hosts = [...new Set(on.map(turn => turn.host))].map(host => {
    const groups = matched.filter(group => group.host === host);
    const result = side(groups) ?? { count: 0 };
    if (result.count) Object.assign(result, range(groups) ?? {});
    const estimated = groups.some(group => [...group.on, ...group.off].some(turn => turn.estimated));
    return { host, ...result, percent: result.count ? percentLess(result) : NaN, total: on.filter(turn => turn.host === host).length, ...(estimated ? { estimated } : {}) };
  });
  // Placebo check: move the start date back to where the baseline begins, and compare the baseline with what came
  // before it, both without SimplySay. A clear drop there means the work was already changing.
  const fake = [];
  for (const group of matched) {
    const cut = group.first - WINDOW_DAYS * DAY;
    const before = turns.filter(turn => !turn.on && turn.at < group.first && turn.host === group.host && turn.model === group.on[0].model && workKind(turn.tools) === workKind(group.on[0].tools));
    for (const turn of before) fake.push({ ...turn, on: turn.at >= cut });
  }
  const placeboGroups = matchGroups(fake);
  const placeboSide = side(placeboGroups);
  let placebo = null;
  if (placeboSide && placeboSide.sessions >= MIN_SESSIONS) placebo = { percent: percentLess(placeboSide), ...(range(placeboGroups) ?? {}) };
  // The language share comes from the replies the estimate uses: the matched turns, with and without SimplySay.
  const used = matched.flatMap(group => [...group.on, ...group.off]);
  const cjk = used.reduce((sum, turn) => sum + (turn.cjk ?? 0), 0);
  const words = used.reduce((sum, turn) => sum + turn.read, 0);
  return {
    total: turns.length,
    withCount: on.length,
    withSessions: new Set(on.map(turn => turn.session)).size,
    withoutCount: turns.length - on.length,
    overall,
    hosts,
    placebo,
    changing: !!placebo && Math.abs(placebo.percent) >= PLACEBO_POINTS && placebo.low != null && (placebo.low > 0 || placebo.high < 0),
    cjkShare: words ? cjk / words : 0,
  };
}

const number = value => Math.round(value).toLocaleString('en-US');
const plural = (count, word) => `${number(count)} ${word}${Math.round(count) === 1 ? '' : 's'}`;
// "45 minutes" below an hour (to the nearest minute), "2 hours 20 minutes" or "1 hour" above (to the nearest 10 minutes).
export function duration(minutes) {
  if (Math.round(minutes) < 1) return 'less than a minute';
  if (Math.round(minutes) < 60) return plural(minutes, 'minute');
  const rounded = Math.round(minutes / 10) * 10;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return plural(hours, 'hour') + (rest ? ' ' + plural(rest, 'minute') : '');
}
export const unicodeOutput = (env = process.env, platform = process.platform) => {
  if (env.SIMPLYSAY_ASCII === '1') return false;
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG;
  return platform === 'win32' || !locale || /utf-?8/i.test(locale);
};
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
// A reading-time percent for display: whole numbers, but one decimal when rounding would hide a change ("99.6").
const percentText = value => {
  const whole = Math.round(value);
  if (whole !== 100 || value === 100) return String(whole);
  const tenth = Math.round(value * 10) / 10;
  return tenth === 100 ? '100' : tenth.toFixed(1);
};
// The name shown for an agent: "Claude" for Claude Code. Only the output changes.
const shown = host => host === 'Claude Code' ? 'Claude' : host;
// The lists use the summary's measure: the reading time that remains, 100 − the percent of words saved.

// The layout: the reading time that remains in bold with the time saved in brackets, then a bar without a label,
// then two short lists, "Reading time" (the ranges) and "Data" (what was counted, agents with no data, warnings). Each line
// shows only when it applies, as "Label: value" with no final period. Blank lines keep each part on its own line in
// every Markdown renderer. --format md makes the title and list titles bold and fences the bar; plain text is the
// same without them, wrapped at 72 characters.
const BAR = 40;
const WIDTH = 72;
export function render({ read, unsupported, notSplit = [], sqliteMissing = [], hidden = 0, days, failed = 0, zstSkipped = 0 }, summary, { unicode = unicodeOutput(), format = 'text' } = {}) {
  const md = format === 'md';
  const bold = text => md ? `**${text}**` : text;
  const dash = unicode ? '–' : '-';
  const cell = unicode ? '█' : '#';
  const overall = summary.overall;
  const enough = overall && overall.count >= MIN_WITH && overall.sessions >= MIN_SESSIONS;
  const parts = [];
  const reading = []; // "Reading time": the range and one line per agent
  const details = []; // "Data": what was counted, what was not, and warnings
  const inDays = days ? ` in the last ${plural(days, 'day')}` : '';

  if (!read.length) parts.push(bold('No chat history found'));
  else if (!summary.total) parts.push(bold(`No chats to count yet${inDays}`));
  else if (!enough) {
    parts.push(bold('Not enough data yet'));
    if (summary.withCount && !summary.withoutCount) parts.push('There are no chats without SimplySay left to compare with.');
    else parts.push(`So far${inDays}: ${plural(overall?.count ?? 0, 'comparable prompt')} in ${plural(overall?.sessions ?? 0, 'chat')} with SimplySay. It needs ${MIN_WITH} prompts in ${MIN_SESSIONS} chats.`);
  } else {
    const { count, withWords, withoutWords, withoutCount, low, high } = overall;
    // Decisions use the raw numbers; only the display rounds.
    const ranged = low != null && high != null && low !== high;
    const clear = ranged ? low > 0 || high < 0 : true;
    const saving = clear && Number.isFinite(overall.percent) && overall.percent > 0;
    const remaining = withoutWords > 0 ? 100 - overall.percent : withWords > 0 ? Infinity : 100;
    // The top line: the reading time that remains in bold, or "No clear change", then in brackets the time saved (or
    // the extra time), read at 238 words a minute (see the docs). No time when the change is unclear, or for chats
    // mostly in Chinese, Japanese or Thai, because the reading rate is for English. Then the bar.
    const saved = (withoutWords - withWords) * count;
    const time = duration(Math.abs(saved) / READING_RATE).replace(/^./, c => c.toUpperCase());
    const english = summary.cjkShare < 0.5;
    const head = !clear ? 'No clear change in reading time' : Number.isFinite(remaining) ? `${percentText(remaining)}% reading time` : 'More reading time';
    const note = [];
    if (clear && english && saving) note.push(`${time} saved`);
    else if (clear && english && saved < 0 && remaining > 100) note.push(`${time} more reading`);
    // The ranges label the result as an estimate; with no range, the brackets say it.
    if (!ranged) note.push('estimate');
    parts.push(bold(head) + (note.length ? ` (${note.join(', ')})` : ''));
    // The bar shows the reading time that remains: round(40 × remaining ÷ 100) cells (2.5% each), the rest spaces, which keep the
    // width of a full cell in every monospace font. With more words it is full; line 1 keeps the true percent.
    const filled = Math.max(0, Math.min(BAR, Math.round(BAR * remaining / 100)));
    const bar = `[${cell.repeat(filled)}${' '.repeat(BAR - filled)}]`;
    parts.push(md ? ['```', bar, '```'].join('\n') : bar);

    // The point value, then the 95% range in brackets, both as reading time, from the same bootstrap as the total (range():
    // same seed, rounds and session resampling). No range when it is null or the agent has fewer than 5 chats.
    // In Markdown, every number in the lists is bold, except the range in brackets.
    // An unbounded range (a resampled baseline with no words) shows only the point value.
    const withRange = row => {
      const point = Number.isFinite(row.percent) ? bold(`${percentText(100 - row.percent)}%`) : 'more';
      if (!Number.isFinite(row.percent) || !Number.isFinite(row.low) || !Number.isFinite(row.high) || !(row.sessions >= MIN_SESSIONS)) return point;
      const a = Math.round(100 - row.high), b = Math.round(100 - row.low);
      return a === b ? point : `${point} (${a}${dash}${b}%)`;
    };
    // With one agent, only its line. With more: "All agents", then one line per agent, most prompts with SimplySay
    // first, at most 5 (the rest merge into "Other agents", which shows no range).
    if (summary.hosts.length === 1) reading.push(`${shown(summary.hosts[0].host)}: ${withRange(overall)}${summary.hosts[0].estimated ? ' (estimated)' : ''}`);
    else if (summary.hosts.length > 1) {
      reading.push(`All agents: ${withRange(overall)}`);
      const hosts = [...summary.hosts].sort((a, b) => b.total - a.total);
      const rows = hosts.slice(0, 5);
      if (hosts.length > 5) {
        const rest = hosts.slice(4).filter(host => host.count);
        const total = rest.reduce((sum, host) => sum + host.count, 0);
        const weigh = pick => rest.reduce((sum, host) => sum + host[pick] * host.count, 0) / total;
        const merged = total ? { count: total, withWords: weigh('withWords'), withoutWords: weigh('withoutWords') } : { count: 0 };
        rows.splice(4, 1, { host: 'Other agents', ...merged, percent: total ? percentLess(merged) : NaN });
      }
      for (const host of rows) reading.push(`${shown(host.host)}: ${host.count < MIN_WITH ? 'too few prompts yet' : withRange(host)}${host.estimated ? ' (estimated)' : ''}`);
    }
    details.push(`Prompts calculated: ${bold(number(count))} with SimplySay + ${bold(number(withoutCount))} without SimplySay`);
    if (summary.changing) details.push('Warning: replies were already changing before SimplySay, so treat the result with care');
  }

  const notCounted = [];
  if (hidden) notCounted.push(`${bold(number(hidden))} ${hidden === 1 ? 'prompt' : 'prompts'} with SimplySay in CLAUDE.md`);
  if (failed) notCounted.push(`${bold(number(failed))} unreadable ${failed === 1 ? 'file' : 'files'}`);
  if (notCounted.length) details.push(`Not counted: ${list(notCounted)}`);
  if (notSplit.length) details.push(`Not split: ${notSplit.join(', ')}`);
  if (unsupported.length) details.push(`No data yet: ${unsupported.join(', ')}`);
  if (sqliteMissing.length) details.push(`${sqliteMissing.join(' and ')} chats not read: needs Node 22.13 or later`);
  if (zstSkipped) details.push('Older Codex chats not read: needs Node 22.15 or later');

  // Plain text wraps at 72 characters, with wrapped list lines indented. Markdown is not wrapped: the reader wraps it.
  const wrap = (line, indent = '') => {
    if (md) return line;
    const out = [];
    let piece = '';
    for (const word of line.split(' ')) {
      if (piece && piece.length + 1 + word.length > WIDTH - 2) { out.push(piece); piece = indent + word; } else piece = piece ? piece + ' ' + word : word;
    }
    return [...out, piece].join('\n');
  };
  const out = parts.map(part => part.includes('\n') || part.startsWith('[') ? part : wrap(part));
  for (const [title, lines] of [['Reading time', reading], ['Data', details]]) if (lines.length) out.push([bold(title), ...lines.map(line => wrap(`- ${line}`, '  '))].join('\n'));
  return out.join('\n\n');
}

export async function main(args = process.argv.slice(2)) {
  let days;
  let format = 'text';
  const usage = 'Usage: stats [--days <number>] [--format text|md]';
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] === '--days' && Number(args[i + 1]) > 0) days = Number(args[i + 1]);
    else if (args[i] === '--format' && ['text', 'md'].includes(args[i + 1])) format = args[i + 1];
    else throw new Error(usage);
  }
  const found = await collect({ days });
  return render(found, summarize(found.turns), { format });
}

if (isMainThread && process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().then(text => console.log(text), error => { console.error(error.message); process.exitCode = 1; });
}
