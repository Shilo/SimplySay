#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, cpus, homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

// Brysbaert (2019): adults read English non-fiction silently at 238 words per minute, most of them at 175 to 300.
// The time saved is shown for that range. See docs/stats-command.md, "Reading rate".
export const READING_RATE = { low: 175, high: 300 };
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
// IDE context blocks that come before the person's own words in the same prompt.
const leadingContext = /^\s*(<(ide_[\w-]+|system-reminder)>[\s\S]*?<\/\2>\s*)+/;
const noSpaces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const splitter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
// A word is a run of text between spaces (or dashes) with at least one letter or digit, as a reader sees it:
// src/file.ts:42, C:\Users\x, 1,234 and a URL are one word each. Link targets in [text](url) are not shown, so not
// counted; list numbers and bullets are not words. Code blocks are counted apart, as code.
// Chinese, Japanese, Thai and similar scripts have no spaces between words, so a word splitter counts them.
const fence = /^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?)?(?:\n {0,3}\1[`~]*[ \t]*(?=\n|$)|$(?![\s\S]))/gm;
const chunk = /[^\s\u2013\u2014]+/g;
const wordy = /[\p{L}\p{N}]/u;
const listMark = /^[ \t]*(?:\d+[.)]|[-*+])[ \t]+/gm;
const linkTarget = /\]\([^)\s]*(?:\s+"[^"]*")?\)/g;
export function measure(text) {
  let code = 0;
  const prose = String(text).replace(fence, block => { for (const piece of block.replace(/^[^\n]*\n?/, '').replace(/\n? {0,3}[`~]{3,}[ \t]*$/, '').match(chunk) ?? []) if (wordy.test(piece)) code++; return '\n'; })
    .replace(linkTarget, ']').replace(listMark, '');
  let words = 0;
  let cjk = 0;
  for (const piece of prose.match(chunk) ?? []) {
    if (!wordy.test(piece)) continue;
    if (!splitter || !noSpaces.test(piece)) { words++; continue; }
    for (const part of splitter.segment(piece)) if (part.isWordLike) { words++; if (noSpaces.test(part.segment)) cjk++; }
  }
  return { words, code, cjk };
}
export const countWords = text => measure(text).words;

// One turn is one prompt from the person and every text message the agent showed before the next prompt.
// Replies arrive as word counts: extraction counts them, so no reply text is kept in memory.
class Chat {
  constructor(host, turns, since, session) { Object.assign(this, { host, turns, since, session, on: false, turn: null, model: undefined, agentChat: false, prompts: 0 }); }
  // In Claude Code, host text in the prompt's place (a task notification, command output) ends the open turn,
  // so the replies after it are not added to the person's prompt. Codex sends context such as
  // <environment_context> between the prompt and its reply, so there it is only skipped.
  prompt(text, at, sig = text) {
    text = text.replace(leadingContext, '');
    if (!text.trim() || notPrompt.test(text)) return this.host === 'Claude Code' ? this.close() : undefined;
    // A chat that an agent started (a delegated task) never reaches a person directly.
    if (fromAgent.test(text)) { if (!this.prompts++) this.agentChat = true; return this.close(); }
    this.prompts++;
    this.close();
    if (this.agentChat) return null;
    this.turn = { host: this.host, session: this.session, on: this.on, model: this.model, text, sig, at, tools: 0, messages: new Map(), result: null };
    return this.turn;
  }
  // A resumed Claude Code file repeats a prompt that an earlier file already counted. Its new replies belong to that turn.
  reopen(turn) {
    this.close();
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
    for (const counts of turn.messages.values()) { read += counts.words; code += counts.code; cjk += counts.cjk; }
    turn.result = { host: turn.host, session: turn.session, on: turn.on, model: turn.model ?? 'unknown', kind: turn.tools ? 'task' : 'question', tools: turn.tools,
      text: turn.text, sig: turn.sig, at: turn.at, read, code, cjk };
    this.turns.push(turn.result);
  }
}

const walk = folder => {
  let entries;
  try { entries = readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap(entry => {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'subagents' ? [] : walk(file);
    return entry.name.endsWith('.jsonl') ? [file] : [];
  });
};
// Read in 4 MB pieces with bounded memory. Each line is first judged from its first 4 KB (decide(head, false)):
// 'skip' or 'tool' is handed out at once and the rest of the line is passed over without being kept, so a huge
// tool output never sits in memory. 'need' keeps the line; a short line is judged whole (decide(bytes, true)).
// Most bytes in these logs are tool output, so only the few lines that can hold a prompt or reply are decoded.
const HEAD = 4096;
function* lines(file, decide) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return; }
  try {
    let parts = [];
    let length = 0;
    let passing = false; // inside a line that was already judged and is being passed over
    let chunk = Buffer.allocUnsafe(1 << 22);
    for (;;) {
      if (parts.length) chunk = Buffer.allocUnsafe(1 << 22); // parts still point into the last one; otherwise reuse it
      const size = readSync(fd, chunk, 0, chunk.length, null);
      if (!size) break;
      let start = 0;
      while (start < size) {
        let end = chunk.indexOf(10, start);
        if (end === -1 || end >= size) end = -1;
        const stop = end === -1 ? size : end;
        if (!passing) {
          parts.push(chunk.subarray(start, stop));
          length += stop - start;
          if (end === -1 && length >= HEAD) {
            const head = Buffer.concat(parts).subarray(0, HEAD);
            const kind = decide(head, false);
            if (kind !== 'need') { yield { kind, bytes: head }; parts = []; length = 0; passing = true; }
          } else if (end !== -1) {
            const bytes = parts.length === 1 ? parts[0] : Buffer.concat(parts);
            parts = []; length = 0;
            const kind = bytes.length > HEAD ? decide(bytes.subarray(0, HEAD), false) : decide(bytes, true);
            if (kind === 'need') yield { kind: decide(bytes, true), bytes };
            else if (kind) yield { kind, bytes: bytes.subarray(0, HEAD) };
          }
        }
        if (end === -1) break;
        passing = false;
        start = end + 1;
      }
    }
    if (parts.length && !passing) { const bytes = Buffer.concat(parts); const kind = decide(bytes, true); if (kind && kind !== 'need') yield { kind, bytes }; }
  } finally { closeSync(fd); }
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
const modifiedSince = (file, since) => { try { return statSync(file).mtimeMs >= since; } catch { return false; } };
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text ?? '').join('\n') : '';

// Prompts are kept only as far as the filters read them, plus a short fingerprint of the whole text to find copies.
const PROMPT_CHARS = 2000;
const wordsOf = text => text.trim() ? measure(text) : null;
const fingerprint = text => { let hash = 2166136261; for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619); return `${text.length}:${hash >>> 0}`; };
// A chat is automated when it ran from a script or SDK, or in a system temp folder (test runs).
const automatedEntry = entry => /^sdk/.test(entry ?? '');

// Reading a file and replaying it are split, so files can be read in parallel worker threads and then
// replayed in a fixed order. Extraction keeps only what the replay needs: prompts, reply text and a few flags.
export function extractClaude(file, markers, roots) {
  const hasMark = text => markers.some(marker => text.includes(marker));
  const events = [];
  let cwd;
  for (const { kind, bytes } of lines(file, claudeKind)) {
    if (kind === 'tool') { if (!has(bytes, '"isSidechain":true')) events.push({ k: 'tool' }); continue; }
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
    if (event.k === 'tool') { if (chat.turn) chat.turn.tools++; continue; }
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
function* codexRows(file) {
  for (const { kind, bytes } of lines(file, (bytes, whole) => whole ? codexKind(bytes) : codexDecide(bytes))) {
    if (kind === 'tool') { yield { type: 'response_item', payload: { type: 'tool_call' } }; continue; }
    if (kind !== 'parse') continue;
    const row = parse(bytes);
    if (row) yield row;
  }
}

export function extractCodex(file, markers, roots) {
  const hasMark = text => markers.some(marker => text.includes(marker));
  const events = [];
  let base = null;
  let marked = false; // the file's own AGENTS.md message holds SimplySay, for threads that continue it
  for (const row of codexRows(file)) {
    const { type, payload } = row;
    if (type === 'session_meta') {
      // Subagents are left out quietly. codex exec runs and temp folders are automated.
      if (payload?.source && typeof payload.source === 'object' && 'subagent' in payload.source) return { subagent: true };
      if (payload?.source === 'exec' || payload?.originator === 'codex_exec' || (payload?.cwd && insideAny(payload.cwd, roots))) return { automated: true };
      if (payload?.history_base) { base = payload.history_base.thread_id ?? null; events.push({ k: 'inherit' }); }
    }
    if (type === 'turn_context' && payload?.model) events.push({ k: 'model', model: payload.model });
    if (type !== 'response_item' || !payload) continue;
    if (/_call$/.test(payload.type ?? '')) { events.push({ k: 'tool' }); continue; }
    if (payload.type !== 'message') continue;
    const text = textOf(payload.content);
    if (payload.role === 'user') {
      if (agentsMessage(payload)) { if (hasMark(text)) { marked = true; events.push({ k: 'on' }); } continue; } // a later instructions message without the text must not undo it
      if (/^\s*<skill\b/.test(text)) { if (hasMark(text)) events.push({ k: 'skill' }); continue; } // $simplysay
      const kinds = payload.internal_chat_message_metadata_passthrough?.content_item_kinds;
      if (!kinds || kinds.includes('user.text')) events.push({ k: 'prompt', text: text.slice(0, PROMPT_CHARS), sig: fingerprint(text), at: Date.parse(row.timestamp) });
    } else if (payload.role === 'assistant') events.push({ k: 'reply', id: payload.id ?? row.timestamp, words: wordsOf(text) });
  }
  return { base, marked, events };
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

// Extract every file, in parallel worker threads when there are many. Results come back in the given order.
// A file that cannot be read gives { failed: true } in both ways. If a worker fails, the rest is read here.
const WORKER_FLAG = 'simplysay-stats-worker';
const extractOne = (host, file, markers, roots) => { try { return (host === 'claude' ? extractClaude : extractCodex)(file, markers, roots); } catch { return { failed: true }; } };
export const lastRun = { workers: 0 };
async function extractAll(jobs, markers, roots) {
  let cores = 1;
  try { cores = typeof availableParallelism === 'function' ? availableParallelism() : cpus().length; } catch { /* one */ }
  const count = Math.min(cores - 1, 8, Math.floor(jobs.length / 8));
  const results = new Array(jobs.length);
  lastRun.workers = 0;
  if (count >= 2) {
    let next = 0;
    const workers = [];
    try {
      await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { flag: WORKER_FLAG, markers, roots } });
        workers.push(worker);
        let busy = false;
        const send = () => { if (next < jobs.length) { const index = next++; busy = true; worker.postMessage({ index, ...jobs[index] }); } else { busy = false; resolve(); } };
        worker.on('message', ({ index, result }) => { results[index] = result; send(); });
        worker.on('error', reject);
        worker.on('exit', code => { if (busy) reject(new Error(`worker stopped with code ${code}`)); });
        send();
      })));
      lastRun.workers = count;
    } catch { /* read what is missing below */ } finally { for (const worker of workers) worker.terminate(); }
  }
  for (let i = 0; i < jobs.length; i++) if (!results[i]) results[i] = extractOne(jobs[i].host, jobs[i].file, markers, roots);
  return results;
}
if (!isMainThread && workerData?.flag === WORKER_FLAG) {
  parentPort.on('message', ({ index, host, file }) => parentPort.postMessage({ index, result: extractOne(host, file, workerData.markers, workerData.roots) }));
}

// System temp folders on Windows, macOS and Linux, compared without case and with / as the separator.
export function tempRoots({ env = process.env, home = homedir(), tmp = tmpdir() } = {}) {
  const local = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  return [tmp, env.TMPDIR, env.TEMP, env.TMP, join(local, 'Temp'), (env.SystemRoot || env.windir || 'C:\\Windows') + '\\Temp',
    '/tmp', '/var/tmp', '/private/tmp', '/private/var/folders', '/var/folders', '/dev/shm']
    .filter(Boolean).map(folder => folder.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase());
}
export const insideAny = (path, roots) => {
  const target = String(path).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return roots.some(root => target === root || target.startsWith(root + '/'));
};

export async function collect({ home = homedir(), env = process.env, days, now = Date.now(), markers, temp } = {}) {
  const roots = temp ?? tempRoots({ env, home });
  const since = days ? now - days * 864e5 : -Infinity;
  const list = (markers ?? [...releasedMarkers, packageMarker()]).filter(Boolean);
  const hasMark = text => list.some(marker => text.includes(marker));
  const turns = [];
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

  const claudeFiles = walk(join(claudeHome, 'projects'));
  const codexFiles = [join(codexHome, 'sessions'), join(codexHome, 'archived_sessions')].flatMap(walk);
  const read = [...(claudeFiles.length ? ['Claude Code'] : []), ...(codexFiles.length ? ['Codex'] : [])];
  // Files are skipped by their modified time before they are opened.
  const jobs = [...claudeFiles.map(file => ({ host: 'claude', file })), ...codexFiles.map(file => ({ host: 'codex', file }))]
    .filter(job => modifiedSince(job.file, since));
  const results = await extractAll(jobs, list, roots);

  let automated = 0;
  let failed = 0;
  const seen = new Set(); // resumed Claude Code sessions copy old rows into a new file
  const openTurns = new Map(); // prompt id -> its turn, so a resumed copy can add new replies to it
  // A continued Codex thread carries no AGENTS.md message; it inherits it from its own thread's other files or its base thread.
  const threadFiles = new Map();
  for (const file of codexFiles) { const id = threadId(file); if (id) threadFiles.set(id, [...(threadFiles.get(id) ?? []), file]); }
  const extracted = new Map(jobs.map((job, index) => [job.file, results[index]]));
  const threadOn = new Map();
  // A fork of a fork inherits through every base thread. Cycles count as not marked.
  const markedThread = id => {
    if (!id) return false;
    if (!threadOn.has(id)) {
      threadOn.set(id, false);
      const results = (threadFiles.get(id) ?? []).map(file => extracted.get(file) ?? extractOne('codex', file, list, roots));
      threadOn.set(id, results.some(result => result.marked) || results.some(result => result.base && result.base !== id && markedThread(result.base)));
    }
    return threadOn.get(id);
  };
  jobs.forEach((job, index) => {
    const result = results[index];
    if (result.automated) { automated++; return; }
    if (result.failed) { failed++; return; }
    if (result.subagent) return;
    // One session per file: prompts in one chat are not independent, so the range resamples whole sessions.
    if (job.host === 'claude') replayClaude(result, since, turns, seen, openTurns, hiddenIn, index);
    else replayCodex(result, since, turns, () => markedThread(threadId(job.file)) || markedThread(result.base), index);
  });
  // Other agents whose history this cannot read yet, named so the result does not look complete.
  const unsupported = [
    ['OpenCode', join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'opencode')],
    ['Gemini CLI', join(env.GEMINI_CLI_HOME || home, '.gemini')],
    ['Cursor', join(home, '.cursor')],
    ['Copilot', env.COPILOT_HOME || join(home, '.copilot')],
    ['Grok', env.GROK_HOME || join(home, '.grok')],
    ['Cline', env.CLINE_DIR || join(home, '.cline')],
    ['Amp', join(env.XDG_CONFIG_HOME || join(home, '.config'), 'amp')],
  ].filter(([, path]) => existsSync(path)).map(([name]) => name);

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
  const hidden = kept.filter(turn => turn.on === null).length;
  return { turns: kept.filter(turn => turn.on !== null), read, unsupported, hidden, days, automated, failed };
}

// Compare like with like: with and without SimplySay on the same host, model and kind of work.
// Kind of work is the number of tool calls in the turn: none (a question), 1-5, 6-20 or more.
export const workKind = tools => !tools ? 'question' : tools <= 5 ? 'tools 1-5' : tools <= 20 ? 'tools 6-20' : 'tools 21+';
// The baseline is the newest history without SimplySay: per group, prompts without it from 30 days before the group's
// first prompt with it, and any later ones. If that gives fewer than 30, older prompts are added, newest first.
// Older history drifts (other models, other projects), and a full scan carries that drift into the result.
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
  const code = turn => turn.code ?? 0;
  return {
    count,
    sessions: new Set(list.flatMap(group => group.on.map(turn => turn.session))).size,
    withWords: weigh('on', words), withoutWords: weigh('off', words),
    withCode: weigh('on', code), withoutCode: weigh('off', code),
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
    if (count && withoutSum > 0) results.push((1 - withSum / withoutSum) * 100);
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
  const hosts = [...new Set(on.map(turn => turn.host))].map(host => {
    const result = side(matched.filter(group => group.host === host)) ?? { count: 0 };
    return { host, ...result, percent: result.count ? percentLess(result) : NaN, total: on.filter(turn => turn.host === host).length };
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
  const cjk = turns.reduce((sum, turn) => sum + (turn.cjk ?? 0), 0);
  const words = turns.reduce((sum, turn) => sum + turn.read, 0);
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
export function duration(minutes) {
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return plural(minutes, 'minute');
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
// "2–4 h", "40–70 min" or "40 min to 1 h".
const timeRange = (low, high, dash) => {
  const minutes = value => `${Math.max(1, Math.round(value))} min`;
  if (high < 60) return Math.round(low) === Math.round(high) ? minutes(low) : `${Math.max(1, Math.round(low))}${dash}${minutes(high)}`;
  if (low >= 60) { const a = Math.round(low / 60), b = Math.round(high / 60); return a === b ? `${a} h` : `${a}${dash}${b} h`; }
  return `${minutes(low)} to ${Math.round(high / 60)} h`;
};
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

// One plain layout for every host: short sentences and "- " list lines, the same as Markdown and as plain text.
// The only Markdown is the bold headline in --format md. Lines end in two spaces, so Markdown keeps the breaks.
export function render({ read, unsupported, hidden = 0, days, automated = 0, failed = 0 }, summary, { unicode = unicodeOutput(), format = 'text' } = {}) {
  const md = format === 'md';
  const bold = text => md ? `**${text}**` : text;
  const dash = unicode ? '–' : '-';
  const arrow = unicode ? '→' : '->';
  const overall = summary.overall;
  const enough = overall && overall.count >= MIN_WITH && overall.sessions >= MIN_SESSIONS;
  const lines = [];
  const notes = [];
  const inDays = days ? ` in the last ${plural(days, 'day')}` : '';

  if (!read.length) lines.push(`${bold('No chat history found')} for Claude Code or Codex.`);
  else if (!summary.total) lines.push(`${bold('No chats to count yet')}${inDays}.`);
  else if (!enough) {
    lines.push(`${bold('Not enough data yet')} for a SimplySay estimate${inDays}.`);
    if (summary.withCount && !summary.withoutCount) lines.push('There are no chats without SimplySay left to compare with.');
    else lines.push(`So far: ${plural(overall?.count ?? 0, 'comparable prompt')} in ${plural(overall?.sessions ?? 0, 'chat')} with SimplySay. It needs ${MIN_WITH} prompts in ${MIN_SESSIONS} chats.`);
  } else {
    const { count, withWords, withoutWords, withoutCount, low, high } = overall;
    const ranged = low != null && high != null && Math.round(low) !== Math.round(high);
    const point = Math.round(overall.percent);
    let headline;
    if (ranged && Math.round(low) >= 1) headline = `About ${Math.round(low)}${dash}${Math.round(high)}% less to read with SimplySay`;
    else if (ranged && Math.round(high) <= -1) headline = `About ${Math.round(-high)}${dash}${Math.round(-low)}% more to read with SimplySay`;
    else if (ranged) headline = 'No clear change in reading with SimplySay';
    else headline = !Number.isFinite(overall.percent) ? 'More to read with SimplySay' : point >= 1 ? `About ${point}% less to read with SimplySay` : point <= -1 ? `About ${-point}% more to read with SimplySay` : 'About the same to read with SimplySay';
    lines.push(bold(headline) + (ranged ? '' : ' (estimate)'));
    lines.push(`Replies went from ${number(withoutWords)} to ${number(withWords)} words per prompt on average.`);
    if (ranged && Math.round(low) < 1 && Math.round(high) >= 1) lines.push(`The range is from ${Math.round(Math.max(0, -low)) ? `${Math.round(-low)}% more` : 'no change'} to ${Math.round(high)}% less.`);
    // Time only when the saving is clear, and not for chats mostly in Chinese, Japanese or Thai: the reading rates are for English.
    const saved = (withoutWords - withWords) * count;
    if ((ranged ? Math.round(low) >= 1 : point >= 1) && summary.cjkShare < 0.5) {
      lines.push(`That saves about ${timeRange(saved / READING_RATE.high, saved / READING_RATE.low, dash)} over ${plural(count, 'prompt')}, if you read every word.`);
    }
    if (summary.changing) lines.push('Replies were already changing before SimplySay, so treat this with care.');
    // One line per agent, most prompts with SimplySay first. After 5 lines, the rest are merged.
    if (summary.hosts.length > 1) {
      const hosts = [...summary.hosts].sort((a, b) => b.total - a.total);
      const rows = hosts.slice(0, 5);
      if (hosts.length > 5) {
        const rest = hosts.slice(4).filter(host => host.count);
        const total = rest.reduce((sum, host) => sum + host.count, 0);
        const weigh = pick => rest.reduce((sum, host) => sum + host[pick] * host.count, 0) / total;
        const merged = total ? { count: total, withWords: weigh('withWords'), withoutWords: weigh('withoutWords') } : { count: 0 };
        rows.splice(4, 1, { host: 'Other agents', ...merged, percent: total ? percentLess(merged) : NaN });
      }
      lines.push('');
      for (const host of rows) {
        if (host.count < MIN_WITH) { lines.push(`- ${host.host}: too few prompts yet`); continue; }
        const p = Math.round(host.percent);
        const change = !Number.isFinite(host.percent) ? 'more' : p >= 1 ? `${p}% less` : p <= -1 ? `${-p}% more` : 'about the same';
        lines.push(`- ${host.host}: ${change} (${number(host.withoutWords)} ${arrow} ${number(host.withWords)} words)`);
      }
    }
    notes.push(`Compared with your ${plural(withoutCount, 'prompt')} without SimplySay, for the same agent, model and kind of work.`);
  }

  const notCounted = [];
  if (enough) {
    const share = (codeWords, words) => Math.round(100 * codeWords / (codeWords + words || 1));
    const before = share(overall.withoutCode, overall.withoutWords), after = share(overall.withCode, overall.withWords);
    notCounted.push(before || after ? `code (${before}% of reply words without SimplySay, ${after}% with)` : 'code');
  } else notCounted.push('code');
  notCounted.push('tool output', 'subagents');
  if (automated) notCounted.push(plural(automated, 'automated chat'));
  if (hidden) notCounted.push(`${plural(hidden, 'prompt')} with SimplySay in CLAUDE.md, which the logs do not show`);
  if (enough && overall.count < summary.withCount) notCounted.push(`${plural(summary.withCount - overall.count, 'prompt')} with no similar chats to compare`);
  if (failed) notCounted.push(plural(failed, 'unreadable file'));
  if (read.length && summary.total) notes.push(`Not counted: ${list(notCounted)}.`);
  if (unsupported.length) notes.push(`${list(unsupported)} chats found but not read yet.`);

  const out = [...lines];
  if (notes.length) out.push('', notes.join(' '));
  return out.map((line, i) => line && out[i + 1] ? line + '  ' : line).join('\n');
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
