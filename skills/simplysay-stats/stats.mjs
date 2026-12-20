#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, createReadStream, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, cpus, homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import * as zlib from 'node:zlib';

// Codex compresses older chats to .jsonl.zst. Node 22.15 and later can read them.
export const canReadZstd = typeof zlib.createZstdDecompress === 'function' && typeof zlib.zstdDecompressSync === 'function';

// Brysbaert (2019): adults read English non-fiction silently at 238 words per minute on average. The time saved uses
// that mean. The spread for slow and fast readers (175 to 300) is in docs/stats-command.md, "Reading rate".
export const READING_RATE = 238;
export const MIN_WITH = 20; // matched prompts with SimplySay before a saving is shown
export const MIN_SESSIONS = 5; // ...in at least this many chats (sessions)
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
// No SimplySay OpenCode plugin can be older than the first code that wrote one: work checkpoint c0af1ef
// (2026-12-16 10:12 UTC), released in commit 4820bd4 (13:47 UTC). Before this time, an OpenCode chat whose recorded
// instructions hold no SimplySay is truly without it; the plugin left no record, so later such chats may have had it.
export const OPENCODE_PLUGIN_FIRST = Date.parse('2026-12-16T10:12:02Z');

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
// Link targets ](url) or ](url "title") are removed by a scan, not a regular expression: "](" repeated thousands of
// times made the expression try every start to the end of the text (2 s for 40 KB). A failed target stops at the same
// place for every "](" before it, so the scan goes on from there, and the work stays linear.
const space = code => code === 32 || (code >= 9 && code <= 13);
const withoutLinkTargets = text => {
  let out = '', from = 0, at = text.indexOf('](');
  while (at !== -1) {
    let end = at + 2;
    while (end < text.length && text.charCodeAt(end) !== 41 && !space(text.charCodeAt(end))) end++;
    let close = -1;
    if (text.charCodeAt(end) === 41) close = end;
    else if (end < text.length) { // a title: spaces, "...", then )
      let i = end;
      while (i < text.length && space(text.charCodeAt(i))) i++;
      if (text.charCodeAt(i) === 34) { const quote = text.indexOf('"', i + 1); if (quote !== -1 && text.charCodeAt(quote + 1) === 41) close = quote + 1; }
    }
    if (close !== -1) { out += text.slice(from, at + 1); from = close + 1; at = text.indexOf('](', from); }
    else at = text.indexOf('](', Math.max(at + 1, end));
  }
  return out + text.slice(from);
};
export function measure(text) {
  let code = 0, codeCjk = 0;
  let prose = String(text).replace(fence, block => { for (const piece of block.replace(/^[^\n]*\n?/, '').replace(/\n? {0,3}[`~]{3,}[ \t]*$/, '').match(chunk) ?? []) if (wordy.test(piece)) { code++; if (noSpaces.test(piece)) codeCjk++; } return '\n'; });
  prose = withoutLinkTargets(prose).replace(listMark, '');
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
    // A prompt with no text at all (an image only) is still the person's turn: the replies after it are not added to
    // the previous prompt. Text that is only context (Codex's <environment_context>) is not a prompt and is handled below.
    if (!String(text ?? '').trim()) return this.close();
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
    if (!turn || !turn.messages.size || turn.at < this.since) return; // a turn without a time is kept here, then counted as such and left out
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
    if (!entry.isFile()) return []; // a link, pipe or device is never read
    return entry.name.endsWith('.jsonl') || (compressed && entry.name.endsWith('.jsonl.zst')) ? [file] : [];
  });
};
const isZst = file => file.endsWith('.zst');
// Watches the lines a reader judges: a file with lines but not one JSON record (an object with a "type") is damaged,
// and counts as unreadable. A torn last line in a file with records is normal for a live log and is not reported.
const recordWatch = decide => {
  const watch = { lines: false, records: false };
  watch.decide = (bytes, whole) => {
    watch.lines = true;
    if (!watch.records) {
      const open = bytes.indexOf(0x7b);
      if (open >= 0 && open <= 3 && has(bytes, '"type":"')) { try { watch.records = typeof JSON.parse(decodeText(bytes))?.type === 'string'; } catch { /* not a record */ } }
    }
    return decide(bytes, whole);
  };
  watch.damaged = () => watch.lines && !watch.records;
  return watch;
};
// Bad input never stops the run: a broken part is skipped, counted and named in the Data list. --debug (or
// SIMPLYSAY_STATS_DEBUG=1, which worker threads share) prints what was skipped and why to stderr, never chat text:
// a JSON error message can quote the text, so it is shown only as "invalid JSON".
export const debug = (where, error) => {
  if (process.env.SIMPLYSAY_STATS_DEBUG !== '1') return;
  const what = error instanceof SyntaxError ? 'invalid JSON' : String(error?.code ?? error?.message ?? error ?? '').slice(0, 200);
  process.stderr.write(`simplysay-stats: ${where}${what ? ': ' + what : ''}\n`);
};
// Text files in UTF-8 (with or without a BOM) or UTF-16 with a BOM. Other bytes become replacement characters.
export const decodeText = bytes => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le', 2);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return Buffer.from(bytes.subarray(2, 2 + ((bytes.length - 2) & ~1))).swap16().toString('utf16le');
  return bytes.toString('utf8', bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0);
};
// A file read whole (the other agents' chat files, the receipt) above this size is skipped, so memory stays bounded.
// Claude Code and Codex files are read as streams and have no limit.
// A compressed chat may hold far more than its size (a zip bomb): the head probe stops at zstHead, and a whole chat
// at zstOut decompressed bytes; above that it is skipped and counted.
export const limits = { wholeFile: 256 << 20, zstHead: 16 << 20, zstOut: 1 << 30, zstAtOnce: 64 << 20 };
const tooLarge = () => Object.assign(new Error('decompressed chat too large'), { code: 'TOO_LARGE' });
// Only regular files are read: a pipe named *.jsonl would block the open, and a link to a device such as /dev/zero
// would never end.
const regularFile = file => { if (!statSync(file).isFile()) throw Object.assign(new Error('not a regular file'), { code: 'NOT_FILE' }); };
const readText = file => {
  regularFile(file);
  if (statSync(file).size > limits.wholeFile) throw Object.assign(new Error('file too large'), { code: 'TOO_LARGE' });
  return decodeText(readFileSync(file));
};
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
  regularFile(file);
  fd = openSync(file, 'r'); // no permission or gone: the caller counts the file as unreadable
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
  regularFile(file);
  const source = createReadStream(file, { highWaterMark: 1 << 16 });
  const stream = zlib.createZstdDecompress();
  source.on('error', error => stream.destroy(error));
  source.pipe(stream);
  try {
    const reader = new LineReader(decide);
    let total = 0;
    for await (const chunk of stream) { total += chunk.length; if (total > limits.zstOut) throw tooLarge(); yield* reader.feed(chunk, chunk.length); }
    yield* reader.end();
  } finally { source.destroy(); stream.destroy(); }
}
// The same, all at once, for the rare file needed only to look up a fork's base thread.
function* zstLinesSync(file, decide) {
  regularFile(file);
  const data = zlib.zstdDecompressSync(readFileSync(file), { maxOutputLength: limits.zstAtOnce }); // larger: ERR_BUFFER_TOO_LARGE
  const reader = new LineReader(decide);
  yield* reader.feed(data, data.length);
  yield* reader.end();
}

const parse = bytes => { try { return JSON.parse(decodeText(bytes)); } catch { return null; } }; // a live log can end in half a line
const has = (bytes, text) => bytes.indexOf(text) !== -1;
// Inside JSON strings quotes are escaped, so these exact pieces only match the log's own structure.
// Returns 'parse', 'tool' (a tool call: only that fact is needed), 'need' (judge the whole line) or nothing (skip).
// Claude Code writes one content block per row, and the block type sits near the start of the row.
// One pass finds every "type":"<value>" in the bytes; has(bytes, '"type":"x"') is true exactly when x is among them.
const TYPE_KEY = Buffer.from('"type":"');
const TYPE_BITS = { tool_result: 1, text: 2, tool_use: 4, user: 8, assistant: 16, attachment: 32 };
const typeBits = bytes => {
  let bits = 0;
  for (let at = bytes.indexOf(TYPE_KEY); at !== -1; at = bytes.indexOf(TYPE_KEY, at + 1)) {
    const start = at + 8;
    const end = bytes.indexOf(34, start); // the closing quote
    if (end === -1) break;
    if (end - start <= 11) bits |= TYPE_BITS[bytes.toString('latin1', start, end)] ?? 0;
  }
  return bits;
};
function claudeKind(bytes, whole) {
  const bits = typeBits(bytes);
  if (!whole) {
    if (bits & 1) return undefined;
    if (bits & 2) return 'need';
    if (bits & 4) return 'tool';
    return 'need';
  }
  if (bits & 8) return bits & 1 ? undefined : 'parse';
  if (bits & 16) return bits & 2 ? 'parse' : bits & 4 ? 'tool' : undefined;
  if (bits & 32 && has(bytes, 'SessionStart')) return 'parse';
}
// The payload type of a Codex row, read from the bytes when it comes first, as Codex writes it.
function codexPayloadType(head) {
  const at = head.indexOf('"payload":{"type":"');
  if (at === -1) return null;
  const start = at + 19;
  const end = head.indexOf('"', start);
  return end > start && end - start < 64 ? head.toString('latin1', start, end) : null;
}
// The largest finite number in a list, without spreading it (a spread throws above about 120,000 items).
const maxOf = (values, start = -Infinity) => { let top = start; for (const value of values) if (Number.isFinite(value) && value > top) top = value; return top; };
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
  const watch = recordWatch(claudeKind);
  for (const { kind, bytes } of lines(file, watch.decide)) {
    // A tool call: only the fact and its id, so a resumed file's copy counts once.
    if (kind === 'tool') { if (!has(bytes, '"isSidechain":true')) events.push({ k: 'tool', uuid: toolId(bytes) }); continue; }
    if (kind !== 'parse') continue;
    const row = parse(bytes);
    if (!row || row.isSidechain) continue;
    // The first row that names its entry point or folder decides for the whole chat, so automated chats stop early.
    const rowCwd = typeof row.cwd === 'string' && row.cwd ? row.cwd : null; // another type is ignored, not trusted
    if (automatedEntry(row.entrypoint) || (rowCwd && cwd === undefined && insideAny(rowCwd, roots))) return { automated: true };
    if (rowCwd && cwd === undefined) cwd = rowCwd;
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
  if (watch.damaged()) return { failed: true };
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
  if (hiddenIn(cwd)) for (let i = first; i < turns.length; i++) if (!turns[i].on) turns[i].on = null;
}

// The start time in a Codex file name (rollout-2026-12-12T13-38-00-<id>.jsonl), comparable as text; null without one.
const startedAt = file => (file && basename(file).match(/^rollout-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})/)?.[1]) ?? null;
const threadId = file => basename(file).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
// Instructions Codex sends as a user message, in the exact shape Codex writes: a content part "# AGENTS.md instructions"
// (newer versions add " for <folder>") then the files inside <INSTRUCTIONS>...</INSTRUCTIONS>, often followed by an
// <environment_context> part; or <user_instructions>...</user_instructions> in older versions. A prompt the person typed
// that only starts with "# AGENTS.md" is a prompt, not instructions.
const agentsText = text => /^# AGENTS\.md instructions(?: for [^\n]*)?\r?\n\r?\n<INSTRUCTIONS>[\s\S]*<\/INSTRUCTIONS>\s*$/.test(text) || /^<user_instructions>[\s\S]*<\/user_instructions>\s*$/.test(text);
const agentsMessage = payload => {
  if (payload?.type !== 'message' || payload.role !== 'user') return false;
  const first = Array.isArray(payload.content) ? payload.content.find(part => typeof part?.text === 'string')?.text : payload.content;
  return typeof first === 'string' && agentsText(first);
};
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
  let markedAt = null; // the time of that message, so a fork that began before it does not inherit it
  let startAt = null; // the time of the session_meta row: where a fork or continuation begins
  let first = true;
  return {
    row({ type, payload, timestamp }) {
      if (type === 'session_meta') {
        if (startAt === null) { const at = Date.parse(timestamp); if (Number.isFinite(at)) startAt = at; }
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
        if (agentsMessage(payload)) { if (hasMark(text)) { if (!marked) { const at = Date.parse(timestamp); markedAt = Number.isFinite(at) ? at : null; } marked = true; events.push({ k: 'on' }); } return; } // a later instructions message without the text must not undo it
        if (/^\s*<skill\b/.test(text)) { if (hasMark(text)) events.push({ k: 'skill' }); return; } // $simplysay
        const kinds = payload.internal_chat_message_metadata_passthrough?.content_item_kinds;
        if (kinds && !kinds.includes('user.text')) { events.push({ k: 'end' }); return; } // an image only: the person's turn, no text
        if (first) {
          const own = text.replace(leadingContext, '');
          if (own.trim() && !notPrompt.test(own)) {
            first = false;
            if (head === 'probe') return { base, marked, markedAt, startAt }; // only what a continuing thread inherits
            if (fromAgent.test(own)) return { base, marked, markedAt, startAt, agentChat: true };
            if (head && !marked && base === null) return { deferred: true, base, marked };
          }
        }
        events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: Date.parse(timestamp) });
      } else if (payload.role === 'assistant') events.push({ k: 'reply', id: payload.id ?? timestamp, words: wordsOf(text) });
    },
    result: () => ({ base, marked, markedAt, startAt, events }),
  };
}
export function extractCodex(file, markers, roots) {
  const reader = codexExtractor(markers, roots);
  const watch = recordWatch(codexLine);
  for (const line of isZst(file) ? zstLinesSync(file, watch.decide) : lines(file, watch.decide)) {
    const row = codexRow(line);
    const stop = row && reader.row(row);
    if (stop) return stop;
  }
  return watch.damaged() ? { failed: true } : reader.result();
}
// The start of a compressed chat: zstd can decompress the first bytes of a file on their own, so this reads a
// growing start (16 KB, then 4 times more) until the first prompt decides, without a stream or the thread pool.
export function extractCodexZstHead(file, markers, roots, mode = true) {
  regularFile(file);
  const fd = openSync(file, 'r');
  try {
    const size = statSync(file).size;
    for (let take = 1 << 14; ; take *= 4) {
      const length = Math.min(take, size);
      const bytes = Buffer.allocUnsafe(length);
      readSync(fd, bytes, 0, length, 0);
      let data;
      try { data = zlib.zstdDecompressSync(bytes, { finishFlush: zlib.constants.ZSTD_e_flush, maxOutputLength: limits.zstHead }); }
      catch (error) { if (error?.code === 'ERR_BUFFER_TOO_LARGE') return { whole: true }; throw error; } // too much for a probe: read it as a stream
      const reader = codexExtractor(markers, roots, mode);
      const watch = recordWatch(codexLine);
      const split = new LineReader(watch.decide);
      const whole = length === size;
      for (const line of whole ? [...split.feed(data, data.length), ...split.end()] : split.feed(data, data.length)) {
        const row = codexRow(line);
        const stop = row && reader.row(row);
        if (stop) return stop;
      }
      if (whole) return watch.damaged() ? { failed: true } : reader.result();
    }
  } finally { closeSync(fd); }
}
// A whole compressed chat. Up to 32 MB it is decompressed at once; a larger one goes through a stream, so memory
// stays bounded.
const ZST_AT_ONCE = 32 << 20;
export async function extractCodexZst(file, markers, roots) {
  if (statSync(file).size <= ZST_AT_ONCE) {
    try { return extractCodex(file, markers, roots); } catch (error) { if (error?.code !== 'ERR_BUFFER_TOO_LARGE') throw error; } // larger inside: a stream
  }
  const reader = codexExtractor(markers, roots);
  const watch = recordWatch(codexLine);
  for await (const line of zstLines(file, watch.decide)) {
    const row = codexRow(line);
    const stop = row && reader.row(row);
    if (stop) return stop;
  }
  return watch.damaged() ? { failed: true } : reader.result();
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
    else if (event.k === 'end') chat.close(); // a prompt with no text (an image only)
  }
  chat.close();
}

// Extract files, in parallel worker threads when there are many. Results come back in the given order.
// A file that cannot be read gives { failed: true } in both ways. If a worker fails, the rest is read here.
// The pool is kept for the whole run, because collect reads in up to three passes.
const WORKER_FLAG = 'simplysay-stats-worker';
// The start of a Codex file up to its first prompt: whether its own AGENTS.md message holds SimplySay, and its base
// thread. A SimplySay message later in such a file is not seen, so that file's continuations count it as off.
export function probeCodex(file, markers, roots) {
  try {
    if (isZst(file)) { const head = extractCodexZstHead(file, markers, roots, 'probe'); return head.whole ? { base: null, marked: false } : head; }
    const reader = codexExtractor(markers, roots, 'probe');
    const watch = recordWatch(codexLine);
    for (const line of lines(file, watch.decide)) {
      const row = codexRow(line);
      const stop = row && reader.row(row);
      if (stop) return stop;
    }
    return reader.result();
  } catch (error) { debug(file, error); return { failed: true }; }
}
const extractOneSync = (host, file, markers, roots) => { try { return (host === 'claude' ? extractClaude : extractCodex)(file, markers, roots); } catch (error) { debug(file, error); return { failed: true }; } };
const extractOne = async ({ host, file, head }, markers, roots) => {
  if (host !== 'codex' || !isZst(file)) return extractOneSync(host, file, markers, roots);
  try {
    const probe = head ? extractCodexZstHead(file, markers, roots) : null;
    return probe && !probe.whole ? probe : await extractCodexZst(file, markers, roots);
  } catch (error) { debug(file, error); return { failed: true }; }
};
export const lastRun = { workers: 0 };
function workerPool(markers, roots, fault) {
  let workers = null;
  let broken = false;
  const close = () => { for (const worker of workers ?? []) worker.terminate(); workers = null; };
  // more(index, result), when given, may return further jobs as each result comes in; they join the same queue,
  // and their results follow the given jobs' results in the order they were added.
  const run = async (given, more) => {
    const jobs = [...given];
    const results = new Array(jobs.length);
    const extend = (index, result) => { if (index >= given.length) return; for (const job of more?.(index, result) ?? []) { jobs.push(job); added.push(jobs.length - 1); } };
    const added = [];
    if (!workers && !broken) {
      let cores = 1;
      try { cores = typeof availableParallelism === 'function' ? availableParallelism() : cpus().length; } catch { /* one */ }
      const count = Math.min(cores - 1, 8, Math.floor(jobs.length / 8));
      if (count >= 2) {
        // Each worker keeps one error listener of its own: another one can still fail after a run ends, and an error
        // event without a listener would stop the whole program.
        try { workers = Array.from({ length: count }, () => new Worker(new URL(import.meta.url), { workerData: { flag: WORKER_FLAG, markers, roots, fault } }).on('error', () => {})); }
        catch (error) { debug('worker threads', error); broken = true; close(); }
      }
    }
    if (workers && jobs.length) {
      // Whole files before the starts of compressed ones (their results give pass 2 its early guess), and largest first
      // in each, so no worker is left with a big file at the end.
      const order = jobs.map((job, index) => index).sort((a, b) => (jobs[a].head ? 1 : 0) - (jobs[b].head ? 1 : 0) || (jobs[b].size ?? 0) - (jobs[a].size ?? 0));
      let next = 0, busy = 0;
      const idle = new Set();
      try {
        await new Promise((resolve, reject) => {
          const listeners = [];
          const finish = error => { for (const [worker, onMessage, onError, onExit] of listeners) { worker.off('message', onMessage); worker.off('error', onError); worker.off('exit', onExit); } error ? reject(error) : resolve(); };
          const send = worker => {
            if (next >= order.length) { idle.add(worker); if (!busy) finish(); return; }
            idle.delete(worker);
            const index = order[next++];
            busy++;
            worker.postMessage({ index, job: { host: jobs[index].host, file: jobs[index].file, head: jobs[index].head } });
          };
          for (const worker of workers) {
            const onMessage = ({ index, result }) => {
              results[index] = result;
              busy--;
              const before = jobs.length;
              extend(index, result);
              for (let i = before; i < jobs.length; i++) order.push(i);
              for (const waiting of [...idle]) if (next < order.length) send(waiting);
              send(worker);
            };
            const onError = error => finish(error);
            const onExit = code => finish(new Error(`worker stopped with code ${code}`));
            worker.on('message', onMessage);
            worker.on('error', onError);
            worker.on('exit', onExit);
            listeners.push([worker, onMessage, onError, onExit]);
          }
          for (const worker of workers) send(worker);
        });
        lastRun.workers = workers.length;
      } catch (error) { debug('worker thread stopped; reading the rest here', error); broken = true; close(); /* read what is missing below */ }
    }
    for (let i = 0; i < jobs.length; i++) if (!results[i]) { results[i] = await extractOne(jobs[i], markers, roots); extend(i, results[i]); }
    return { results: results.slice(0, given.length), extra: added.map(i => results[i]) };
  };
  return { run, close };
}
if (!isMainThread && workerData?.flag === WORKER_FLAG) {
  parentPort.on('message', async ({ index, job }) => {
    if (workerData.fault === 'crash') throw new Error('test fault: worker crash');
    parentPort.postMessage({ index, result: await extractOne(job, workerData.markers, workerData.roots) });
  });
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
  if (typeof path !== 'string') return false;
  const target = String(path).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return roots.some(root => target === root || target.startsWith(root + '/'));
};

// Other agents. Each reader lists one agent's stored chats as candidates: { session, client, at (start), cwd,
// recorded, mayMiss, events }. settle() then decides per chat whether SimplySay was on, in this order:
//  a. Recorded: the agent stored the instructions or system prompt the chat used. SimplySay there (its marker sentence,
//     its block, its signature line, or the exact file setup writes) means on. Recorded without it means off, but only
//     from the agent's first recorded chat with SimplySay on: before that, SimplySay may have come by a route the agent
//     does not record (an old plugin), so it is unknown. A reader sets mayMiss while such a route may still be in use.
//  b. Otherwise the setup receipt's install and removal times for that agent. These turns are "estimated".
//  c. Otherwise unknown (null): the chat is left out of both sides, and the agent is named as "Not split".
// Only text the agent loaded as instructions counts; text the person typed or attached never does.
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
  if (windows.unknownFrom != null && at >= windows.unknownFrom) return { on: null }; // a shared file still loads it
  return { on: false, estimated: true };
}
// skipped: chats or files of this agent that could not be read; problem: why the whole store could not be read.
const newResult = () => ({ chats: [], notSplit: false, skipped: 0, found: false, problem: null });
const dbProblem = error => /locked|busy/i.test(String(error?.message ?? error)) ? 'database locked' : 'database unreadable';
export function settle(out, candidates, windows, latest = Infinity, { onlyCompared = false } = {}) {
  const firstOn = candidates.reduce((low, chat) => chat.recorded === true ? Math.min(low, chat.at) : low, Infinity);
  const decided = [];
  for (const chat of candidates) {
    if (chat.automated) { decided.push({ automated: true }); continue; }
    // recordedSure: the reader knows no unrecorded route could exist then, so a record without SimplySay is "without"
    // even before the first recorded chat with it.
    const decision = decideOn({ recorded: chat.recorded, windows, at: chat.at, recordedMayMiss: !chat.recordedSure && (!!chat.mayMiss || !(chat.at >= firstOn)) });
    if (decision.on === null) { out.notSplit = true; continue; }
    decided.push({ chat, decision });
  }
  // A chat's events are read only when they can change the result, because reading them is the slow part (an OpenCode
  // store can hold gigabytes of replies). Chats without SimplySay are only the baseline of groups (client, model, kind of
  // work) that have prompts with it, so first the chats with it are read and replayed here, as collect() does.
  const load = item => {
    const { chat, decision } = item;
    let events = null;
    try { events = typeof chat.events === 'function' ? chat.events() : chat.events; } catch (error) { debug(chat.session, error); }
    if (!Array.isArray(events)) { out.skipped++; return null; }
    // Install times decide from the chat's start. A chat with an install or removal after its start and up to its last
    // event or last change (replies included) had SimplySay for only part of it, so it is unknown. This also catches a
    // chat that spans a whole install and removal with no prompt inside.
    if (decision.estimated) {
      const last = maxOf(events.map(event => event.at), maxOf([chat.end, chat.at]));
      const edges = (windows?.periods ?? []).flatMap(period => [period.from, period.to]).filter(Number.isFinite);
      if (edges.some(edge => edge > chat.at && edge <= last)) { out.notSplit = true; return null; }
    }
    item.result = { session: chat.session, source: chat.source ?? chat.session, client: chat.client, cwd: typeof chat.cwd === 'string' && chat.cwd ? chat.cwd : null, events, decision };
    return item.result;
  };
  const replay = item => { const turns = []; try { replayEvents('', item.result.events, -Infinity, turns, item.result.session, item.result.decision, item.result.client); } catch { return []; } return turns; };
  const key = turn => [turn.client, turn.model, workKind(turn.tools)].join('|');
  const groups = new Map(); // group -> { from, newer, older: times of baseline turns before from }
  for (const item of decided) {
    if (item.automated || !item.decision.on || !load(item)) continue;
    for (const turn of replay(item)) {
      const group = groups.get(key(turn)) ?? { model: turn.model, first: Infinity, on: 0, newer: 0, window: 0, older: [] };
      if (Number.isFinite(turn.at) && turn.at <= latest) { group.first = Math.min(group.first, turn.at); group.on++; }
      groups.set(key(turn), group);
    }
  }
  // Only a group with 5 or more prompts with SimplySay is compared (MIN_GROUP_WITH), and the "already changing" check
  // uses only compared groups, so the others need no baseline. A reader with a large store (OpenCode) asks for this
  // (onlyCompared): with no such group, no chat without SimplySay is read at all. The result is the same; only the
  // counts of chats without SimplySay that no group uses are left out.
  if (onlyCompared) for (const [name, group] of groups) if (group.on < MIN_GROUP_WITH) groups.delete(name);
  // A reader may also give a chat's models (chat.models) when it knows them without reading the chat. A chat whose
  // models match no compared group adds nothing to any baseline, so it is not read. A turn without a model is
  // "unknown", so a compared "unknown" group turns this off.
  const models = new Set([...groups.values()].map(group => group.model ?? 'unknown'));
  const useless = item => onlyCompared && Array.isArray(item.chat.models) && !models.has('unknown') && !item.chat.models.some(model => models.has(model));
  // A reader may also tell, from the chat's prompts alone (chat.startedByAgent), that an agent started it: it gives no
  // turns, so its replies, the slow part, are not read.
  const fromAnAgent = item => {
    try { return typeof item.chat.startedByAgent === 'function' && item.chat.startedByAgent(); } catch (error) { debug(item.chat.session, error); out.skipped++; return true; } // a bad row skips only this chat
  };
  const read = item => !fromAnAgent(item) && load(item);
  // Chats without SimplySay: every chat that may hold a turn inside a group's 30-day baseline window, or the 30 days
  // before it that the "already changing" check compares with, is read. Older ones are read newest last change first,
  // only while a group still lacks, among turns newer than every unread chat: 30 baseline turns (the baseline tops up
  // from older ones), or, when it has 5 or more turns in its baseline window (the check treats those as "with" and
  // leaves the group out with fewer), 30 turns from before that window (the check's own baseline).
  // A chat of a forked family, or without a last-change time, is always read (a copied turn could otherwise change sides).
  if (groups.size) {
    for (const group of groups.values()) group.from = Number.isFinite(group.first) ? group.first - WINDOW_DAYS * DAY : -Infinity;
    const from = Math.min(...[...groups.values()].map(group => group.from)) - WINDOW_DAYS * DAY;
    const family = new Map();
    for (const item of decided) if (item.chat) family.set(item.chat.session, (family.get(item.chat.session) ?? 0) + 1);
    const counted = new Set();
    const count = item => {
      // An estimated chat in a project folder may be dropped later (a project file holds SimplySay), so it does not count
      // toward stopping. It may also stay, so its turns in a group's baseline window still count there: with 5 or more,
      // the "already changing" check needs older turns (counting too many there only reads more).
      const mayDrop = item.decision.estimated && item.result.cwd;
      for (const turn of replay(item)) {
        const group = groups.get(key(turn));
        if (!group || !Number.isFinite(turn.at) || turn.at > latest) continue; // a later time is left out of the result
        if (mayDrop) { if (turn.at >= group.from && turn.at < group.first) group.window++; continue; }
        // A copied turn (the same time and text in another chat) is counted once later, so here too.
        const copy = `${turn.at}|${turn.sig}`;
        if (turn.sig != null) { if (counted.has(copy)) continue; counted.add(copy); }
        if (turn.at >= group.from) { group.newer++; if (turn.at < group.first) group.window++; } else group.older.push(turn.at);
      }
    };
    const older = [];
    for (const item of decided) {
      if (item.automated || item.decision.on || useless(item)) continue;
      const { chat } = item;
      if (!Number.isFinite(chat.end) || !(chat.end < from) || family.get(chat.session) > 1) { if (read(item)) count(item); }
      else older.push(item);
    }
    older.sort((x, y) => y.chat.end - x.chat.end);
    const has = (group, need, edge) => need <= 0 || (group.older.length >= need && group.older.sort((x, y) => y - x)[need - 1] > edge);
    const enough = edge => [...groups.values()].every(group => has(group, BASE_TARGET - group.newer, edge) && (group.window < MIN_GROUP_WITH || has(group, BASE_TARGET, edge)));
    for (const item of older) {
      if (enough(item.chat.end)) break;
      if (read(item)) count(item);
    }
  }
  // The order stays the reader's: copies are counted once, in that order.
  for (const item of decided) {
    if (item.automated) out.chats.push({ automated: true });
    else if (item.result) out.chats.push(item.result);
  }
  return out;
}
// SimplySay in a file or an instruction text: setup's block, setup's signature line, or a released marker sentence.
export const holdsSimplySay = (text, list) => typeof text === 'string' && (text.includes('<!-- simplysay:begin') || /simplysay:[0-9a-f]{64}/.test(text) || list.some(marker => text.includes(marker)));
const samePath = (a, b) => typeof a === 'string' && typeof b === 'string' && a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();
// The exact file path in a text, not a longer path that contains it (simplysay.md.bak, /x/notopencode/...).
const mentionsPath = (text, target) => {
  const flat = text.replace(/\\\\/g, '/').replace(/\\/g, '/').toLowerCase();
  const want = target.replace(/\\/g, '/').toLowerCase();
  for (let i = flat.indexOf(want); i >= 0; i = flat.indexOf(want, i + 1)) {
    if (!/[\w.\/~-]/.test(flat[i - 1] ?? '') && !/^([\w\/-]|\.\w)/.test(flat.slice(i + want.length, i + want.length + 2))) return true;
  }
  return false;
};
const readJson = file => { try { return JSON.parse(readText(file)); } catch { return undefined; } };
const subfolders = folder => { try { return readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => join(folder, entry.name)); } catch { return []; } };
const fileFolder = uri => { try { return typeof uri === 'string' && uri.startsWith('file:') ? decodeURIComponent(new URL(uri).pathname).replace(/^\/([a-z]:)/i, '$1') : null; } catch { return null; } };

// Install and removal times per agent, from the setup receipt (installs: { host: [{ enabled, removed, fresh }] }, local ISO
// times with the zone). A receipt of another shape gives nothing. An agent whose last period is still open counts only
// while a file setup finished writing for it (files: { path, hosts, done }) still holds SimplySay: a person may have
// taken SimplySay out by hand, and the receipt would not know.
// The receipt names agents by setup's ids.
const RECEIPT_NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', cursor: 'Cursor', gemini: 'Gemini CLI', copilot: 'Copilot', grok: 'Grok', antigravity: 'Antigravity', cline: 'Cline', kiro: 'Kiro' };
export function installWindows({ file, list }) {
  const out = new Map();
  const receipt = readJson(file);
  // A receipt that exists but does not parse, or has another shape, gives no times, and the Data list says so.
  if (!receipt || typeof receipt !== 'object' || !receipt.installs || typeof receipt.installs !== 'object' || Array.isArray(receipt.installs)) { if (existsSync(file)) out.damaged = true; return out; }
  const files = (Array.isArray(receipt.files) ? receipt.files : []).filter(item => item && item.done === true && typeof item.path === 'string' && Array.isArray(item.hosts));
  const holds = path => { try { return holdsSimplySay(readText(path), list); } catch { return false; } };
  // An agent whose periods are damaged loses its install times only; the other agents keep theirs, and the result names it.
  out.badHosts = [];
  for (const [host, entries] of Object.entries(receipt.installs)) {
    if (!Array.isArray(entries) || !entries.length) { if (!Array.isArray(entries)) out.badHosts.push(host); continue; }
    if (!entries.every(period => period && typeof period === 'object' && typeof period.enabled === 'string' && (period.removed == null || typeof period.removed === 'string'))) { out.badHosts.push(host); continue; }
    const periods = entries.map(period => ({ from: Date.parse(period.enabled), to: period.removed == null ? null : Date.parse(period.removed), fresh: period.fresh === true }));
    if (periods.some(period => !Number.isFinite(period.from) || (period.to !== null && !(period.to >= period.from)))) { out.badHosts.push(host); continue; }
    periods.sort((a, b) => a.from - b.from);
    if (periods.slice(0, -1).some(period => period.to === null)) { out.badHosts.push(host); continue; } // only the newest period can be open
    // Gemini CLI and Antigravity share ~/.gemini/GEMINI.md. Removing one keeps the file for the other (setup lists the
    // removed agent under "kept" and keeps its period open), and the removed agent still loads SimplySay from it. So an
    // open period counts while a file listed for the agent, kept for it, or that shared file still holds SimplySay;
    // after its last closed period, while such a file still holds it, its chats are unknown, not "without".
    const sharedGemini = item => ['gemini', 'antigravity'].includes(host) && /[\\/]\.gemini[\\/]GEMINI\.md$/i.test(item.path);
    if (periods.at(-1).to === null && !files.some(item => (item.hosts.includes(host) || (Array.isArray(item.kept) && item.kept.includes(host)) || sharedGemini(item)) && holds(item.path))) continue;
    const stillLoaded = periods.at(-1).to !== null && files.some(item => (item.kept?.includes?.(host) || sharedGemini(item)) && holds(item.path));
    out.set(host, { periods: periods.map(({ from, to }) => ({ from, to })), fresh: periods[0].fresh, ...(stillLoaded ? { unknownFrom: periods.at(-1).to } : {}) });
  }
  return out;
}
export function replayEvents(host, events, since, turns, session, decision, client, source = session) {
  const chat = new Chat(host, turns, since, session);
  const first = turns.length;
  chat.on = decision.on;
  chat.estimated = !!decision.estimated;
  for (const event of events) {
    if (event.k === 'model') { chat.model = event.model; if (chat.turn && !chat.turn.messages.size) chat.turn.model = event.model; }
    else if (event.k === 'tool') { if (chat.turn) chat.turn.tools += event.count ?? 1; }
    else if (event.k === 'prompt') chat.prompt(event.text, event.at, event.sig);
    else if (event.k === 'reply') chat.say(event.id, event.words);
    else if (event.k === 'end') chat.close(); // host text or host work in the person's place: the open turn ends
  }
  chat.close();
  // Turns are matched per client (a CLI and an editor of one agent differ), and recorded turns never with estimated ones.
  for (let i = first; i < turns.length; i++) { turns[i].client = `${host}|${client ?? ''}|${decision.estimated ? 'estimated' : 'recorded'}`; turns[i].source = source; }
}
const prompt = (text, at) => ({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at });
// True when a chat's first prompt, by the same rule as Chat.prompt, came from an agent: such a chat gives no turns, so a
// reader can skip its replies. texts: the chat's user texts in order (only the first ones are read).
export function startedByAgent(texts) {
  const chat = new Chat('', [], -Infinity, '');
  for (const text of texts) {
    chat.prompt(String(text ?? '').slice(0, PROMPT_CHARS), 0, null);
    if (chat.prompts) return chat.agentChat;
  }
  return false;
}

// node:sqlite, for agents that keep chats in SQLite. Node 22.13 and later load it without a flag, but the stores are
// opened by a file: URL (for "immutable"), which DatabaseSync accepts only from Node 22.15 on 22.x and 23.10 on 23.x.
// On older Node, the stores are named as needing a newer Node; they are never opened another way, which could write.
// The "experimental" warning is not shown, because the person cannot act on it.
export const sqliteUsable = (version = process.versions.node) => {
  const [major, minor] = String(version).split('.').map(Number);
  return major > 23 || (major === 23 && minor >= 10) || (major === 22 && minor >= 15);
};
let sqliteModule;
export async function loadSqlite() {
  if (sqliteModule !== undefined) return sqliteModule;
  if (!sqliteUsable()) return (sqliteModule = null);
  const emit = process.emitWarning;
  process.emitWarning = (warning, ...rest) => { if (!/SQLite/i.test(String(warning?.message ?? warning))) emit.call(process, warning, ...rest); };
  try { sqliteModule = (await import('node:sqlite')).DatabaseSync ?? null; } catch { sqliteModule = null; } finally { process.emitWarning = emit; }
  return sqliteModule;
}
// Reads only and never creates a file. While the agent runs, its newest chats are in the -wal file, and it keeps the
// -wal and -shm files: then a read-only connection reads them too, with SQLite's shared read lock, which never blocks
// the agent (https://www.sqlite.org/wal.html#readonly). An agent that runs for days (T3 Code keeps OpenCode running)
// can keep most new chats there. Otherwise the open is "immutable": SQLite creates no -wal or -shm file and takes no
// lock (a read-only connection would create them when they are missing). The price: changes left in a -wal file
// without its -shm (an agent that did not close cleanly) are not seen, and the Data list says so.
const walPending = file => fileTime(`${file}-wal`).size > 0;
function openSqlite(Database, file) {
  regularFile(file); // a pipe would block the open
  if (walPending(file) && fileTime(`${file}-shm`).size > 0) {
    let db;
    try {
      db = new Database(file, { readOnly: true });
      db.prepare('select count(*) from sqlite_master').get();
      db.liveWal = true;
      return db;
    } catch (error) { debug(file, error); try { db?.close(); } catch { /* closed */ } }
  }
  const url = pathToFileURL(file);
  url.search = '?immutable=1';
  return new Database(url, { readOnly: true });
}
// Opens a store for a reader, or records why it cannot be read.
function openStore(out, Database, file) {
  let db;
  try {
    db = openSqlite(Database, file);
    if (!db.liveWal) db.prepare('select count(*) from sqlite_master').get(); // a file that is not a database, or is damaged, fails here (the live open checked it already)
    if (!db.liveWal && walPending(file)) out.walUnread = true;
    return db;
  } catch (error) { debug(file, error); try { db?.close(); } catch { /* closed */ } out.problem = dbProblem(error); return null; }
}
const tableColumns = (db, table) => { try { return new Set(db.prepare(`select name from pragma_table_info('${table}')`).all().map(row => row.name)); } catch { return new Set(); } };

// OpenCode keeps chats in SQLite. Newer versions (session_v2, session_message) record the instruction texts each chat
// loaded: instruction_state maps keys such as core/instructions to hashes of values in instruction_blob. The
// core/instructions value is a JSON array of { path, content }; setup 0.2.12 and later adds SimplySay as
// <OpenCode config folder>/simplysay.md, so that exact path, or SimplySay in any recorded text, means on. The older
// SimplySay plugin adds its text without a record, so while its file exists, or before setup's first install that is not
// "fresh" (the plugin may have come before it), a recorded chat without SimplySay is unknown.
// Child sessions (subagents) are left out; a fork is the same chat as its source, and its copied turns are counted once.
// Since version 2.4 an assistant step's content parts can live in session_part. Chats only in the older tables
// (session, message, part) record no instructions; synthetic and ignored text parts are not read.
export function readOpenCode({ file, Database, since, list, roots, windows, configHome , latest = Infinity }) {
  const out = newResult();
  if (!file || !existsSync(file)) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  const db = openStore(out, Database, file);
  if (!db) return out;
  try {
    const sessionCols = tableColumns(db, 'session_v2'), messageCols = tableColumns(db, 'session_message');
    const stateCols = tableColumns(db, 'instruction_state'), blobCols = tableColumns(db, 'instruction_blob');
    const v2 = ['id', 'parent_id', 'directory', 'time_created', 'time_updated'].every(col => sessionCols.has(col)) && ['id', 'session_id', 'type', 'seq', 'time_created', 'data'].every(col => messageCols.has(col));
    const oldCols = [tableColumns(db, 'session'), tableColumns(db, 'message'), tableColumns(db, 'part')];
    const v1 = ['id', 'parent_id', 'directory', 'time_created', 'time_updated'].every(col => oldCols[0].has(col)) &&
      ['id', 'session_id', 'time_created', 'data'].every(col => oldCols[1].has(col)) && ['message_id', 'data'].every(col => oldCols[2].has(col));
    if (!v2 && !v1) { out.problem = 'unknown format'; return out; }
    out.found = true;
    const target = join(configHome, 'opencode', 'simplysay.md');
    const plugin = existsSync(join(configHome, 'opencode', 'plugins', 'simplysay.js'));
    // Setup's first recorded install that is not "fresh" may follow an older setup's plugin, which left no record and
    // no times. So before that install a recorded chat without SimplySay is unknown, not "without", even after another
    // chat recorded SimplySay (from a project file, say): the plugin may have added it to every chat.
    const first = windows?.periods?.[0];
    const pluginBefore = first && !windows.fresh ? first.from : -Infinity;
    const mayMiss = at => plugin || !(at >= pluginBefore);
    const states = new Map(); // session id -> SimplySay recorded (true or false)
    if (v2 && ['session_id', 'initial_values', 'current_values'].every(col => stateCols.has(col)) && ['hash', 'value'].every(col => blobCols.has(col))) {
      const blob = db.prepare('select value from instruction_blob where hash = ?');
      const evidence = new Map();
      const shows = hash => { // true, false, or null when the hash has no row
        if (!evidence.has(hash)) {
          const value = blob.get(hash)?.value;
          if (value == null) { evidence.set(hash, null); return null; }
          let items;
          try { items = JSON.parse(String(value)); } catch { items = null; }
          evidence.set(hash, Array.isArray(items) ? items.some(item => samePath(item?.path, target) || holdsSimplySay(item?.content, list)) : holdsSimplySay(String(value ?? ''), list));
        }
        return evidence.get(hash);
      };
      for (const row of db.prepare('select session_id, initial_values, current_values from instruction_state').iterate()) {
        let hashes = [];
        try { hashes = [...Object.values(JSON.parse(row.initial_values) ?? {}), ...Object.values(JSON.parse(row.current_values) ?? {})]; } catch { continue; }
        const found = hashes.filter(hash => typeof hash === 'string').map(shows);
        // A missing text may have held SimplySay, so it shows "on" only, never "off".
        if (found.includes(true)) states.set(row.session_id, true);
        else if (!found.includes(null)) states.set(row.session_id, false);
      }
    }
    const candidates = [];
    const seen = new Set();
    if (v2) {
      const forkOf = sessionCols.has('fork_session_id');
      const modelCol = sessionCols.has('model');
      const sessions = db.prepare(`select id, parent_id, directory, time_created, time_updated${forkOf ? ', fork_session_id' : ''}${modelCol ? ", json_extract(case when json_valid(model) then model end, '$.id') model" : ''} from session_v2`).all();
      // The session's model is the model of every reply unless the chat recorded a model switch (checked on one real
      // store: no session without a switch had a reply from another model). Then the model is unknown here.
      const switched = new Set(modelCol ? db.prepare("select distinct session_id from session_message where type = 'model-switched'").all().map(row => row.session_id) : []);
      const rootOf = new Map(sessions.map(row => [row.id, row.fork_session_id ?? null]));
      const root = id => { const visited = new Set(); while (rootOf.get(id) && !visited.has(id)) { visited.add(id); id = rootOf.get(id); } return id; };
      const parts = ['message_id', 'ordinal', 'type', 'data'].every(col => tableColumns(db, 'session_part').has(col));
      const inline = kind => kind === 'text'
        ? `(select group_concat(json_extract(c.value, '$.text'), char(10)) from json_each(m.data, '$.content') c where json_extract(c.value, '$.type') = 'text')`
        : `(select count(*) from json_each(m.data, '$.content') c where json_extract(c.value, '$.type') = 'tool')`;
      const stored = kind => kind === 'text'
        ? `(select group_concat(t, char(10)) from (select json_extract(p.data, '$.text') t from session_part p where p.message_id = m.id and p.type = 'text' order by p.ordinal))`
        : `(select count(*) from session_part p where p.message_id = m.id and p.type = 'tool')`;
      const either = kind => parts ? `case when exists (select 1 from session_part p where p.message_id = m.id) then ${stored(kind)} else ${inline(kind)} end` : inline(kind);
      const rows = db.prepare(`select m.id, m.type, m.seq, m.time_created at, case when m.type = 'user' then json_extract(m.data, '$.text') else ${either('text')} end txt,
        case when m.type = 'assistant' then ${either('tool')} end tools,
        json_extract(m.data, '$.model.id') model from session_message m where m.session_id = ? and m.type in ('user', 'assistant') order by m.seq`);
      // The user texts alone (small rows, by the session and type index): enough to tell a chat an agent started.
      const userTexts = db.prepare("select json_extract(data, '$.text') txt from session_message where session_id = ? and type = 'user' order by seq");
      for (const session of sessions) {
        seen.add(session.id);
        if (session.parent_id || !(session.time_updated >= since)) continue;
        if (session.directory && insideAny(session.directory, roots)) { candidates.push({ automated: true }); continue; }
        candidates.push({ session: `opencode:${root(session.id)}`, source: `opencode:${session.id}`, client: 'v2', at: session.time_created, end: session.time_updated, cwd: session.directory, recorded: states.get(session.id), mayMiss: mayMiss(session.time_created),
          ...(typeof session.model === 'string' && session.model && !switched.has(session.id) && !session.fork_session_id ? { models: [session.model] } : {}), recordedSure: session.time_created < OPENCODE_PLUGIN_FIRST,
          startedByAgent: () => startedByAgent((function* () { for (const row of userTexts.iterate(session.id)) yield row.txt; })()),
          events: () => {
            const events = [];
            // A chat started before any SimplySay plugin could exist and resumed after: its later prompts are unknown.
            const cut = states.get(session.id) !== true && session.time_created < OPENCODE_PLUGIN_FIRST ? OPENCODE_PLUGIN_FIRST : Infinity;
            for (const row of rows.iterate(session.id)) {
              if (row.type === 'user' && row.at >= cut) { out.notSplit = true; break; }
              if (row.type === 'user') events.push(prompt(String(row.txt ?? ''), row.at));
              else {
                if (row.model) events.push({ k: 'model', model: row.model });
                if (row.tools) events.push({ k: 'tool', count: row.tools });
                events.push({ k: 'reply', id: row.id, words: row.txt ? wordsOf(row.txt) : null });
              }
            }
            return events;
          } });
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
        if (session.directory && insideAny(session.directory, roots)) { candidates.push({ automated: true }); continue; }
        candidates.push({ session: `opencode:${session.id}`, client: 'v1', at: session.time_created, end: session.time_updated, cwd: session.directory, recorded: undefined,
          events: () => {
            const events = [];
            for (const row of rows.iterate(session.id)) {
              if (row.role === 'user') events.push(prompt(String(row.txt ?? ''), row.at));
              else if (row.role === 'assistant') {
                if (row.model) events.push({ k: 'model', model: row.model });
                if (row.tools) events.push({ k: 'tool', count: row.tools });
                events.push({ k: 'reply', id: row.id, words: row.txt ? wordsOf(row.txt) : null });
              }
            }
            return events;
          } });
      }
    }
    settle(out, candidates, windows, latest, { onlyCompared: true });
  } catch (error) { debug(file, error); out.problem = dbProblem(error); } finally { db.close(); }
  return out;
}

// Gemini CLI keeps one file per chat in <GEMINI_CLI_HOME or home>/.gemini/tmp/<project>/chats (.cache/.gemini under the
// macOS sandbox): session-*.json (before version 0.39) or session-*.jsonl. A .jsonl file has a metadata line, message
// lines (a message written again with the same id replaces it in place), "$set" updates (an old "$set.messages" holds
// the whole chat), "$rewindTo" cuts (that message and all after it go), and "$patch" edits (since 0.64). This follows
// Gemini CLI's own loader. A subagent's chat sits in a folder named after its parent and has kind "subagent".
// The global GEMINI.md, where setup adds SimplySay, goes into the system prompt, which is never recorded, so Gemini CLI
// chats split only by install times.
function parseGemini(file) {
  try {
    const text = readText(file);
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
export function readGemini({ home, since, roots, windows , latest = Infinity }) {
  const out = newResult();
  const chats = new Map(); // one copy per chat id: the copy with the most messages
  for (const base of [join(home, '.gemini'), join(home, '.cache', '.gemini')]) {
    const named = readJson(join(base, 'projects.json'))?.projects ?? {};
    const folderOf = new Map(Object.entries(named).map(([folder, short]) => [short, folder]));
    for (const project of subfolders(join(base, 'tmp'))) {
      const folder = join(project, 'chats');
      let files;
      try { files = readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile() && /^session-.*\.jsonl?$/.test(entry.name)).map(entry => join(folder, entry.name)); } catch { continue; }
      if (files.length) out.found = true;
      for (const file of files) {
        if (!(fileTime(file).mtime >= since)) continue;
        const chat = parseGemini(file);
        if (!chat) { out.skipped++; continue; }
        if (chat.kind === 'subagent') continue;
        const cwd = folderOf.get(basename(project)) ?? (Array.isArray(chat.directories) ? chat.directories[0] : null) ?? null;
        const known = chats.get(chat.sessionId);
        if (!known || chat.messages.length > known.chat.messages.length) chats.set(chat.sessionId, { chat, cwd });
      }
    }
  }
  const candidates = [...chats].map(([id, { chat, cwd }]) => cwd && insideAny(cwd, roots) ? { automated: true } : {
    session: `gemini:${id}`, at: Date.parse(chat.startTime ?? chat.messages[0]?.timestamp), cwd, recorded: undefined,
    events: () => {
      const events = [];
      for (const message of chat.messages) {
        if (message?.type === 'user') {
          // Tool results come back as user messages with a functionResponse part.
          // They are the agent's own work in the same turn, so the turn stays open and the reply after them still counts.
          if (Array.isArray(message.content) && message.content.some(part => part?.functionResponse)) continue;
          const text = partsText(message.displayContent ?? message.content);
          // Gemini CLI's own filter: commands (/ and ?) and injected context are not the person's prompts.
          if (/^\s*([/?]|<session_context>|<hook_context>)/.test(text)) { events.push({ k: 'end' }); continue; }
          events.push(prompt(text, Date.parse(message.timestamp)));
        } else if (message?.type === 'gemini') {
          if (typeof message.model === 'string') events.push({ k: 'model', model: message.model });
          if (Array.isArray(message.toolCalls) && message.toolCalls.length) events.push({ k: 'tool', count: message.toolCalls.length });
          events.push({ k: 'reply', id: message.id, words: wordsOf(partsText(message.content)) });
        }
      }
      return events;
    } });
  return settle(out, candidates, windows, latest);
}

// Copilot CLI keeps each chat in <COPILOT_HOME or ~/.copilot>/session-state/<id>/events.jsonl: one event a line,
// { type, data, id, timestamp }. session.start has the start time, the model ("auto" until session.auto_mode_resolved
// names it) and the folder. system.message holds the system prompt with the personal and repository instructions; the
// exact file setup writes (<COPILOT_HOME>/instructions/simplysay.instructions.md) or SimplySay's text there means on.
// user.message data.content is the typed prompt (transformedContent adds hook text); assistant.message has content,
// toolRequests and model. Messages with parentToolCallId belong to a subagent. A message id seen before is a copy.
export function readCopilot({ home, since, list, roots, windows , latest = Infinity }) {
  const out = newResult();
  const target = join(home, 'instructions', 'simplysay.instructions.md');
  const candidates = [];
  for (const folder of subfolders(join(home, 'session-state'))) {
    const file = join(folder, 'events.jsonl');
    if (!existsSync(file)) continue;
    out.found = true;
    if (!(fileTime(file).mtime >= since)) continue;
    let text;
    try { text = readText(file); } catch (error) { debug(file, error); out.skipped++; continue; }
    let start, cwd, recorded, sessionId = basename(folder), known = false;
    const events = [];
    const seen = new Set();
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      const data = event?.data ?? {};
      if (event?.type === 'session.start') {
        known = true;
        start = Date.parse(data.startTime ?? event.timestamp);
        cwd = data.context?.cwd;
        if (typeof data.sessionId === 'string') sessionId = data.sessionId;
        if (typeof data.selectedModel === 'string' && data.selectedModel !== 'auto') events.push({ k: 'model', model: data.selectedModel });
      } else if (event?.type === 'session.auto_mode_resolved' && typeof data.chosenModel === 'string') events.push({ k: 'model', model: data.chosenModel });
      else if (event?.type === 'system.message' && typeof data.content === 'string') {
        recorded = recorded === true || holdsSimplySay(data.content, list) || mentionsPath(data.content, target);
      } else if (event?.type === 'user.message' && typeof data.content === 'string' && !data.parentToolCallId) {
        const id = `u:${data.messageId ?? event.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        events.push(prompt(data.content, Date.parse(event.timestamp)));
      } else if (event?.type === 'assistant.message' && !data.parentToolCallId) {
        const id = `a:${data.messageId ?? event.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        if (typeof data.model === 'string') events.push({ k: 'model', model: data.model });
        if (Array.isArray(data.toolRequests) && data.toolRequests.length) events.push({ k: 'tool', count: data.toolRequests.length });
        events.push({ k: 'reply', id, words: typeof data.content === 'string' ? wordsOf(data.content) : null });
      }
    }
    if (!known) { out.skipped++; continue; }
    // VS Code's agent host writes sessions here too; they are another client than the Copilot CLI.
    let host = '';
    try { host = readText(join(folder, 'workspace.yaml')).match(/^client_name:\s*["']?([\w.-]+)/m)?.[1] ?? ''; } catch { /* no workspace file: the CLI */ }
    candidates.push(cwd && insideAny(cwd, roots) ? { automated: true } : { session: `copilot:${sessionId}`, client: host === 'vscode-agent-host' ? 'vscode' : 'cli', at: start, cwd, recorded, events });
  }
  return settle(out, candidates, windows, latest);
}

// The Cursor CLI (cursor-agent) keeps each chat in ~/.cursor/chats/<folder hash>/<chat id>/store.db (ACP chats in
// ~/.cursor/acp-sessions/<id>/store.db), with meta.json beside it (createdAtMs, updatedAtMs, cwd). Undocumented; this
// follows the files as found. store.db has meta (key "0": hex of JSON with agentId, latestRootBlobId, createdAt and, for
// a subagent, subagentInfo) and blobs (id, data). The root blob is protobuf: its repeated field 1 lists the ids of the
// chat's message blobs in order. A message blob is JSON { role, content }. The rules come in a context message (no
// <user_query>) inside <rules>; only SimplySay inside <rules> counts. A prompt is the text inside <user_query>. Messages
// carry no times or model. Whether the SimplySay Cursor plugin's rules appear in <rules> is not known, so while that
// plugin exists, a recorded chat without SimplySay is unknown. The CLI and the IDE (below) count as "Cursor".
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
// SimplySay in the rules of a chat's context messages (user messages without <user_query>), or undefined when none has rules.
function cursorRules(messages, list) {
  let recorded;
  for (const message of messages) {
    if (message?.role !== 'user') continue;
    const text = cursorText(message.content);
    if (/<user_query>/.test(text)) continue;
    for (const [, rules] of text.matchAll(/<rules>([\s\S]*?)<\/rules>/g)) recorded = recorded === true || holdsSimplySay(rules, list);
  }
  return recorded;
}
function cursorEvents(messages, start) {
  const events = [];
  let n = 0;
  const seen = new Set();
  for (const message of messages) {
    if (seen.has(message.id)) continue; // the same blob listed twice is one message
    seen.add(message.id);
    if (message.role === 'user') {
      const text = cursorText(message.content);
      const query = text.match(/<user_query>([\s\S]*?)<\/user_query>/);
      if (!query) { if (/^\s*</.test(text)) continue; events.push(prompt(text.trim(), start + n++)); continue; } // context only: rules, user info
      events.push(prompt(query[1].trim(), start + n++));
    } else if (message.role === 'assistant') {
      const tools = Array.isArray(message.content) ? message.content.filter(part => part?.type === 'tool-call').length : 0;
      if (tools) events.push({ k: 'tool', count: tools });
      events.push({ k: 'reply', id: message.id, words: wordsOf(cursorText(message.content)) });
    }
  }
  return events;
}
export function readCursorCli({ home, Database, since, list, roots, windows , latest = Infinity }) {
  const out = newResult();
  const stores = [];
  for (const [base, depth] of [[join(home, '.cursor', 'chats'), 2], [join(home, '.cursor', 'acp-sessions'), 1]]) {
    let level = [base];
    for (let d = 0; d < depth; d++) level = level.flatMap(subfolders);
    for (const folder of level) if (existsSync(join(folder, 'store.db'))) stores.push(folder);
  }
  if (!stores.length) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  out.found = true;
  const mayMiss = existsSync(join(home, '.cursor', 'plugins', 'local', 'simplysay'));
  const chats = new Map(); // one copy per chat id: the copy with the most messages
  for (const folder of stores) {
    const info = readJson(join(folder, 'meta.json')) ?? {};
    const updated = Number.isFinite(info.updatedAtMs) ? info.updatedAtMs : fileTime(join(folder, 'store.db')).mtime;
    if (!(updated >= since)) continue;
    let db;
    try { db = openSqlite(Database, join(folder, 'store.db')); } catch (error) { debug(folder, error); out.skipped++; continue; } // one chat's store
    if (!db.liveWal && walPending(join(folder, 'store.db'))) out.walUnread = true;
    try {
      const meta = JSON.parse(Buffer.from(String(db.prepare("select value from meta where key = '0'").get()?.value ?? ''), 'hex').toString('utf8'));
      if (meta?.subagentInfo) continue;
      const blob = db.prepare('select data from blobs where id = ?');
      const rootBlob = blob.get(String(meta?.latestRootBlobId ?? ''))?.data;
      const ids = rootBlob ? protobufIds(new Uint8Array(rootBlob)) : null;
      if (!ids) { out.skipped++; continue; }
      const messages = ids.map(id => { try { return { ...JSON.parse(Buffer.from(blob.get(id)?.data ?? []).toString('utf8')), id }; } catch { return null; } }).filter(Boolean);
      const id = meta.agentId ?? basename(folder);
      if (!chats.has(id) || messages.length > chats.get(id).messages.length) chats.set(id, { messages, cwd: info.cwd ?? null, at: Number.isFinite(info.createdAtMs) ? info.createdAtMs : Number(meta.createdAt), end: updated });
    } catch (error) { debug(folder, error); out.skipped++; } finally { db.close(); }
  }
  const candidates = [...chats].map(([id, chat]) => chat.cwd && insideAny(chat.cwd, roots) ? { automated: true }
    : { session: `cursor:${id}`, client: 'cli', at: chat.at, end: chat.end, cwd: chat.cwd, recorded: cursorRules(chat.messages, list), mayMiss, events: () => cursorEvents(chat.messages, chat.at) });
  return settle(out, candidates, windows, latest);
}

// The Cursor IDE keeps chats in <Cursor user folder>/globalStorage/state.vscdb, table cursorDiskKV. Undocumented; this
// follows the store as found. composerData:<id> is one chat: createdAt (ms), fullConversationHeadersOnly (its bubbles in
// order), subagentComposerIds and subComposerIds (child chats, left out), createdFromBackgroundAgent (automated), and
// conversationState: "~" and base64 of the same protobuf list as the Cursor CLI root, pointing to agentKv:blob:<id>
// messages in the CLI's JSON form, so the rules are read the same way. bubbleId:<chat>:<bubble> holds the visible turns:
// type 1 is the person (text, modelInfo.modelName, workspaceUris), type 2 the agent (text; toolFormerData marks a tool
// call), createdAt an ISO time. Only key ranges are read: a full scan of a large store takes seconds.
export function readCursorIde({ file, Database, since, list, roots, windows, mayMiss , latest = Infinity }) {
  const out = newResult();
  if (!file || !existsSync(file)) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  const db = openStore(out, Database, file);
  if (!db) return out;
  try {
    const cols = tableColumns(db, 'cursorDiskKV');
    if (!cols.has('key') || !cols.has('value')) { out.problem = 'unknown format'; return out; }
    const text = value => value == null ? '' : typeof value === 'string' ? value : Buffer.from(value).toString('utf8');
    const parse = value => { try { return JSON.parse(text(value)); } catch { return null; } };
    // A row with no value is a deleted chat: skipped quietly, not counted as unreadable.
    const rows = db.prepare("select value from cursorDiskKV where key >= 'composerData:' and key < 'composerData;' and value is not null").all().map(row => parse(row.value));
    const composers = rows.filter(chat => typeof chat?.composerId === 'string');
    out.skipped += rows.length - composers.length; // a row that is not a chat of the known shape
    if (!composers.length) return out;
    out.found = true;
    const idList = value => Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
    const children = new Set(composers.flatMap(chat => [...idList(chat.subagentComposerIds), ...idList(chat.subComposerIds)]));
    const blob = db.prepare('select value from cursorDiskKV where key = ?');
    const bubbles = db.prepare('select key, value from cursorDiskKV where key >= ? and key < ?');
    const candidates = [];
    for (const chat of composers) try {
      if (children.has(chat.composerId) || chat.isBestOfNSubcomposer) continue;
      const headers = Array.isArray(chat.fullConversationHeadersOnly) ? chat.fullConversationHeadersOnly : [];
      if (!headers.length || !(Number(chat.lastUpdatedAt ?? chat.createdAt) >= since)) continue;
      if (chat.createdFromBackgroundAgent) { candidates.push({ automated: true }); continue; }
      const state = typeof chat.conversationState === 'string' ? protobufIds(new Uint8Array(Buffer.from(chat.conversationState.replace(/^~/, ''), 'base64'))) : null;
      const recorded = cursorRules((state ?? []).map(id => parse(blob.get(`agentKv:blob:${id}`)?.value)).filter(Boolean), list);
      const prefix = `bubbleId:${chat.composerId}:`;
      const byId = new Map(bubbles.all(prefix, `bubbleId:${chat.composerId};`).map(row => [row.key.slice(prefix.length), parse(row.value)]));
      const firstUser = headers.map(header => byId.get(header?.bubbleId)).find(bubble => bubble?.type === 1);
      const cwd = fileFolder(firstUser?.workspaceUris?.[0]);
      if (cwd && insideAny(cwd, roots)) { candidates.push({ automated: true }); continue; }
      candidates.push({ session: `cursor:${chat.composerId}`, client: 'ide', at: Number(chat.createdAt), end: Number(chat.lastUpdatedAt), cwd, recorded, mayMiss,
        events: () => {
          const events = [];
          const seen = new Set();
          for (const header of headers) {
            const bubble = byId.get(header?.bubbleId);
            if (!bubble || bubble.isSimulatedMsg || seen.has(header.bubbleId)) continue;
            seen.add(header.bubbleId);
            if (bubble.type === 1) {
              if (typeof bubble.modelInfo?.modelName === 'string') events.push({ k: 'model', model: bubble.modelInfo.modelName });
              events.push(prompt(String(bubble.text ?? ''), Date.parse(bubble.createdAt) || Number(chat.createdAt)));
            } else if (bubble.type === 2) {
              if (bubble.toolFormerData) events.push({ k: 'tool', count: 1 });
              else if (typeof bubble.text === 'string' && bubble.text.trim()) events.push({ k: 'reply', id: header.bubbleId, words: wordsOf(bubble.text) });
            }
          }
          return events;
        } });
    } catch (error) { debug(`${file} ${chat.composerId}`, error); out.skipped++; } // one chat of another shape
    settle(out, candidates, windows, latest);
  } catch (error) { debug(file, error); out.problem = dbProblem(error); } finally { db.close(); }
  return out;
}
// Where VS Code-based editors keep their user folder on Windows, macOS and Linux.
const editorUserFolders = (home, env, name) => [
  join(env.APPDATA || join(home, 'AppData', 'Roaming'), name, 'User'),
  join(home, 'Library', 'Application Support', name, 'User'),
  join(env.XDG_CONFIG_HOME || join(home, '.config'), name, 'User'),
  // A portable VS Code (or VSCodium) keeps its data beside the program, named by VSCODE_PORTABLE.
  ...(env.VSCODE_PORTABLE && ['Code', 'Code - Insiders', 'VSCodium'].includes(name) ? [join(env.VSCODE_PORTABLE, 'user-data', 'User')] : []),
];

// Grok Build keeps each chat in <GROK_HOME or ~/.grok>/sessions/<URL-encoded folder>/<id>/ (a long folder name is a
// slug plus a hash, with the real path in .cwd). summary.json has created_at and parent_session_id (a fork or restore);
// system_prompt.txt is the rendered system prompt, which includes the rule files ($GROK_HOME/rules, where setup adds
// SimplySay), so it is recorded evidence. updates.jsonl is the conversation, read the way Grok's own session search
// reads it: each line is { method, params } or bare params; params.update.sessionUpdate is user_message_chunk (one
// prompt can come in several chunks: a new _meta.promptIndex, or a chunk after other updates, starts a new prompt;
// _meta.hostTurn or content._meta.bashCommand is not the person and ends the open turn), agent_message_chunk (visible
// text), tool_call, or others. A "_x.ai/session/update" line with rewind_marker drops every prompt from
// target_prompt_index on. Lines have no times and no model (summary.json has only the latest model), so turns take the
// chat's start time and the model is unknown. Child sessions listed in a chat's subagents/ folder are left out.
function grokEvents(lines, id, start) {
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
      items.length = Math.min(items.length, starts[update.target_prompt_index] ?? items.length);
      starts.length = Math.min(starts.length, update.target_prompt_index);
      afterOther = true;
      continue;
    }
    if (!xai && tag === 'user_message_chunk') {
      if (update._meta?.hostTurn || update.content?._meta?.bashCommand) { items.push({ kind: 'host' }); afterOther = true; continue; }
      const index = update._meta?.promptIndex;
      const opens = index != null ? index !== lastIndex || afterOther : afterOther;
      lastIndex = index;
      afterOther = false;
      if (opens) starts.push(items.length);
      items.push({ kind: 'user', opens, text: update.content?.type === 'text' ? String(update.content.text ?? '') : '' });
      continue;
    }
    afterOther = true;
    if (xai) continue;
    if (tag === 'agent_message_chunk') items.push({ kind: 'text', text: update.content?.type === 'text' ? String(update.content.text ?? '') : '' });
    else if (tag === 'tool_call') items.push({ kind: 'tool' });
    else items.push({ kind: 'other' });
  }
  const events = [];
  let n = 0, reply = '', replies = 0, open = null;
  const flushReply = () => { if (reply.trim()) events.push({ k: 'reply', id: `${id}:${replies++}`, words: wordsOf(reply) }); reply = ''; };
  const flushPrompt = () => { if (open !== null) { events.push(open.trim() ? prompt(open, start + n++) : { k: 'end' }); open = null; } };
  for (const item of items) {
    if (item.kind === 'user') { flushReply(); if (item.opens) { flushPrompt(); open = ''; } if (open !== null) open += item.text; continue; }
    flushPrompt();
    if (item.kind === 'text') reply += item.text;
    else { flushReply(); if (item.kind === 'tool') events.push({ k: 'tool', count: 1 }); else if (item.kind === 'host') events.push({ k: 'end' }); }
  }
  flushPrompt();
  flushReply();
  return events;
}
// A fork or restore starts with a copy of its parent's turns. Lines have no times, so the copy cannot be matched by time:
// the prompts it shares with the parent from the start, in order and with the same text, are dropped with their replies.
export function withoutCopiedStart(events, parentEvents) {
  const parentSigs = parentEvents.filter(event => event.k === 'prompt').map(event => event.sig);
  let shared = 0, cut = events.length;
  for (let i = 0; i < events.length; i++) {
    if (events[i].k !== 'prompt') continue;
    if (shared < parentSigs.length && events[i].sig === parentSigs[shared]) { shared++; continue; }
    cut = i;
    break;
  }
  if (!shared) return events;
  return events.slice(cut);
}
export function readGrok({ home, since, list, roots, windows , latest = Infinity }) {
  const out = newResult();
  const sessions = subfolders(join(home, 'sessions')).flatMap(group => subfolders(group).map(folder => ({ group, folder })));
  const children = new Set(sessions.flatMap(({ folder }) => subfolders(join(folder, 'subagents')).map(child => basename(child))));
  const parentOf = new Map();
  const found = [];
  for (const { group, folder } of sessions) {
    const updates = join(folder, 'updates.jsonl');
    if (!existsSync(updates)) continue;
    out.found = true;
    const summary = readJson(join(folder, 'summary.json')) ?? {};
    if (typeof summary.parent_session_id === 'string') parentOf.set(basename(folder), summary.parent_session_id);
    found.push({ group, folder, id: basename(folder), updates, summary });
  }
  const root = id => { const visited = new Set(); while (parentOf.get(id) && !visited.has(id)) { visited.add(id); id = parentOf.get(id); } return id; };
  const byId = new Map(found.map(chat => [chat.id, chat]));
  const candidates = [];
  for (const { group, folder, id, updates, summary } of found) {
    if (children.has(id) || !(fileTime(updates).mtime >= since)) continue;
    let cwd = null;
    try { cwd = existsSync(join(group, '.cwd')) ? readText(join(group, '.cwd')).trim() : decodeURIComponent(basename(group)); } catch {}
    if (cwd && insideAny(cwd, roots)) { candidates.push({ automated: true }); continue; }
    let system;
    try { system = readText(join(folder, 'system_prompt.txt')); } catch { /* not recorded: install times decide */ }
    const start = Date.parse(summary.created_at);
    candidates.push({ session: `grok:${root(id)}`, source: `grok:${id}`, at: start, end: fileTime(updates).mtime, cwd, recorded: system === undefined ? undefined : holdsSimplySay(system, list),
      events: () => {
        const events = grokEvents(readText(updates).split('\n'), id, start);
        const parent = byId.get(parentOf.get(id));
        if (!parent || parent.id === id) return events;
        let parentEvents = [];
        try { parentEvents = grokEvents(readText(parent.updates).split('\n'), parent.id, 0); } catch (error) { debug(parent.updates, error); }
        return withoutCopiedStart(events, parentEvents);
      } });
  }
  return settle(out, candidates, windows, latest);
}

// Antigravity keeps chats in ~/.gemini/antigravity, antigravity-cli and antigravity-ide (and a backup copy). The
// conversation files are encrypted (.pb) or undocumented protobuf in SQLite (.db); the readable copy is
// brain/<id>/.system_generated/logs/transcript_full.jsonl: { type, source, created_at, content, tool_calls }.
// A prompt is type USER_INPUT, the text inside <USER_REQUEST>; replies are PLANNER_RESPONSE content; tool_calls are tool
// calls. The same chat id in several folders is read once, from the copy changed last. The applied rules (GEMINI.md,
// where setup adds SimplySay) are not in the transcript and no model is recorded, so chats split only by install times.
export function readAntigravity({ home, since, windows , latest = Infinity }) {
  const out = newResult();
  const newest = new Map();
  for (const name of ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-backup']) {
    for (const folder of subfolders(join(home, '.gemini', name, 'brain'))) {
      const file = join(folder, '.system_generated', 'logs', 'transcript_full.jsonl');
      const time = fileTime(file);
      if (!time.size) continue;
      out.found = true;
      if (!(time.mtime >= since)) continue;
      const known = newest.get(basename(folder));
      // Copies changed inside the period count; of those, the longest copy holds the most of the chat.
      if (!known || time.size > known.size) newest.set(basename(folder), { file, ...time });
    }
  }
  const candidates = [];
  for (const [id, { file }] of newest) {
    let rows;
    try { rows = readText(file).split('\n').filter(line => line.trim()).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean); } catch (error) { debug(file, error); out.skipped++; continue; }
    const first = rows.find(row => row.type === 'USER_INPUT');
    candidates.push({ session: `antigravity:${id}`, at: Date.parse(first?.created_at ?? rows[0]?.created_at), end: maxOf(rows.map(row => Date.parse(row?.created_at))), recorded: undefined,
      events: () => {
        const events = [];
        for (const row of rows) {
          if (row.type === 'USER_INPUT') {
            const text = String(row.content ?? '');
            const request = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
            events.push(prompt((request ? request[1] : text).trim(), Date.parse(row.created_at)));
          } else if (row.type === 'PLANNER_RESPONSE' && row.source === 'MODEL') {
            if (Array.isArray(row.tool_calls) && row.tool_calls.length) events.push({ k: 'tool', count: row.tool_calls.length });
            events.push({ k: 'reply', id: `${id}:${row.step_index}`, words: typeof row.content === 'string' ? wordsOf(row.content) : null });
          }
        }
        return events;
      } });
  }
  return settle(out, candidates, windows, latest);
}

// Cline 4 and later keeps each chat in <CLINE_SESSION_DATA_DIR, or CLINE_DATA_DIR/sessions, or CLINE_DIR/data/sessions,
// or ~/.cline/data/sessions>/<id>/<id>.messages.json (Cline's "messages.json contract", version 1 only): { version, agent
// (lead, subagent or teammate), messages[] (role, content blocks text, thinking, tool_use, tool_result; assistant ts and
// modelInfo.id), system_prompt (optional) }. Only "lead" chats are read. A prompt is a user message's text inside
// <user_input>, or plain text; a user message with a tool result, or with only tagged context, is not a prompt. Older Cline
// (before 4) kept <editor>/User/globalStorage/saoudrizwan.claude-dev/tasks/<id>/ui_messages.json: say "task" and
// "user_feedback" are the person, say "text" and "completion_result" the agent's visible text, "tool" and "command" tool
// calls. A chat in both is read once, from the newer file. Rule files are added when Cline sends a request, so the saved
// system prompt may not hold them: SimplySay there means on, but its absence proves nothing.
export function readCline({ sessionsDir, legacyDirs, since, list, windows , latest = Infinity }) {
  const out = newResult();
  const seen = new Set();
  const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n') : '';
  const candidates = [];
  for (const folder of subfolders(sessionsDir)) {
    const file = join(folder, `${basename(folder)}.messages.json`);
    if (!existsSync(file)) continue;
    out.found = true;
    seen.add(basename(folder));
    if (!(fileTime(file).mtime >= since)) continue;
    const chat = readJson(file);
    if (!chat || chat.version !== 1 || !Array.isArray(chat.messages)) { out.skipped++; continue; }
    if (chat.agent && chat.agent !== 'lead') continue;
    const times = chat.messages.map(message => Number(message?.ts)).filter(Number.isFinite);
    candidates.push({ session: `cline:${basename(folder)}`, client: 'v4', at: times[0] ?? fileTime(file).mtime, end: Math.max(times.at(-1) ?? -Infinity, fileTime(file).mtime),
      recorded: holdsSimplySay(chat.system_prompt, list) ? true : undefined, mayMiss: true,
      events: () => {
        const events = [];
        chat.messages.forEach((message, index) => {
          if (message?.role === 'user') {
            // Tool results and tagged context are what Cline sends back during the same turn: the turn stays open, so the
            // agent's final answer still counts for the person's prompt.
            if (Array.isArray(message.content) && message.content.some(block => block?.type === 'tool_result')) return;
            const text = textOf(message.content);
            const input = text.match(/<user_input\b[^>]*>([\s\S]*?)<\/user_input>/);
            if (!input && /^\s*</.test(text)) return;
            if (!(input ? input[1] : text).trim()) { events.push({ k: 'end' }); return; } // no text (an image only): ends the open turn
            const at = chat.messages.slice(index).map(next => Number(next?.ts)).find(Number.isFinite) ?? times.at(-1);
            events.push(prompt((input ? input[1] : text).trim(), at));
          } else if (message?.role === 'assistant') {
            if (typeof message.modelInfo?.id === 'string') events.push({ k: 'model', model: message.modelInfo.id });
            const tools = Array.isArray(message.content) ? message.content.filter(block => block?.type === 'tool_use').length : 0;
            if (tools) events.push({ k: 'tool', count: tools });
            events.push({ k: 'reply', id: message.id ?? `${basename(folder)}:${index}`, words: wordsOf(textOf(message.content)) });
          }
        });
        return events;
      } });
  }
  for (const tasks of legacyDirs) {
    for (const folder of subfolders(tasks)) {
      const file = join(folder, 'ui_messages.json');
      if (!existsSync(file) || seen.has(basename(folder))) continue;
      out.found = true;
      seen.add(basename(folder));
      if (!(fileTime(file).mtime >= since)) continue;
      const rows = readJson(file);
      if (!Array.isArray(rows)) { out.skipped++; continue; }
      candidates.push({ session: `cline:${basename(folder)}`, client: 'legacy', at: Number(rows[0]?.ts), end: Number(rows.at(-1)?.ts), recorded: undefined,
        events: () => {
          const events = [];
          rows.forEach((row, index) => {
            const kind = row?.type === 'say' ? row.say : row?.ask;
            if (row?.say === 'task' || row?.say === 'user_feedback') events.push(prompt(String(row.text ?? ''), Number(row.ts)));
            else if (row?.say === 'text' || row?.say === 'completion_result') {
              if (typeof row.modelInfo?.modelId === 'string') events.push({ k: 'model', model: row.modelInfo.modelId });
              events.push({ k: 'reply', id: `${basename(folder)}:${index}`, words: wordsOf(String(row.text ?? '')) });
            } else if (kind === 'tool' || kind === 'command') events.push({ k: 'tool', count: 1 });
          });
          return events;
        } });
    }
  }
  return settle(out, candidates, windows, latest);
}

// Kiro CLI keeps chats in <local data folder>/kiro-cli/data.sqlite3 (Windows %LOCALAPPDATA%, macOS ~/Library/Application
// Support, Linux XDG_DATA_HOME or ~/.local/share), as the Amazon Q Developer CLI it replaced does (its source:
// chat-cli/src/database and cli/chat/conversation.rs, message.rs): table conversations (key: the folder, value: JSON
// ConversationState). Only the latest chat of each folder is kept. history[] holds { user: { content: { Prompt: { prompt } }
// or { ToolUseResults } or { CancelledToolUses }, timestamp }, assistant: { Response: { message_id, content } } or
// { ToolUse: { message_id, content, tool_uses } } }; model is the chat's selected model. Steering files are not recorded,
// so chats split only by install times. Not checked on real data.
export function readKiro({ file, Database, since, roots, windows , latest = Infinity }) {
  const out = newResult();
  if (!file || !existsSync(file)) return out;
  if (!Database) { out.sqliteMissing = true; return out; }
  const db = openStore(out, Database, file);
  if (!db) return out;
  try {
    const cols = tableColumns(db, 'conversations');
    if (!cols.has('key') || !cols.has('value')) { out.problem = 'unknown format'; return out; }
    out.found = true;
    const candidates = [];
    for (const row of db.prepare('select key, value from conversations').all()) {
      let state;
      try { state = JSON.parse(String(row.value)); } catch { out.skipped++; continue; }
      const history = Array.isArray(state?.history) ? state.history : null;
      if (!history) { out.skipped++; continue; }
      const times = history.map(entry => Date.parse(entry?.user?.timestamp)).filter(Number.isFinite);
      if (!(maxOf(times) >= since)) continue;
      if (insideAny(String(row.key), roots)) { candidates.push({ automated: true }); continue; }
      candidates.push({ session: `kiro:${row.key}:${state.conversation_id ?? ''}`, at: times[0], end: maxOf(times), cwd: String(row.key), recorded: undefined,
        events: () => {
          const events = [];
          if (typeof state.model === 'string') events.push({ k: 'model', model: state.model });
          history.forEach((entry, index) => {
            const content = entry?.user?.content;
            if (typeof content?.Prompt?.prompt === 'string') events.push(prompt(content.Prompt.prompt, Date.parse(entry.user.timestamp)));
            const answer = entry?.assistant?.Response ?? entry?.assistant?.ToolUse;
            if (!answer) return;
            if (Array.isArray(answer.tool_uses) && answer.tool_uses.length) events.push({ k: 'tool', count: answer.tool_uses.length });
            events.push({ k: 'reply', id: answer.message_id ?? `${row.key}:${index}`, words: typeof answer.content === 'string' ? wordsOf(answer.content) : null });
          });
          return events;
        } });
    }
    settle(out, candidates, windows, latest);
  } catch (error) { debug(file, error); out.problem = dbProblem(error); } finally { db.close(); }
  return out;
}

// Every other agent, read in one call: in a worker thread during the run (see collect), or here as a fallback.
// Each agent's reader, by the name shown. One agent with two stores (a CLI and an editor) gives one result.
async function otherReaders(options) {
  const { home, env, since, list, roots, windows: windowEntries, paths, latest = Infinity } = options; // latest: a later time is left out
  const windows = new Map(windowEntries);
  const Database = paths.needsSqlite && !options.faults?.noSqlite ? await loadSqlite() : null;
  const join2 = (a, b) => ({ chats: [...a.chats, ...b.chats], notSplit: a.notSplit || b.notSplit, skipped: a.skipped + b.skipped, found: a.found || b.found,
    // A part that could not be read while the other part was: the agent still counts, and the result names the part.
    problem: [a, b].some(part => part.found && !part.problem) ? null : a.problem ?? b.problem,
    partProblem: [a, b].some(part => part.found && !part.problem) ? [a, b].filter(part => part.problem).map(part => part.part) : [], walUnread: a.walUnread || b.walUnread, sqliteMissing: a.sqliteMissing || b.sqliteMissing });
  return [
    ['OpenCode', () => readOpenCode({ file: paths.openCodeDb, Database, since, list, roots, windows: windows.get('opencode'), latest, configHome: paths.configHome })],
    ['Copilot', () => readCopilot({ home: env.COPILOT_HOME || join(home, '.copilot'), since, list, roots, windows: windows.get('copilot'), latest })],
    ['Cursor', () => {
      const cli = readCursorCli({ home, Database, since, list, roots, windows: windows.get('cursor'), latest });
      if (!paths.cursorIde) return cli;
      return join2({ ...cli, part: 'Cursor CLI' }, { part: 'Cursor IDE', ...readCursorIde({ file: paths.cursorIde, Database, since, list, roots, windows: windows.get('cursor'), latest, mayMiss: existsSync(join(home, '.cursor', 'plugins', 'local', 'simplysay')) }) });
    }],
    ['Grok', () => readGrok({ home: env.GROK_HOME || join(home, '.grok'), since, list, roots, windows: windows.get('grok'), latest })],
    ['Antigravity', () => readAntigravity({ home, since, windows: windows.get('antigravity'), latest })],
    ['Cline', () => readCline({ sessionsDir: paths.clineSessions, legacyDirs: paths.clineLegacy, since, list, windows: windows.get('cline'), latest })],
    ['Kiro', () => readKiro({ file: paths.kiroDb, Database, since, roots, windows: windows.get('kiro'), latest })],
    ['Gemini CLI', () => readGemini({ home: env.GEMINI_CLI_HOME || home, since, roots, windows: windows.get('gemini'), latest })],
  ];
}
// Every agent in this thread. An agent whose reader throws (a bug or input no guard expected) is named as not read.
export async function readOthers(options, only) {
  const out = {};
  for (const [name, read] of await otherReaders(options)) {
    if (only && !only.includes(name)) continue;
    try { out[name] = read(); } catch (error) { debug(name, error); out[name] = { ...newResult(), problem: 'unreadable data' }; }
  }
  return out;
}
// A worker reads one agent per message, so a slow agent holds up only its own thread.
const OTHERS_FLAG = 'simplysay-stats-others';
if (!isMainThread && workerData?.flag === OTHERS_FLAG) {
  if (workerData.options.faults?.others === 'crash') throw new Error('test fault: other agents thread crash');
  if (workerData.options.faults?.others === 'crash-one' && workerData.index === 0) { const until = Date.now() + 200; while (Date.now() < until) { /* the others start first */ } throw new Error('test fault: one other agents thread crash'); }
  const readers = otherReaders(workerData.options).then(list => new Map(list));
  parentPort.on('message', async ({ name }) => {
    let result;
    const slow = workerData.options.faults?.slow; // test fault: this agent takes this long
    if (slow?.name === name) { const until = Date.now() + slow.ms; while (Date.now() < until) { /* busy */ } }
    if (workerData.options.faults?.crashOn === name) process.exit(1); // test fault: reading this agent kills the thread
    try { result = (await readers).get(name)(); } catch (error) { debug(name, error); result = { ...newResult(), problem: 'unreadable data' }; }
    parentPort.postMessage({ name, result });
  });
  parentPort.postMessage({ ready: true }); // the thread runs: from now on, a crash is the agent's
}
// The other agents are read in up to 3 threads of their own, one agent at a time each, while the workers read Claude
// Code and Codex; the largest stores go first. wait() waits for every agent; a cap, counted from the start, guards only
// against a read that hangs: an agent not read by then "did not finish reading". A thread that stops while reading an
// agent is replaced, and that agent is tried once more in the new thread; if it stops the thread again, the agent is
// "unreadable data". Only when threads cannot run at all (one fails to start, or stops before it is ready) are the
// agents read here, in the main thread.
export const OTHERS_DEADLINE = 60000;
const OTHER_NAMES = ['OpenCode', 'Cursor', 'Gemini CLI', 'Copilot', 'Grok', 'Antigravity', 'Cline', 'Kiro'];
function readOthersAside(options, deadline = OTHERS_DEADLINE) {
  const end = Date.now() + deadline;
  const queue = [...OTHER_NAMES];
  const results = {}, here = [], workers = new Set();
  let finished = null, release = () => {}, broken = false, timer = null;
  const retried = new Set();
  let started = 0;
  const stop = late => { if (finished) return; finished = { late }; clearTimeout(timer); for (const worker of workers) worker.terminate().catch(() => {}); release(); };
  const settled = () => !queue.length && Object.keys(results).length + here.length === OTHER_NAMES.length;
  const start = () => {
    if (!queue.length || finished) return;
    let worker;
    try { worker = new Worker(new URL(import.meta.url), { workerData: { flag: OTHERS_FLAG, options, index: started++ } }); } catch (error) { debug('other agents threads', error); broken = true; here.push(...queue.splice(0)); return; }
    workers.add(worker);
    let current = null, ready = false;
    const next = () => { current = queue.shift() ?? null; if (current) worker.postMessage({ name: current }); else { workers.delete(worker); worker.terminate().catch(() => {}); } };
    const lost = error => {
      if (finished || !workers.has(worker)) return;
      debug(`other agents thread stopped${current ? ` while reading ${current}` : ''}`, error);
      workers.delete(worker);
      if (!ready) { broken = true; here.push(...queue.splice(0)); } // threads cannot run here
      else if (current && retried.has(current)) results[current] = { ...newResult(), problem: 'unreadable data' };
      else if (current) { retried.add(current); queue.unshift(current); }
      current = null;
      if (settled()) stop(false); else if (!broken) start(); // a new thread for the rest
    };
    worker.on('message', message => {
      if (finished) return; // after the cap, or once all are read
      if (message?.ready) { ready = true; next(); return; }
      results[message.name] = message.result;
      if (settled()) stop(false); else next();
    });
    worker.on('error', lost);
    worker.on('exit', code => lost(new Error(`exit ${code}`)));
  };
  for (let i = 0; i < 3; i++) start();
  if (settled()) stop(false);
  return {
    wait: async () => {
      if (!finished) await new Promise(resolve => { release = resolve; timer = setTimeout(() => stop(true), Math.max(0, end - Date.now())); timer.unref?.(); });
      if (broken) here.push(...queue.splice(0));
      if (here.length) Object.assign(results, await readOthers(options, here.filter(name => !results[name])));
      return { results, late: finished.late };
    },
  };
}

// budget: the most bytes of Claude Code files, and of Codex files, that are read, newest files first (Infinity: all).
export async function collect({ home = homedir(), env = process.env, days, now = Date.now(), markers, temp, othersDeadline = OTHERS_DEADLINE, faults, budget = Infinity } = {}) {
  // faults: test-only fault injection ({ worker: 'crash', others: 'crash' or 'crash-one', noSqlite, noZstd, slow: { name, ms }, crashOn, pause }).
  const roots = temp ?? tempRoots({ home });
  const since = days ? now - days * 864e5 : -Infinity;
  const list = (markers ?? [...releasedMarkers, packageMarker()]).filter(Boolean);
  const hasMark = text => list.some(marker => text.includes(marker));
  const claudeHome = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  // Every Claude Code profile with chats: CLAUDE_CONFIG_DIR or ~/.claude, and other ~/.claude* folders (a second account,
  // as T3 Code's ~/.claude_api).
  let homeNames = [];
  try { homeNames = readdirSync(home); } catch { /* no home folder */ }
  const claudeHomes = [...new Set([claudeHome, ...homeNames.filter(name => /^\.claude[\w.-]*$/.test(name)).map(name => join(home, name))])]
    .filter(folder => existsSync(join(folder, 'projects')));
  const codexHome = env.CODEX_HOME || join(home, '.codex');
  // Projects where a CLAUDE.md holds SimplySay now. Claude Code does not log that file.
  const holds = path => { try { return holdsSimplySay(readText(path), list); } catch { return false; } };
  // A global CLAUDE.md applies only to the chats of its own profile.
  const globals = new Map();
  const globalHeld = profile => { if (!globals.has(profile)) globals.set(profile, holds(join(profile, 'CLAUDE.md'))); return globals.get(profile); };
  const checked = new Map();
  const projectHidden = cwd => {
    if (typeof cwd !== 'string' || !cwd) return false;
    // Claude Code also loads CLAUDE.md files from every parent folder.
    if (!checked.has(cwd)) {
      const parent = dirname(cwd);
      checked.set(cwd, ['CLAUDE.md', 'CLAUDE.local.md', join('.claude', 'CLAUDE.md')].some(name => holds(join(cwd, name))) || (parent !== cwd && projectHidden(parent)));
    }
    return checked.get(cwd);
  };
  const hiddenIn = (cwd, profile = claudeHome) => globalHeld(profile) || (!!cwd && projectHidden(cwd)); // a global file applies to chats without a folder too

  // Other agents' stores, and what each needs.
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config');
  const dataHome = env.XDG_DATA_HOME || join(home, '.local', 'share');
  // OPENCODE_DB names another database: a file name in OpenCode's data folder, or a full path.
  const openCodeDb = env.OPENCODE_DB ? (isAbsolute(env.OPENCODE_DB) ? env.OPENCODE_DB : join(dataHome, 'opencode', env.OPENCODE_DB)) : join(dataHome, 'opencode', 'opencode.db');
  const cursorIde = editorUserFolders(home, env, 'Cursor').map(folder => join(folder, 'globalStorage', 'state.vscdb')).find(file => existsSync(file));
  // Kiro CLI keeps its database in the local data folder: Windows, macOS, then Linux.
  const kiroDb = [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'kiro-cli'), join(home, 'AppData', 'Local', 'kiro-cli'), join(home, 'Library', 'Application Support', 'kiro-cli'), join(dataHome, 'kiro-cli')]
    .filter(Boolean).map(folder => join(folder, 'data.sqlite3')).find(file => existsSync(file));
  const needsSqlite = [openCodeDb, cursorIde, kiroDb].some(file => file && existsSync(file)) || [join(home, '.cursor', 'chats'), join(home, '.cursor', 'acp-sessions')].some(folder => existsSync(folder));
  const windows = installWindows({ file: join(configHome, 'simplysay', 'setup.json'), list });
  const othersOptions = { home, env: { ...env }, since, latest: now + DAY, list, roots, windows: [...windows], faults, paths: { needsSqlite, openCodeDb, configHome, cursorIde, kiroDb,
    clineSessions: env.CLINE_SESSION_DATA_DIR || join(env.CLINE_DATA_DIR || join(env.CLINE_DIR || join(home, '.cline'), 'data'), 'sessions'),
    clineLegacy: [...new Set(['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf'].flatMap(name => editorUserFolders(home, env, name)))].map(folder => join(folder, 'globalStorage', 'saoudrizwan.claude-dev', 'tasks')) } };
  // Project instruction files the other agents load but do not record. An estimated chat in a folder (or under a folder)
  // whose file holds SimplySay may have had it on outside the receipt's times, so it is unknown.
  const projectChecked = new Map();
  const homeFlat = home.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  // A rule file, or a folder of rule files (two levels, links not followed, at most 200 files).
  const holdsIn = path => {
    let entries;
    try { entries = readdirSync(path, { withFileTypes: true }); } catch { return holds(path); }
    let files = 0;
    const scan = (folder, list, depth) => list.some(entry => {
      if (++files > 200) return false;
      const full = join(folder, entry.name);
      if (entry.isFile()) return holds(full);
      if (!entry.isDirectory() || depth > 0) return false;
      try { return scan(full, readdirSync(full, { withFileTypes: true }), depth + 1); } catch { return false; }
    });
    return scan(path, entries, 0);
  };
  const projectHolds = cwd => {
    if (typeof cwd !== 'string' || !cwd) return false;
    if (!projectChecked.has(cwd)) {
      const parent = dirname(cwd);
      // Rule folders in the home folder (or above it) are the agents' global settings (~/.kiro/steering is where setup
      // adds SimplySay for Kiro), which the receipt's times already cover, so only project folders below home count.
      const flat = cwd.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      const atOrAboveHome = homeFlat === flat || homeFlat.startsWith(flat + '/');
      projectChecked.set(cwd, ['AGENTS.md', 'AGENTS.override.md', 'GEMINI.md', 'CLAUDE.md', join('.github', 'copilot-instructions.md')].some(name => holds(join(cwd, name))) ||
        (!atOrAboveHome && ['.clinerules', join('.kiro', 'steering'), join('.cursor', 'rules'), join('.github', 'instructions')].some(name => holdsIn(join(cwd, name)))) || (parent !== cwd && projectHolds(parent)));
    }
    return projectChecked.get(cwd);
  };

  const claudeJobs = claudeHomes.flatMap(folder => walk(join(folder, 'projects')).map(file => ({ host: 'claude', file, profile: folder })));
  const claudeFiles = claudeJobs.map(job => job.file);
  const codexAll = [join(codexHome, 'sessions'), join(codexHome, 'archived_sessions')].flatMap(folder => walk(folder, true));
  // A compressed copy next to its plain file is read once, from the plain file.
  const plain = new Set(codexAll.filter(file => !isZst(file)));
  const compressed = codexAll.filter(file => isZst(file) && !plain.has(file.slice(0, -4)));
  const zstd = canReadZstd && !faults?.noZstd;
  const codexFiles = [...plain, ...(zstd ? compressed : [])];
  const zstSkipped = zstd ? 0 : compressed.length;
  const read = [...(claudeFiles.length ? ['Claude Code'] : []), ...(codexFiles.length ? ['Codex'] : [])];
  // Files are skipped by their modified time before they are opened.
  const dated = [...claudeJobs, ...codexFiles.map(file => ({ host: 'codex', file }))]
    .map(job => ({ ...job, ...fileTime(job.file), head: job.host === 'codex' && isZst(job.file) }))
    .filter(job => job.mtime >= since);
  // A very large history is read only up to the byte budget per agent, newest files first by their modified time, so a
  // run stays bounded on any machine. Older files are never opened; the result names the agent.
  const capped = [];
  const keep = new Set();
  for (const host of ['claude', 'codex']) {
    let total = 0;
    for (const job of dated.filter(job => job.host === host).sort((a, b) => b.mtime - a.mtime)) {
      total += job.size;
      if (total > budget) { if (!capped.includes(host)) capped.push(host); continue; }
      keep.add(job);
    }
  }
  const jobs = dated.filter(job => keep.has(job));
  lastRun.workers = 0;
  const pool = workerPool(list, roots, faults?.worker);
  let results;
  let build;
  let others = {};
  let othersLate = false;
  try {
    // Pass 1: every plain file in full, and only the start of each compressed Codex chat. That start shows a subagent,
    // a script, a chat another agent started, or SimplySay; such chats are done. A compressed chat without SimplySay
    // waits as "deferred".
    // The other agents are read here, while the workers read the Claude Code and Codex files.
    const aside = readOthersAside(othersOptions, othersDeadline);
    // While pass 1 runs, pass 2 starts early: once every plain file is read, their prompts with SimplySay give a guess
    // of the first one, and each compressed chat that waits ("deferred") and changed since 30 days before the guess is
    // read in full in the same queue. Pass 2 and 3 use such a result only for a file they ask for, so the guess changes
    // only the speed, never the result.
    const early = new Map(); // job index -> its full result, read before pass 2 or 3 asked
    const spec = [];
    let plainLeft = jobs.filter(job => !job.head).length, cutoff = null;
    const latest = now + DAY; // a later time is left out of the result, so it decides nothing here either
    const firstWith = turns => turns.reduce((low, turn) => turn.on && turn.at <= latest ? Math.min(low, turn.at) : low, Infinity);
    const partial = new Array(jobs.length);
    const ask = index => partial[index]?.deferred && jobs[index].mtime >= cutoff ? (spec.push(index), [{ ...jobs[index], head: false }]) : [];
    const pass1 = await pool.run(jobs, (index, result) => {
      partial[index] = result;
      if (cutoff !== null) return jobs[index].head ? ask(index) : [];
      if (jobs[index].head || --plainLeft > 0) return [];
      const seen = jobs.map((job, i) => partial[i] ?? { deferred: true, base: null, marked: false }); // a chat not read yet waits
      const guess = firstWith(replayAll(jobs, seen).turns);
      cutoff = Number.isFinite(guess) ? guess - WINDOW_DAYS * DAY : Infinity;
      return jobs.flatMap((job, i) => job.head ? ask(i) : []);
    });
    results = pass1.results;
    spec.forEach((index, k) => early.set(index, pass1.extra[k]));
    if (faults?.pause) await new Promise(resolve => setTimeout(resolve, faults.pause)); // test fault: Claude Code and Codex take this much longer
    ({ results: others, late: othersLate } = await aside.wait());
    build = () => replayAll(jobs, results);
    const deferred = () => jobs.map((job, index) => index).filter(index => results[index].deferred);
    const readFull = async indexes => {
      const missing = indexes.filter(index => !early.has(index));
      const { results: full } = await pool.run(missing.map(index => ({ ...jobs[index], head: false })));
      missing.forEach((index, i) => { results[index] = full[i]; });
      for (const index of indexes) if (early.has(index)) { results[index] = early.get(index); early.delete(index); }
    };
    // Pass 2: deferred chats whose last change is inside the baseline window (or later) can hold baseline prompts.
    // A file's modified time is at or after every row in it, so an older file holds only older prompts.
    // The "already changing" check uses only the Codex chats read for the result: reading older compressed chats for it
    // as well took about 5 s more on a large real history, with the same result.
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
        if (!needsOlder(build().turns, boundary, latest)) break;
        const batch = older.slice(next, next + Math.max(64, next)); // doubling: each check replays every chat
        next += batch.length;
        await readFull(batch);
      }
    }
  } finally { pool.close(); }

  function replayAll(jobs, results) {
    const turns = [];
    let automated = 0;
    let failed = 0;
    const failedBy = { claude: 0, codex: 0 };
    const seen = new Set(); // resumed Claude Code sessions copy old rows into a new file
    const openTurns = new Map(); // prompt id -> its turn, so a resumed copy can add new replies to it
    // A continued Codex thread carries no AGENTS.md message; it inherits it from its own thread's other files or its base thread.
    const threadFiles = new Map();
    for (const file of codexFiles) { const id = threadId(file); if (id) threadFiles.set(id, [...(threadFiles.get(id) ?? []), file]); }
    const extracted = new Map(jobs.map((job, index) => [job.file, results[index]]));
    const threadOn = new Map();
    const threadResults = new Map();
    const resultsOf = id => {
      if (!threadResults.has(id)) threadResults.set(id, (threadFiles.get(id) ?? []).map(file => extracted.get(file) ?? probeCodex(file, list, roots)));
      return threadResults.get(id);
    };
    // A file marks a continuation only when its AGENTS.md message with SimplySay came no later than the continuation
    // began (forkAt: the continuing file's session_meta time); without either time, the file start times decide alone.
    // A fork of a fork inherits through every base thread. Cycles count as not marked. Only other files that started no
    // later than the continuing file count (Codex names each file by its start time): the file itself, or a later file
    // of the same thread, that turned SimplySay on says nothing about the prompts before that. A file without a start
    // time in its name still counts.
    const markedThread = (id, before = null, self = null, forkAt = null) => {
      if (!id) return false;
      const key = `${id}|${before}|${self}|${forkAt}`;
      if (!threadOn.has(key)) {
        threadOn.set(key, false);
        const files = threadFiles.get(id) ?? [];
        const found = resultsOf(id).map((result, i) => [result, startedAt(files[i]), files[i]]).filter(([, start, file]) => file !== self && (before === null || start === null || start <= before));
        threadOn.set(key, found.some(([result]) => result.marked && !(Number.isFinite(forkAt) && Number.isFinite(result.markedAt) && result.markedAt > forkAt)) || found.some(([result, start]) => result.base && result.base !== id && markedThread(result.base, start ?? before, null, Number.isFinite(result.startAt) ? result.startAt : forkAt)));
      }
      return threadOn.get(key);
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
      if (result.failed) { failed++; failedBy[job.host]++; return; }
      if (result.subagent || result.agentChat || result.deferred) return;
      // One session per chat: prompts in one chat are not independent, so the range resamples whole sessions. A Codex
      // chat is a thread with its continuations and forks; a resumed Claude Code file joins the chat it resumes.
      // A file with data of an unexpected shape is skipped and counted; it never stops the other files or agents.
      const before = turns.length;
      try {
        if (job.host === 'claude') replayClaude(result, since, turns, seen, openTurns, cwd => hiddenIn(cwd, job.profile), index);
        else {
          const thread = threadId(job.file);
          const root = rootThread(thread ?? result.base) ?? result.base;
          const start = startedAt(job.file);
          replayCodex(result, since, turns, () => markedThread(thread, start, job.file, result.startAt) || markedThread(result.base, start, job.file, result.startAt), root ? `codex:${root}` : index);
        }
      } catch (error) { debug(job.file, error); turns.length = before; failed++; failedBy[job.host]++; }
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
    return { turns: kept, automated, failed, failedBy };
  }
  const { turns: kept, automated, failed, failedBy } = build();
  // Other agents whose history this cannot read yet, named so the result does not look complete. An agent is found only
  // by its chat store, never by a config, rules or skills folder: setup writes those for agents that may not be installed.
  const unsupported = [
    ['OpenCode', openCodeDb],
    // Antigravity also makes ~/.gemini, so Gemini CLI is found by its own tmp folder.
    ['Gemini CLI', join(env.GEMINI_CLI_HOME || home, '.gemini', 'tmp')],
    ['Gemini CLI', join(env.GEMINI_CLI_HOME || home, '.cache', '.gemini', 'tmp')],
    ['Cursor', join(home, '.cursor', 'chats')],
    ['Cursor', join(home, '.cursor', 'acp-sessions')],
    ['Cursor', cursorIde ?? ''],
    ['Copilot', join(env.COPILOT_HOME || join(home, '.copilot'), 'session-state')],
    ['Grok', join(env.GROK_HOME || join(home, '.grok'), 'sessions')],
    ['Cline', othersOptions.paths.clineSessions],
    ...othersOptions.paths.clineLegacy.map(folder => ['Cline', folder]),
    // Amp is not listed: it keeps no chats on the computer, and ~/.config/amp is only the folder setup writes to.
    ['Devin', join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'devin', 'cli', 'sessions.db')],
    ['Devin', join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'devin', 'cli', 'sessions.db')],
    ['Devin', join(home, 'Library', 'Application Support', 'devin', 'cli', 'sessions.db')],
    ['Kiro', othersOptions.paths.kiroDb ?? ''],
    ...['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-backup'].map(name => ['Antigravity', join(home, '.gemini', name, 'brain')]),
  ].filter(([, path]) => existsSync(path)).map(([name]) => name).filter((name, index, all) => all.indexOf(name) === index);

  // The other agents' chats, replayed after Claude Code and Codex.
  const otherTurns = [];
  const notSplit = [], problems = [], late = [], sqliteMissing = [], walUnread = [], partProblems = [];
  const skipped = [['Claude Code', failedBy.claude, 'file'], ['Codex', failedBy.codex, 'file']];
  let otherAutomated = 0, otherFailed = 0;
  const present = OTHER_NAMES;
  const storeOutside = { Cline: [othersOptions.paths.clineSessions, ...othersOptions.paths.clineLegacy], Cursor: [cursorIde], OpenCode: [openCodeDb] };
  const hasStore = name => unsupported.includes(name) || (storeOutside[name] ?? []).some(path => path && existsSync(path));
  if (othersLate) for (const name of present) if (!others[name] && hasStore(name)) late.push(name); // only agents with a store
  const fixed = name => { const i = OTHER_NAMES.indexOf(name); return i < 0 ? 99 : i; };
  // Threads finish in any order; the results are used in a fixed order, so the same logs always give the same range.
  for (const [name, result] of Object.entries(others).sort(([x], [y]) => fixed(x) - fixed(y))) {
    if (result.found && !read.includes(name)) read.push(name);
    if (result.problem) problems.push([name, result.problem]);
    for (const part of result.partProblem ?? []) partProblems.push(part);
    if (result.walUnread) walUnread.push(name);
    if (result.sqliteMissing && !result.found) sqliteMissing.push(name);
    let split = !result.notSplit;
    for (const chat of result.chats) {
      if (chat.automated) { otherAutomated++; continue; }
      if (chat.decision.estimated && chat.cwd && projectHolds(chat.cwd)) { split = false; continue; }
      const before = otherTurns.length;
      try { replayEvents(name, chat.events, since, otherTurns, chat.session, chat.decision, chat.client, chat.source); }
      catch (error) { debug(chat.session, error); otherTurns.length = before; result.skipped = (result.skipped ?? 0) + 1; }
    }
    if (result.skipped) { otherFailed += result.skipped; skipped.push([name, result.skipped, 'chat']); }
    if (!split) notSplit.push(name);
  }
  // A forked or copied chat repeats its source's turns, with the same time and text, in another session: each is
  // counted once. The same prompt twice in one chat counts twice (some agents give every turn the chat's start time).
  const firstSession = new Map();
  const uniqueOthers = otherTurns.filter(turn => {
    if (turn.sig == null || !Number.isFinite(turn.at)) return true;
    const key = `${turn.host}|${turn.at}|${turn.sig}`;
    // By source chat, not by the range's chat id: a fork shares its parent's id for the range, yet is another chat.
    if (!firstSession.has(key)) firstSession.set(key, turn.source);
    return firstSession.get(key) === turn.source;
  });
  const order = name => { const i = OTHER_NAMES.indexOf(name); return i < 0 ? 99 : i; };
  notSplit.sort((x, y) => order(x) - order(y)); // threads finish in any order; the output must not
  const notRead = unsupported.filter(name => !read.includes(name) && !sqliteMissing.includes(name) && !problems.some(([agent]) => agent === name) && !late.includes(name));
  const all = [...kept, ...uniqueOthers.map(({ text, sig, source, ...turn }) => turn)];
  const hidden = kept.filter(turn => turn.on === null).length;
  // A prompt without a time, or more than a day after now (a clock that was wrong), cannot be placed in the baseline
  // window, so it is left out and counted.
  const latest = now + DAY;
  const timed = turn => Number.isFinite(turn.at) && turn.at <= latest;
  const counted = all.filter(turn => turn.on !== null);
  return { turns: counted.filter(timed), read, unsupported: notRead, notSplit, sqliteMissing, problems, late, hidden, days,
    automated: automated + otherAutomated, failed: failed + otherFailed, skipped: skipped.filter(([, count]) => count), badTimes: counted.filter(turn => !timed(turn)).length,
    capped: capped.map(host => host === 'claude' ? 'Claude Code' : 'Codex'), receiptDamaged: !!windows.damaged, receiptHosts: (windows.badHosts ?? []).map(host => RECEIPT_NAMES[host] ?? host), partProblems, walUnread, zstSkipped };
}

// Compare like with like: with and without SimplySay on the same host, model and kind of work.
// Kind of work is the number of tool calls in the turn: none (a question), 1-5, 6-20 or more.
export const workKind = tools => !tools ? 'question' : tools <= 5 ? 'tools 1-5' : tools <= 20 ? 'tools 6-20' : 'tools 21+';
// The baseline is the newest history without SimplySay: per group, prompts without it from 30 days before the group's
// first prompt with it, and any later ones. If that gives fewer than 30, older prompts are added, newest first.
// Older history drifts (other models, other projects), and a full scan carries that drift into the result.
// True while a Codex group with enough prompts with SimplySay has fewer than 30 baseline prompts that are newer than
// the boundary (the newest unread file), so older files could still change its baseline. Turns later than latest are
// left out of the result and count for nothing.
function needsOlder(turns, boundary, latest = Infinity) {
  const groups = new Map();
  const group = turn => { const key = [turn.model, workKind(turn.tools)].join('|'); if (!groups.has(key)) groups.set(key, { on: 0, off: [] }); return groups.get(key); };
  for (const turn of turns) {
    if (turn.host !== 'Codex' || turn.on === null || !(turn.at <= latest)) continue;
    const g = group(turn);
    if (turn.on) g.on++; else if (turn.at >= boundary) g.off.push(turn.at);
  }
  return [...groups.values()].some(g => g.on >= MIN_GROUP_WITH && g.off.length < BASE_TARGET);
}
export function matchGroups(turns) {
  const groups = new Map();
  for (const turn of turns) {
    const key = [turn.client ?? turn.host, turn.model, workKind(turn.tools)].join('|');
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
  if (overall) {
    overall.percent = percentLess(overall);
    Object.assign(overall, range(matched) ?? {});
    // Recorded and estimated turns are never matched with each other, but the total mixes their groups: it is an estimate too.
    if (matched.some(group => [...group.on, ...group.off].some(turn => turn.estimated))) overall.estimated = true;
  }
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
    const before = turns.filter(turn => !turn.on && turn.at < group.first && (turn.client ?? turn.host) === (group.on[0].client ?? group.host) && turn.model === group.on[0].model && workKind(turn.tools) === workKind(group.on[0].tools));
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
// The time saved, compared with something everyday. Each row starts at its own length in minutes (sources in the
// docs, "Time saved"); counts are whole and rounded down. Below 5 minutes there is no comparison.
export const TIME_SCALE = { tea: 5, walk: 10, nap: 20, episode: 22, movie: 105, night: 480, moon: 6165, moonAndBack: 11718 };
// strong marks the part that changes (bold in Markdown); the rest stays plain.
export function timeComparison(minutes, strong = text => text) {
  const t = TIME_SCALE;
  if (!(minutes >= t.tea)) return null;
  const many = (n, one, more) => n === 1 ? one : `${n} ${more}`;
  const to = (part, tail = '.') => `Enough time to ${strong(part)}${tail}`;
  if (minutes < t.walk) return to('brew a cup of tea');
  if (minutes < t.nap) return to('take a short walk');
  if (minutes < 2 * t.episode) return to('take a power nap');
  if (minutes < t.movie) return to(`watch ${Math.floor(minutes / t.episode)} episodes of a show`);
  if (minutes < t.night) return to(`watch ${many(Math.floor(minutes / t.movie), 'a movie', 'movies')}`);
  if (minutes < t.moon) { const nights = Math.floor(minutes / t.night); return `Enough time for ${strong(nights === 1 ? "a full night's sleep" : `${nights} full nights of sleep`)}.`; }
  const trips = Math.floor(minutes / t.moonAndBack);
  if (trips < 1) return to('fly to the Moon');
  return to(`fly to the Moon and back${trips > 1 ? ` ${trips} times` : ''}`);
}
// The time as shown, rounded down so it never claims more: whole minutes below an hour, steps of 10 minutes above.
// The comparison line uses this value too, so the two always agree. (The tiny allowance keeps 105 computed as
// 104.99999 at 105.)
export function shownMinutes(minutes) {
  const m = minutes + 1e-9;
  return m < 60 ? Math.floor(m) : Math.floor(m / 10) * 10;
}
// Words as shown: whole words, and from 1,000 on rounded down to 3 significant figures (35,749 shows 35,700), so the
// number never claims more. (The tiny allowance keeps 35,700 computed as 35,699.9999 at 35,700.)
export function shownWords(words) {
  const whole = Math.floor(words + 1e-6);
  if (!(whole >= 1000)) return Math.max(0, whole) || 0;
  const step = 10 ** (String(whole).length - 3);
  return Math.floor(whole / step) * step;
}
export function duration(minutes) {
  const shown = shownMinutes(minutes);
  if (!(shown >= 1)) return 'less than a minute';
  if (shown < 60) return plural(shown, 'minute');
  const hours = Math.floor(shown / 60);
  const rest = shown % 60;
  return plural(hours, 'hour') + (rest ? ' ' + plural(rest, 'minute') : '');
}
export const unicodeOutput = (env = process.env, platform = process.platform) => {
  if (env.SIMPLYSAY_ASCII === '1') return false;
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG;
  return platform === 'win32' || !locale || /utf-?8/i.test(locale);
};
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
// A reading-time percent for display: whole numbers, but one decimal when rounding would hide a change ("99.6").
export const percentText = value => {
  const whole = Math.round(value);
  if (whole !== 100 || value === 100) return String(whole);
  const tenth = Math.round(value * 10) / 10;
  if (tenth === 100) return value < 100 ? '99.9' : '100.1'; // a clear small change never reads as exactly 100%
  return tenth.toFixed(1);
};
// The name shown for an agent: "Claude" for Claude Code. Only the output changes.
const shown = host => host === 'Claude Code' ? 'Claude' : host;
// The lists use the summary's measure: the reading time that remains, 100 − the percent of words saved.

// The layout the owner approved: the bar first, then two short lists.
//   [████████████████████████                ]
//   **62% reading time** (51–84%)          the reading time that remains, and its 95% range
//   - Time saved: **2 hours 30 minutes**
//   - Claude: **66%** (59–84%)             one line per agent, only with 2 or more agents
//   **Prompts calculated**
//   - With SimplySay: **432**
//   - Without SimplySay: **2,737**
//   - *Not included: OpenCode, Devin*      every agent left out, whatever the reason (the reasons are in the docs)
// Other notes use the same italic line, only when they apply. Every number is bold, ranges never. --format md fences
// the bar and adds the bold and italics; plain text is the same without them, wrapped at 72 characters.
const BAR = 40;
const WIDTH = 72;
export function render({ capped = [], budget = Infinity, read, unsupported = [], notSplit = [], sqliteMissing = [], problems = [], late = [], walUnread = [], hidden = 0, days, failed = 0, skipped, badTimes = 0, receiptDamaged = false, receiptHosts = [], partProblems = [], zstSkipped = 0 }, summary, { unicode = unicodeOutput(), format = 'text' } = {}) {
  const md = format === 'md';
  const bold = text => md ? `**${text}**` : text;
  const note = text => md ? `*${text}*` : text;
  const dash = unicode ? '–' : '-';
  const cell = unicode ? '█' : '#';
  const overall = summary.overall;
  const enough = overall && overall.count >= MIN_WITH && overall.sessions >= MIN_SESSIONS;
  const inDays = days ? ` in the last ${plural(days, 'day')}` : '';
  const blocks = []; // each block: a title line and its bullets, or a bar

  // Notes, in one italic line each. Agents left out entirely are listed once, in "Not included".
  const notes = [];
  // With a result: every agent found that adds no matched prompt to it, whatever the reason. Agents that add some are
  // not listed, even when some of their chats could not be split. Without a result, only agents left out for a reason
  // are listed, because no agent has added anything yet.
  const contributing = new Set((summary.hosts ?? []).filter(host => host.count > 0).map(host => host.host));
  const rank = name => { const i = ['Claude Code', 'Codex', ...OTHER_NAMES].indexOf(name); return i < 0 ? 99 : i; };
  // An agent with a note of its own (busy, did not finish, needs a newer Node) is named there only: one line is enough.
  const ownNote = new Set([...late, ...sqliteMissing, ...problems.filter(([, why]) => why === 'database locked').map(([agent]) => agent)]);
  const leftNames = [...new Set([...(enough ? read : []), ...notSplit, ...unsupported, ...problems.map(([agent]) => agent)])]
    .filter(agent => (!enough || !contributing.has(agent)) && !ownNote.has(agent)).sort((x, y) => rank(x) - rank(y));
  const left = leftNames.map(shown);
  if (left.length) notes.push(`Not included: ${left.join(', ')}`);
  if (summary.changing) notes.push('Replies were already changing before SimplySay, so treat this with care');
  const notCounted = [];
  if (hidden) notCounted.push(`${bold(number(hidden))} ${hidden === 1 ? 'prompt' : 'prompts'} with SimplySay in CLAUDE.md`);
  if (badTimes) notCounted.push(`${bold(number(badTimes))} ${badTimes === 1 ? 'prompt' : 'prompts'} with a missing or future time`);
  if (notCounted.length) notes.push(`Not counted: ${list(notCounted)}`);
  // Agents already in "Not included" need no other note about what was not read.
  const skippedParts = skipped ? skipped.filter(([agent]) => !leftNames.includes(agent)).map(([agent, count, unit]) => `${bold(number(count))} ${shown(agent)} ${unit}${count === 1 ? '' : 's'}`) : failed ? [`${bold(number(failed))} ${failed === 1 ? 'file' : 'files'}`] : [];
  if (skippedParts.length) notes.push(`Skipped: ${list(skippedParts)} that could not be read`);
  const locked = problems.filter(([, why]) => why === 'database locked').map(([agent]) => agent);
  if (locked.length) notes.push(`${list(locked)} ${locked.length === 1 ? 'was' : 'were'} busy; try again later`);
  if (partProblems.length) notes.push(`${list(partProblems)} chats could not be read`);
  if (late.length) notes.push(`${list(late)} did not finish reading and ${late.length === 1 ? 'is' : 'are'} not counted`);
  if (sqliteMissing.length) notes.push(`${list(sqliteMissing)} ${sqliteMissing.length === 1 ? 'needs' : 'need'} Node 22.15 or later`);
  if (zstSkipped) notes.push('Older Codex chats need Node 22.15 or later');
  if (capped.length) notes.push(`Read the newest ${Math.round(budget / 2 ** 30)} GB of ${list(capped.map(shown))} chats. Run with --all to read everything.`);
  walUnread = walUnread.filter(agent => !leftNames.includes(agent));
  if (walUnread.length) notes.push(`${list(walUnread)}: the newest chats are not saved to disk yet, so they are not counted`);
  if (receiptDamaged) notes.push('Setup record damaged, so install times were not used');
  else if (receiptHosts.length) notes.push(`Setup record damaged for ${list(receiptHosts.map(shown))}, so ${receiptHosts.length === 1 ? 'its' : 'their'} install times were not used`);
  const notesBullets = notes.map(note);

  if (!read.length) blocks.push([bold('No chat history found'), ...notesBullets]);
  else if (!summary.total) blocks.push([bold(`No chats to count yet${inDays}`), ...notesBullets]);
  else if (!enough) {
    const why = summary.withCount && !summary.withoutCount ? 'There are no chats without SimplySay left to compare with'
      : `So far${inDays}: ${bold(number(overall?.count ?? 0))} comparable ${(overall?.count ?? 0) === 1 ? 'prompt' : 'prompts'} in ${bold(number(overall?.sessions ?? 0))} ${(overall?.sessions ?? 0) === 1 ? 'chat' : 'chats'} with SimplySay. It needs ${bold(MIN_WITH)} prompts in ${bold(MIN_SESSIONS)} chats`;
    blocks.push([bold('Not enough data yet'), why, ...notesBullets]);
  } else {
    const { count, withWords, withoutWords, withoutCount, low, high } = overall;
    // Decisions use the raw numbers; only the display rounds.
    const ranged = low != null && high != null && low !== high;
    const clear = ranged ? low > 0 || high < 0 : true;
    const saving = clear && Number.isFinite(overall.percent) && overall.percent > 0;
    const remaining = withoutWords > 0 ? 100 - overall.percent : withWords > 0 ? Infinity : 100;
    // The bar shows the reading time that remains: round(40 × remaining ÷ 100) cells (2.5% each), the rest spaces, which
    // keep the width of a full cell in every monospace font. With more words it is full; the header keeps the true percent.
    const filled = Math.max(0, Math.min(BAR, Math.round(BAR * remaining / 100)));
    const bar = `[${cell.repeat(filled)}${' '.repeat(BAR - filled)}]`;
    // When the shown reading time is 100% or more (exactly 100% too), one quote line comes first, before the bar, with the
    // same "> " in every format. "No clear change" shows no percent, so it has no quote.
    if (clear && (remaining === Infinity || Number(percentText(remaining)) >= 100)) blocks.push(['> Replies were not shorter with SimplySay. This often improves with more chats.']);
    blocks.push(md ? ['```', bar, '```'] : [bar]);
    // The 95% range in brackets, as reading time, from the same session bootstrap for the total and each agent. No range
    // when it is null, unbounded, or the agent has fewer than 5 chats. Estimated turns add ", estimated".
    const bracket = (row, estimated) => {
      const parts = [];
      if (Number.isFinite(row.percent) && Number.isFinite(row.low) && Number.isFinite(row.high) && row.sessions >= MIN_SESSIONS) {
        // The bounds round like the point: a bound just under or over 100 shows 99.9 or 100.1, never 100.
        const from = percentText(100 - row.high), to = percentText(100 - row.low);
        if (from !== to) parts.push(`${from}${dash}${to}%`);
      }
      if (estimated) parts.push(parts.length ? 'estimated' : 'estimate');
      return parts.length ? ` (${parts.join(', ')})` : '';
    };
    const head = !clear ? 'No clear change in reading time' : Number.isFinite(remaining) ? `${percentText(remaining)}% reading time` : 'More reading time';
    // With no range, the brackets still say it is an estimate.
    const headBracket = bracket(overall, overall.estimated) || ' (estimate)';
    const lines = [bold(head) + headBracket];
    // The time saved (or the extra reading), read at 238 words a minute (see the docs), in its own section after the
    // agents. None when the change is unclear, or for chats mostly in Chinese, Japanese or Thai, because the reading
    // rate is for English. The comparison line uses the time as shown (rounded down).
    // The words saved (or added), rounded down to 3 significant figures, and the time read from those shown words, so
    // the two lines always agree. Chats mostly in Chinese, Japanese or Thai show the words only (the rate is English).
    const saved = (withoutWords - withWords) * count;
    const wordsShown = shownWords(Math.abs(saved));
    const minutes = wordsShown / READING_RATE;
    const time = duration(minutes);
    const english = summary.cjkShare < 0.5;
    const estimate = bracket(overall, false) ? '' : ' (estimate)';
    const wordsLine = more => wordsShown ? `${bold(number(wordsShown))} ${more ? 'more' : 'fewer'} ${wordsShown === 1 ? 'word' : 'words'}` : null;
    let timeBlock = null;
    if (clear && saving) {
      const fun = english ? timeComparison(shownMinutes(minutes), bold) : null;
      timeBlock = [bold('Time saved'), ...(english ? [`${bold(time)}${estimate}`] : []), wordsLine(false) && (english ? wordsLine(false) : wordsLine(false) + estimate), ...(fun ? [fun] : [])].filter(Boolean);
    } else if (clear && saved < 0 && remaining > 100) { // the opposite of "Time saved"
      timeBlock = [bold('Time lost'), ...(english ? [`${bold(time)}${estimate}`] : []), wordsLine(true) && (english ? wordsLine(true) : wordsLine(true) + estimate)].filter(Boolean);
    }
    if (timeBlock?.length === 1) timeBlock = null; // nothing to show under the title
    // One line for every agent that adds matched prompts, with 2 or more such agents, most prompts first (an agent with
    // none is under "Not included").
    const adding = summary.hosts.filter(host => host.count > 0);
    if (adding.length > 1) {
      for (const host of [...adding].sort((x, y) => y.total - x.total)) {
        if (host.count < MIN_WITH) { lines.push(`${shown(host.host)}: too few prompts yet`); continue; }
        const point = Number.isFinite(host.percent) ? bold(`${percentText(100 - host.percent)}%`) : 'more';
        lines.push(`${shown(host.host)}: ${point}${Number.isFinite(host.percent) ? bracket(host, host.estimated) : ''}`);
      }
    }
    blocks.push(lines);
    if (timeBlock) blocks.push(timeBlock);
    blocks.push([bold('Prompts calculated'), `With SimplySay: ${bold(number(count))}`, `Without SimplySay: ${bold(number(withoutCount))}`, ...notesBullets]);
  }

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
  return blocks.map(([title, ...bullets]) => title.startsWith('```') || title.startsWith('[') ? [title, ...bullets].join('\n')
    : [wrap(title, title.startsWith('> ') ? '> ' : ''), ...bullets.map(line => wrap(`- ${line}`, '  '))].join('\n')).join('\n\n');
}

export async function main(args = process.argv.slice(2)) {
  let days;
  let all = false;
  let format = 'text';
  const usage = 'Usage: stats [--days <number> | --all] [--format text|md] [--debug]';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--debug') process.env.SIMPLYSAY_STATS_DEBUG = '1'; // worker threads share it
    else if (args[i] === '--all') all = true;
    else if (args[i] === '--days' && Number(args[i + 1]) > 0) days = Number(args[++i]);
    else if (args[i] === '--format' && ['text', 'md'].includes(args[i + 1])) format = args[++i];
    else throw Object.assign(new Error(usage), { usage: true });
  }
  // Also when run as "simplysay stats": a failure gives one short line, never a raw error.
  if (all && days) throw Object.assign(new Error(usage), { usage: true });
  try {
    // Every chat is read, up to BUDGET bytes per agent (newest files first); --all lifts the budget. There is no default
    // date window: the "already changing" check compares the 30 days before each group's baseline window, so a result
    // needs history from 60 days before the first prompt with SimplySay, and a short window would only read twice.
    const budget = all ? Infinity : BUDGET;
    const found = await collect({ days, budget });
    return render({ ...found, days, budget }, summarize(found.turns), { format });
  } catch (error) {
    if (process.env.SIMPLYSAY_STATS_DEBUG === '1') process.stderr.write(`simplysay-stats: ${error?.stack ?? error}\n`);
    process.exitCode = 1;
    return FAILED;
  }
}
// The byte budget per agent: a safety net that normal heavy users never reach; --all lifts it.
export const BUDGET = 30 * 2 ** 30;
const FAILED = 'The chat history could not be read. Run the command again with --debug for details.';

// The person sees one short line for a failure; the cause and stack go to stderr only with --debug.
const fail = error => {
  if (process.env.SIMPLYSAY_STATS_DEBUG === '1') process.stderr.write(`simplysay-stats: ${error?.stack ?? error}\n`);
  if (error?.usage) console.error(error.message);
  else console.log(FAILED);
  process.exitCode = error?.usage ? 2 : 1;
};
if (isMainThread && process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.on('uncaughtException', error => { fail(error); process.exit(); });
  process.on('unhandledRejection', error => { fail(error); process.exit(); });
  main().then(text => console.log(text), fail);
}
