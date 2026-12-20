#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, cpus, homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

export const WORDS_PER_MINUTE = 238; // Brysbaert (2019): adult silent reading of English non-fiction. See docs/stats-command.md, "Reading rate".
const MIN_WITH = 20; // prompts with SimplySay that must match before a saving is shown
const MIN_WITHOUT = 10; // prompts without SimplySay a group needs to count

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
// Chinese, Japanese, Thai and similar scripts have no spaces between words, so a word splitter counts them.
const noSpaces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const splitter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
export const countWords = text => {
  const prose = String(text).replace(/```[\s\S]*?(```|$)|~~~[\s\S]*?(~~~|$)/g, ' ');
  const spaced = prose.match(/[\p{L}\p{N}][\p{L}\p{N}'’./_-]*/gu) ?? [];
  if (!splitter || !noSpaces.test(prose)) return spaced.length;
  let count = 0;
  for (const piece of spaced) {
    if (!noSpaces.test(piece)) { count++; continue; }
    for (const part of splitter.segment(piece)) if (part.isWordLike) count++;
  }
  return count;
};

// One turn is one prompt from the person and every text message the agent showed before the next prompt.
// Replies arrive as word counts: extraction counts them, so no reply text is kept in memory.
class Chat {
  constructor(host, turns, since) { Object.assign(this, { host, turns, since, on: false, turn: null, model: undefined, agentChat: false, prompts: 0 }); }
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
    this.turn = { host: this.host, on: this.on, model: this.model, text, sig, at, tools: false, messages: new Map(), result: null };
    return this.turn;
  }
  // A resumed Claude Code file repeats a prompt that an earlier file already counted. Its new replies belong to that turn.
  reopen(turn) {
    this.close();
    if (turn.result) { turn.result.dropped = true; turn.result = null; }
    this.turn = turn;
  }
  say(id, words) {
    if (!this.turn || words == null) return; // null: no text at all. 0: text that was all code, still a message
    this.turn.messages.set(id, (this.turn.messages.get(id) ?? 0) + words);
  }
  close() {
    const turn = this.turn;
    this.turn = null;
    if (!turn || !turn.messages.size || !(turn.at >= this.since)) return;
    let read = 0;
    for (const words of turn.messages.values()) read += words;
    turn.result = { host: turn.host, on: turn.on, model: turn.model ?? 'unknown', kind: turn.tools ? 'task' : 'question', text: turn.text, sig: turn.sig, at: turn.at, read };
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
const wordsOf = text => text.trim() ? countWords(text) : null;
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
      events.push({ k: 'reply', uuid: row.uuid, id: row.message.id ?? row.uuid, model: row.message.model, tools: content.some(part => part?.type === 'tool_use'),
        words: wordsOf(content.filter(part => part?.type === 'text').map(part => part.text).join('\n')) });
    }
  }
  return { cwd, events };
}

function replayClaude({ cwd, events }, since, turns, seen, openTurns, hiddenIn) {
  const chat = new Chat('Claude Code', turns, since);
  const first = turns.length;
  for (const event of events) {
    if (event.k === 'tool') { if (chat.turn) chat.turn.tools = true; continue; }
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
      if (event.tools) chat.turn.tools = true;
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

function replayCodex({ events }, since, turns, inheritedOn) {
  const chat = new Chat('Codex', turns, since);
  for (const event of events) {
    if (event.k === 'inherit') chat.on = inheritedOn();
    else if (event.k === 'on') chat.on = true;
    // The next turn's context can arrive before its prompt, so never relabel a turn that already has replies.
    else if (event.k === 'model') { chat.model = event.model; if (chat.turn && !chat.turn.messages.size) chat.turn.model = event.model; }
    else if (event.k === 'tool') { if (chat.turn) chat.turn.tools = true; }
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
    if (job.host === 'claude') replayClaude(result, since, turns, seen, openTurns, hiddenIn);
    else replayCodex(result, since, turns, () => markedThread(threadId(job.file)) || markedThread(result.base));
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

const mean = list => list.reduce((sum, turn) => sum + turn.read, 0) / list.length;

// Compare like with like: with and without SimplySay on the same host, model and kind of prompt.
export function summarize(turns) {
  const groups = new Map();
  for (const turn of turns) {
    const key = [turn.host, turn.model, turn.kind].join('|');
    if (!groups.has(key)) groups.set(key, { host: turn.host, on: [], off: [] });
    groups.get(key)[turn.on ? 'on' : 'off'].push(turn);
  }
  const matched = [...groups.values()].filter(group => group.on.length && group.off.length >= MIN_WITHOUT);
  const side = list => {
    const count = list.reduce((sum, group) => sum + group.on.length, 0);
    const weigh = pick => list.reduce((sum, group) => sum + mean(group[pick]) * group.on.length, 0) / count;
    return count ? { count, withWords: weigh('on'), withoutWords: weigh('off'), withoutCount: list.reduce((sum, group) => sum + group.off.length, 0) } : null;
  };
  const on = turns.filter(turn => turn.on);
  const hosts = [...new Set(matched.map(group => group.host))].map(host => ({ host, ...side(matched.filter(group => group.host === host)) }));
  return {
    total: turns.length,
    withCount: on.length,
    withoutCount: turns.length - on.length,
    withWords: on.length ? mean(on) : NaN,
    since: turns.reduce((low, turn) => Math.min(low, turn.at), Infinity),
    overall: side(matched),
    hosts,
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
const date = ms => new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

// The output is a fixed template, at most 72 characters wide. Bars use '█', or '#' when the output is not UTF-8.
const WIDTH = 72;
const BAR = 30;
export const unicodeOutput = (env = process.env, platform = process.platform) => {
  if (env.SIMPLYSAY_ASCII === '1') return false;
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG;
  return platform === 'win32' || !locale || /utf-?8/i.test(locale);
};
const shortTime = minutes => {
  if (minutes < 1) return 'less than 1 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const rounded = Math.round(minutes / 10) * 10;
  return `${Math.floor(rounded / 60)} h` + (rounded % 60 ? ` ${rounded % 60} min` : '');
};
// Wrap a footer sentence to the width, with the same two-space indent on every line.
const wrap = text => {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && 2 + line.length + 1 + word.length > WIDTH) { lines.push('  ' + line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push('  ' + line);
  return lines;
};
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

// Two fixed templates. 'text' is for terminals: at most 72 characters wide, bars in '█' or '#' when the output
// is not UTF-8. 'md' is for Claude Code, which renders Markdown: a bold headline, the two bars in a small code
// block so they line up, a Markdown table per agent, and the footer as a short list.
export function render({ read, unsupported, hidden = 0, days, automated = 0, failed = 0 }, summary, { unicode = unicodeOutput(), format = 'text' } = {}) {
  const md = format === 'md';
  if (md) unicode = true;
  const overall = summary.overall;
  const enough = overall && overall.count >= MIN_WITH;
  const percentLess = (without, withWords) => Math.round((1 - withWords / without) * 100);
  const dash = unicode ? '–' : '-';
  const bold = text => md ? `**${text}**` : text;
  const head = [];
  let bars = [];
  let table = null;

  if (!read.length) head.push(`${bold('SimplySay: no chat history found')} for Claude Code or Codex (estimate)`);
  else if (!summary.total) head.push(`${bold('SimplySay: no chats to count')}${days ? ` in the last ${plural(days, 'day')}` : ''} (estimate)`);
  else if (!enough) {
    head.push(md ? '**SimplySay reading estimate**' : 'SimplySay reading estimate');
    if (summary.withCount >= MIN_WITH && !summary.withoutCount) head.push('Not enough data yet: no chats without SimplySay are left to compare.');
    else head.push(`Not enough data yet: ${plural(overall?.count ?? 0, 'prompt')} with SimplySay. Try again later.`);
  } else {
    const { count, withWords, withoutWords, withoutCount } = overall;
    const less = withoutWords > 0 ? percentLess(withoutWords, withWords) : -Infinity;
    const claim = !Number.isFinite(less) ? 'more to read' : less >= 1 ? `about ${less}% less to read` : less <= -1 ? `about ${-less}% more to read` : 'about the same amount to read';
    head.push(md ? `**${claim[0].toUpperCase()}${claim.slice(1)}** (estimate)` : `SimplySay: ${claim} (estimate)`);
    if (less >= 1) head.push(`About ${shortTime((withoutWords - withWords) * count / WORDS_PER_MINUTE)} saved over ${plural(count, 'prompt')}`);
    // Bars: "Without" is always 30 cells; "With" is in proportion, at least 1 cell, and at most 90.
    const cell = unicode ? '█' : '#';
    const withCells = withoutWords > 0 ? Math.min(BAR * 3, Math.max(1, Math.round(BAR * withWords / withoutWords))) : BAR * 3;
    const barWidth = Math.max(BAR, withCells);
    const wordCol = Math.max(number(withoutWords).length, number(withWords).length);
    const promptCol = Math.max(10, number(withoutCount).length, number(count).length);
    const indent = md ? '' : '  ';
    bars.push(`${indent}Words per prompt`.padEnd(indent.length + 9 + barWidth + 2 + wordCol + 2) + 'Prompts'.padStart(promptCol));
    for (const [label, cells, words, prompts] of [['Without', BAR, withoutWords, withoutCount], ['With', withCells, withWords, count]]) {
      bars.push(`${indent}${label.padEnd(9)}${cell.repeat(cells).padEnd(barWidth)}  ${number(words).padStart(wordCol)}  ${number(prompts).padStart(promptCol)}`);
    }
    // One row per agent, most prompts with SimplySay first. After 5 rows, the rest are merged.
    if (summary.hosts.length > 1) {
      const hosts = [...summary.hosts].sort((a, b) => b.count - a.count);
      const rows = hosts.slice(0, 5);
      if (hosts.length > 5) {
        const rest = hosts.slice(4);
        const total = rest.reduce((sum, host) => sum + host.count, 0);
        const weigh = pick => rest.reduce((sum, host) => sum + host[pick] * host.count, 0) / total;
        rows.splice(4, 1, { host: 'Other agents', count: total, withWords: weigh('withWords'), withoutWords: weigh('withoutWords') });
      }
      const name = text => text.length > 13 ? text.slice(0, 12).trimEnd() + (unicode ? '…' : '.') : text;
      table = rows.map(host => [name(host.host), number(host.withoutWords), number(host.withWords),
        host.count >= MIN_WITH && host.withoutWords > 0 ? `${percentLess(host.withoutWords, host.withWords)}%` : dash, number(host.count)]);
    }
  }

  const footer = [];
  if (enough) footer.push(`Since ${date(summary.since)}${days ? ` (last ${plural(days, 'day')})` : ''}. Same agent, model and work type compared.`);
  const leftOut = [];
  if (automated) leftOut.push(plural(automated, 'automated chat'));
  if (hidden) leftOut.push(`${plural(hidden, 'prompt')} with SimplySay in CLAUDE.md (not logged)`);
  if (enough && overall.count < summary.withCount) leftOut.push(`${plural(summary.withCount - overall.count, 'prompt')} with no similar chats to compare`);
  if (failed) leftOut.push(plural(failed, 'unreadable file'));
  if (leftOut.length) footer.push(`Left out: ${list(leftOut)}.`);
  footer.push('Not counted: code, tool output, subagents.');
  if (unsupported.length) footer.push(`Not read yet: ${unsupported.join(', ')}.`);
  footer.push('Local only: nothing saved, no chat text sent.');

  const header = ['By agent', 'Without', 'With', 'Less', 'Prompts with'];
  if (md) {
    const out = [head.join('  \n')];
    if (bars.length) out.push(['```text', ...bars, '```'].join('\n'));
    if (table) out.push([`| ${header.join(' | ')} |`, '| --- | ---: | ---: | ---: | ---: |', ...table.map(row => `| ${row.join(' | ')} |`)].join('\n'));
    out.push(footer.map(line => `- ${line}`).join('\n'));
    return out.join('\n\n');
  }
  const out = [...head];
  if (bars.length) out.push('', ...bars);
  if (table) {
    const widths = [15, 7, 7, 7, 15];
    const line = cells => '  ' + cells.map((cell, i) => i ? cell.padStart(widths[i]) : cell.padEnd(widths[i])).join('');
    out.push('', line(header), ...table.map(line));
  }
  out.push('', ...footer.flatMap(wrap));
  return out.join('\n');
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
