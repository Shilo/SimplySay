#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { availableParallelism, cpus, homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

export const WORDS_PER_MINUTE = 240;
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
  const prose = String(text).replace(/```[\s\S]*?(```|$)/g, ' ');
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
class Chat {
  constructor(host, turns, since) { Object.assign(this, { host, turns, since, on: false, turn: null, model: undefined, agentChat: false, prompts: 0 }); }
  // In Claude Code, host text in the prompt's place (a task notification, command output) ends the open turn,
  // so the replies after it are not added to the person's prompt. Codex sends context such as
  // <environment_context> between the prompt and its reply, so there it is only skipped.
  prompt(text, at) {
    text = text.replace(leadingContext, '');
    if (!text.trim() || notPrompt.test(text)) return this.host === 'Claude Code' ? this.close() : undefined;
    // A chat that an agent started (a delegated task) never reaches a person directly.
    if (fromAgent.test(text)) { if (!this.prompts++) this.agentChat = true; return this.close(); }
    this.prompts++;
    this.close();
    if (this.agentChat) return;
    this.turn = { host: this.host, on: this.on, model: this.model, text, at, tools: false, messages: new Map() };
  }
  say(id, text) {
    if (!this.turn || !text.trim()) return;
    this.turn.messages.set(id, (this.turn.messages.get(id) ?? '') + '\n' + text);
  }
  close() {
    const turn = this.turn;
    this.turn = null;
    if (!turn || !turn.messages.size || !(turn.at >= this.since)) return;
    let read = 0;
    for (const message of turn.messages.values()) read += countWords(message);
    this.turns.push({ host: turn.host, on: turn.on, model: turn.model ?? 'unknown', kind: turn.tools ? 'task' : 'question', text: turn.text, at: turn.at, read });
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
// Read in 1 MB pieces with bounded memory, and hand out each line as bytes. Most bytes in these logs are
// tool output, so lines are checked as bytes first and only the few that can hold a prompt or reply are decoded.
function* lines(file) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return; }
  try {
    // Pieces of a line that spans chunks are joined once, at its end, so a huge line costs no repeated copies.
    let parts = [];
    let chunk = Buffer.allocUnsafe(1 << 22);
    for (;;) {
      if (parts.length) chunk = Buffer.allocUnsafe(1 << 22); // parts still point into the last one; otherwise reuse it
      const size = readSync(fd, chunk, 0, chunk.length, null);
      if (!size) break;
      let start = 0;
      for (let end; (end = chunk.indexOf(10, start)) !== -1 && end < size; start = end + 1) {
        if (!parts.length) { yield chunk.subarray(start, end); continue; }
        parts.push(chunk.subarray(start, end));
        yield Buffer.concat(parts);
        parts = [];
      }
      if (start < size) parts.push(chunk.subarray(start, size));
    }
    if (parts.length) yield Buffer.concat(parts);
  } finally { closeSync(fd); }
}
const parse = bytes => { try { return JSON.parse(bytes.toString('utf8')); } catch { return null; } }; // a live log can end in half a line
const has = (bytes, text) => bytes.indexOf(text) !== -1;
// Inside JSON strings quotes are escaped, so these exact pieces only match the log's own structure.
// Returns 'parse', 'tool' (a tool call: only that fact is needed) or nothing (skip).
// The first content block sits near the start of a row, so most rows are decided from their first 4 KB.
const HEAD = 4096;
function claudeKind(bytes) {
  if (bytes.length > HEAD) {
    const head = bytes.subarray(0, HEAD);
    if (has(head, '"type":"tool_result"')) return undefined;
    const text = has(head, '"type":"text"');
    if (text) return 'parse';
    if (has(head, '"type":"tool_use"')) return 'tool';
    if (has(head, '"type":"thinking"') || has(head, '"type":"redacted_thinking"')) return has(bytes, '"type":"text"') ? 'parse' : has(bytes, '"type":"tool_use"') ? 'tool' : undefined;
  }
  if (has(bytes, '"type":"user"')) return has(bytes, '"type":"tool_result"') ? undefined : 'parse';
  if (has(bytes, '"type":"assistant"')) return has(bytes, '"type":"text"') ? 'parse' : has(bytes, '"type":"tool_use"') ? 'tool' : undefined;
  if (has(bytes, '"type":"attachment"') && has(bytes, 'SessionStart')) return 'parse';
}
// The payload type of a Codex row, read from the bytes when it comes first, as Codex writes it.
function codexPayloadType(bytes) {
  const at = bytes.subarray(0, HEAD).indexOf('"payload":{"type":"');
  if (at === -1) return null;
  const start = at + 19;
  const end = bytes.indexOf('"', start);
  return end > start && end - start < 64 ? bytes.toString('latin1', start, end) : null;
}
const modifiedSince = (file, since) => { try { return statSync(file).mtimeMs >= since; } catch { return false; } };
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text ?? '').join('\n') : '';

// A chat is automated when it ran from a script or SDK, or in a system temp folder (test runs).
const automatedEntry = entry => /^sdk/.test(entry ?? '');

// Reading a file and replaying it are split, so files can be read in parallel worker threads and then
// replayed in a fixed order. Extraction keeps only what the replay needs: prompts, reply text and a few flags.
export function extractClaude(file, markers, roots) {
  const hasMark = text => markers.some(marker => text.includes(marker));
  const events = [];
  let cwd;
  for (const bytes of lines(file)) {
    const kind = claudeKind(bytes);
    if (!kind) continue;
    if (kind === 'tool') { if (!has(bytes, '"isSidechain":true')) events.push({ k: 'tool' }); continue; }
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
      else events.push({ k: 'prompt', uuid: row.uuid, text: textOf(content), at: Date.parse(row.timestamp) });
    } else if (row.message?.model !== '<synthetic>' && Array.isArray(content)) {
      events.push({ k: 'reply', uuid: row.uuid, id: row.message.id ?? row.uuid, model: row.message.model, tools: content.some(part => part?.type === 'tool_use'),
        text: content.filter(part => part?.type === 'text').map(part => part.text).join('\n') });
    }
  }
  return { cwd, events };
}

function replayClaude({ cwd, events }, since, turns, seen, hiddenIn) {
  const chat = new Chat('Claude Code', turns, since);
  const first = turns.length;
  for (const event of events) {
    if (event.k === 'tool') { if (chat.turn) chat.turn.tools = true; continue; }
    if (event.k === 'on') { chat.on = true; continue; }
    // Before the duplicate check: a resumed file copies this row, and the new turns still had SimplySay.
    if (event.k === 'meta') { chat.on = true; if (chat.turn) chat.turn.on = true; continue; }
    if (event.uuid) { if (seen.has(event.uuid)) continue; seen.add(event.uuid); }
    if (event.k === 'host') chat.close();
    else if (event.k === 'prompt') chat.prompt(event.text, event.at);
    else if (chat.turn) {
      if (event.model) chat.turn.model = event.model;
      if (event.tools) chat.turn.tools = true;
      chat.say(event.id, event.text);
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
function* codexRows(file) {
  for (const bytes of lines(file)) {
    const head = bytes.length > HEAD ? bytes.subarray(0, HEAD) : bytes; // the row type and payload type come first
    if (has(head, '"type":"response_item"')) {
      const type = codexPayloadType(bytes);
      if (type && type !== 'message') { if (type.endsWith('_call')) yield { type: 'response_item', payload: { type } }; continue; }
    } else if (!has(head, '"type":"session_meta"') && !has(head, '"type":"turn_context"')) continue;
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
      // Subagents have an object source and are left out quietly. codex exec runs and temp folders are automated.
      if (payload?.source && typeof payload.source === 'object') return { subagent: true };
      if (payload?.originator === 'codex_exec' || (payload?.cwd && insideAny(payload.cwd, roots))) return { automated: true };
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
      if (!kinds || kinds.includes('user.text')) events.push({ k: 'prompt', text, at: Date.parse(row.timestamp) });
    } else if (payload.role === 'assistant') events.push({ k: 'reply', id: payload.id ?? row.timestamp, text });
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
    else if (event.k === 'prompt') chat.prompt(event.text, event.at);
    else if (event.k === 'reply') chat.say(event.id, event.text);
  }
  chat.close();
}

// Extract every file, in parallel worker threads when there are many. Results come back in the given order.
const WORKER_FLAG = 'simplysay-stats-worker';
async function extractAll(jobs, markers, roots) {
  const run = ({ host, file }) => (host === 'claude' ? extractClaude : extractCodex)(file, markers, roots);
  let cores = 1;
  try { cores = typeof availableParallelism === 'function' ? availableParallelism() : cpus().length; } catch { /* one */ }
  const count = Math.min(cores - 1, 8, Math.floor(jobs.length / 8));
  if (count < 2) return jobs.map(run);
  const results = new Array(jobs.length);
  let next = 0;
  const workers = [];
  try {
    await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { flag: WORKER_FLAG, markers, roots } });
      workers.push(worker);
      const send = () => { if (next < jobs.length) { const index = next++; worker.postMessage({ index, ...jobs[index] }); } else resolve(); };
      worker.on('message', ({ index, result }) => { results[index] = result; send(); });
      worker.on('error', reject);
      send();
    })));
  } finally { for (const worker of workers) worker.terminate(); }
  return results;
}
if (!isMainThread && workerData?.flag === WORKER_FLAG) {
  parentPort.on('message', ({ index, host, file }) => {
    let result;
    try { result = (host === 'claude' ? extractClaude : extractCodex)(file, workerData.markers, workerData.roots); } catch { result = { events: [] }; }
    parentPort.postMessage({ index, result });
  });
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
  const seen = new Set(); // resumed Claude Code sessions copy old rows into a new file
  // A continued Codex thread carries no AGENTS.md message; it inherits it from its own thread's other files or its base thread.
  const threadFiles = new Map();
  for (const file of codexFiles) { const id = threadId(file); if (id) threadFiles.set(id, [...(threadFiles.get(id) ?? []), file]); }
  const extracted = new Map(jobs.map((job, index) => [job.file, results[index]]));
  const threadOn = new Map();
  const markedThread = id => {
    if (!id) return false;
    if (!threadOn.has(id)) threadOn.set(id, (threadFiles.get(id) ?? []).some(file => (extracted.get(file) ?? extractCodex(file, list, roots)).marked));
    return threadOn.get(id);
  };
  jobs.forEach((job, index) => {
    const result = results[index];
    if (result.automated) { automated++; return; }
    if (result.subagent) return;
    if (job.host === 'claude') replayClaude(result, since, turns, seen, hiddenIn);
    else replayCodex(result, since, turns, () => markedThread(threadId(job.file)) || markedThread(result.base));
  });
  const unsupported = [
    ['OpenCode', join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'opencode', 'opencode.db')],
    ['Gemini CLI', join(home, '.gemini', 'tmp')],
    ['Cursor', join(home, '.cursor')],
  ].filter(([, path]) => existsSync(path)).map(([name]) => name);

  // Scripts and tests send the same prompt again and again. A person rarely does.
  const repeats = new Map();
  for (const turn of turns) repeats.set(turn.text, (repeats.get(turn.text) ?? 0) + 1);
  const kept = [];
  const unique = new Set();
  for (const { text, ...turn } of turns) {
    if (text.trim().length >= 25 && repeats.get(text) > 3 && !/^\s*(<command-name>|\/)/.test(text)) continue; // slash commands are typed by people
    const key = `${turn.host}|${turn.at}|${text.slice(0, 200)}`;
    if (unique.has(key)) continue;
    unique.add(key);
    kept.push(turn);
  }
  const hidden = kept.filter(turn => turn.on === null).length;
  return { turns: kept.filter(turn => turn.on !== null), read, unsupported, hidden, days, automated };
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

export function render({ read, unsupported, hidden = 0, days, automated = 0 }, summary) {
  const out = [];
  const notes = [];
  if (automated) notes.push(`${plural(automated, 'automated chat')} left out: script, SDK and test runs, and chats in temp folders.`);
  if (hidden) notes.push(`${plural(hidden, 'Claude Code prompt')} left out: SimplySay is in a CLAUDE.md file there, and Claude Code does not log that file, so they cannot count as with or without.`);
  if (unsupported.length) notes.push(`Not read: ${unsupported.join(', ')}. ${unsupported.length === 1 ? 'This agent is' : 'These agents are'} not supported yet.`);
  const testLine = 'In our tests, replies with SimplySay had about half the words of replies without it. That is a test result, not your own chats.';
  if (!read.length) {
    out.push('No chat history found for Claude Code or Codex on this computer.');
  } else if (!summary.total) {
    out.push(`No chats to count${days ? ` in the last ${plural(days, 'day')}` : ''} in ${read.join(' or ')}.`);
  } else if (!summary.withCount) {
    out.push(`No chats with SimplySay found in your history since ${date(summary.since)}.`, '', 'Start a new session after setup, use it for a while, and then run this again.');
  } else if (!summary.overall || summary.overall.count < MIN_WITH) {
    const matched = summary.overall?.count ?? 0;
    out.push(`With SimplySay: ${number(summary.withWords)} words to read per prompt (${plural(summary.withCount, 'prompt')}).`, '');
    if (!summary.withoutCount) out.push('No chats without SimplySay are left to compare, so this cannot estimate what you saved.' + (read.includes('Claude Code') ? ' Claude Code deletes chats older than 30 days by default.' : ''));
    else out.push(`Too early to estimate what you saved: ${matched} of ${MIN_WITH} prompts with SimplySay match chats without it on the same agent, model and kind of work.`);
    out.push('', testLine);
  } else {
    const { count, withWords, withoutWords, withoutCount } = summary.overall;
    const change = withoutWords > 0 ? 1 - withWords / withoutWords : -Infinity;
    const percent = Math.round(Math.abs(change) * 100);
    out.push(`SimplySay reading estimate, from your local chat history since ${date(summary.since)}${days ? ` (last ${plural(days, 'day')})` : ''}`, '',
      `Without SimplySay: ${number(withoutWords)} words to read per prompt (${plural(withoutCount, 'prompt')})`,
      `With SimplySay:    ${number(withWords)} words to read per prompt (${plural(count, 'prompt')})`);
    if (change > 0 && percent >= 1) out.push(`About ${percent}% less to read: about ${duration((withoutWords - withWords) * count / WORDS_PER_MINUTE)} saved over ${plural(count, 'prompt')} at ${WORDS_PER_MINUTE} words a minute.`);
    else if (percent < 1) out.push('No reading saved: about the same amount to read with and without SimplySay.');
    else out.push(`No reading saved: ${Number.isFinite(change) ? `about ${percent}% ` : ''}more to read with SimplySay.`);
    if (summary.hosts.length > 1) {
      out.push('');
      for (const host of summary.hosts) out.push(`${host.host}: ${number(host.withoutWords)} words without, ${number(host.withWords)} with (${plural(host.count, 'prompt')})`);
    }
    out.push('', 'This is an estimate. It compares your prompts with and without SimplySay on the same agent, model and kind of work (questions or tool tasks). Different work also changes the numbers.');
    if (count < summary.withCount) notes.push(`${number(summary.withCount - count)} prompts with SimplySay had fewer than ${MIN_WITHOUT} similar prompts without it (same agent, model and kind of work) and are not counted.`);
  }
  if (notes.length) out.push('', ...notes);
  out.push('', 'Nothing was saved or sent. Code blocks, tool output and subagents are not counted.');
  return out.join('\n');
}

export async function main(args = process.argv.slice(2)) {
  let days;
  if (args.length) {
    if (args[0] !== '--days' || !(Number(args[1]) > 0) || args.length !== 2) throw new Error('Usage: stats [--days <number>]');
    days = Number(args[1]);
  }
  const found = await collect({ days });
  return render(found, summarize(found.turns));
}

if (isMainThread && process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().then(text => console.log(text), error => { console.error(error.message); process.exitCode = 1; });
}
