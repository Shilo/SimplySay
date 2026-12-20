#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const fromAgent = /^\s*(\[T3 Code: the agent|Delegated task|\[Historical|Another Claude session|Act as (the|an?) [\w-]+ (sub-?agent|agent)|Context handoff|Background command|Update on pull request)/i;
const notPrompt = /^\s*(<(?!command-name|command-message)|\[Request interrupted|This session is being continued|<command-name>\/(compact|clear)\b)/;
export const countWords = text => (String(text).replace(/```[\s\S]*?(```|$)/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’./_-]*/gu) ?? []).length;

// One turn is one prompt from the person and every text message the agent showed before the next prompt.
class Chat {
  constructor(host, turns, since) { Object.assign(this, { host, turns, since, on: false, turn: null, model: undefined, agentChat: false, prompts: 0 }); }
  prompt(text, at) {
    if (notPrompt.test(text)) return;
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
// keep(line) can skip a line before the costly parse. Claude Code logs can be gigabytes.
function* rows(file, keep = () => true) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split('\n')) {
    if (!line.trim() || !keep(line)) continue;
    try { yield JSON.parse(line); } catch { /* a live log can end in half a line */ }
  }
}
// Inside JSON strings quotes are escaped, so these exact pieces only match the log's own structure.
const claudeLine = line => line.includes('"type":"user"') ? !line.includes('"type":"tool_result"')
  : line.includes('"type":"assistant"') ? line.includes('"type":"text"') || line.includes('"type":"tool_use"')
    : line.includes('"type":"attachment"') && line.includes('SessionStart');
const modifiedSince = (file, since) => { try { return statSync(file).mtimeMs >= since; } catch { return false; } };
const textOf = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text ?? '').join('\n') : '';

function readClaude(folder, since, hasMark, turns) {
  const seen = new Set(); // resumed sessions copy old rows into a new file
  let files = 0;
  for (const file of walk(folder)) {
    if (!modifiedSince(file, since)) continue;
    files++;
    const chat = new Chat('Claude Code', turns, since);
    for (const row of rows(file, claudeLine)) {
      if (!row || row.isSidechain || /^sdk/.test(row.entrypoint ?? '')) continue;
      if (row.type === 'attachment' && row.attachment?.hookEvent === 'SessionStart' && hasMark(JSON.stringify(row.attachment))) chat.on = true;
      if (row.type !== 'user' && row.type !== 'assistant') continue;
      if (row.uuid) { if (seen.has(row.uuid)) continue; seen.add(row.uuid); }
      const content = row.message?.content;
      if (row.type === 'user') {
        if (row.isMeta) { if (hasMark(textOf(content))) { chat.on = true; if (chat.turn) chat.turn.on = true; } continue; } // the /simplysay skill text, right after the prompt that called it
        if (row.isCompactSummary || (Array.isArray(content) && content.some(part => part?.type === 'tool_result'))) continue;
        if (row.origin?.kind && row.origin.kind !== 'human') continue;
        chat.prompt(textOf(content), Date.parse(row.timestamp));
      } else if (chat.turn && row.message?.model !== '<synthetic>' && Array.isArray(content)) {
        if (row.message.model) chat.turn.model = row.message.model;
        if (content.some(part => part?.type === 'tool_use')) chat.turn.tools = true;
        chat.say(row.message.id ?? row.uuid, content.filter(part => part?.type === 'text').map(part => part.text).join('\n'));
      }
    }
    chat.close();
  }
  return files;
}

const threadId = file => basename(file).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
const agentsMessage = payload => payload?.type === 'message' && payload.role === 'user' && textOf(payload.content).startsWith('# AGENTS.md');

function readCodex(folder, since, hasMark, turns) {
  const all = walk(folder);
  const threadOn = new Map();
  // A continued thread carries no AGENTS.md message; it inherits it from the thread's other files.
  const inherited = id => {
    if (!threadOn.has(id)) {
      threadOn.set(id, all.some(file => threadId(file) === id && [...rows(file)].some(row => row?.type === 'response_item' && agentsMessage(row.payload) && hasMark(textOf(row.payload.content)))));
    }
    return threadOn.get(id);
  };
  let files = 0;
  for (const file of all) {
    if (!modifiedSince(file, since)) continue;
    files++;
    const chat = new Chat('Codex', turns, since);
    for (const row of rows(file)) {
      const { type, payload } = row ?? {};
      if (type === 'session_meta') {
        // Subagents have an object source; codex exec runs are scripts, not a person reading.
        if ((payload?.source && typeof payload.source === 'object') || payload?.originator === 'codex_exec') { chat.turn = null; break; }
        if (payload?.history_base) chat.on = inherited(threadId(file));
      }
      if (type === 'turn_context' && payload?.model) { chat.model = payload.model; if (chat.turn) chat.turn.model = payload.model; }
      if (type !== 'response_item' || !payload) continue;
      if (/_call$/.test(payload.type ?? '') && chat.turn) chat.turn.tools = true;
      if (payload.type !== 'message') continue;
      const text = textOf(payload.content);
      if (payload.role === 'user') {
        if (agentsMessage(payload)) { chat.on = hasMark(text); continue; }
        const kinds = payload.internal_chat_message_metadata_passthrough?.content_item_kinds;
        if (!kinds || kinds.includes('user.text')) chat.prompt(text, Date.parse(row.timestamp));
      } else if (payload.role === 'assistant') chat.say(payload.id ?? row.timestamp, text);
    }
    chat.close();
  }
  return files;
}

export function collect({ home = homedir(), env = process.env, days, now = Date.now(), markers } = {}) {
  const since = days ? now - days * 864e5 : -Infinity;
  const list = (markers ?? [...releasedMarkers, packageMarker()]).filter(Boolean);
  const hasMark = text => list.some(marker => text.includes(marker));
  const turns = [];
  const claudeDir = join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects');
  const codexDir = join(env.CODEX_HOME || join(home, '.codex'), 'sessions');
  const read = [];
  if (readClaude(claudeDir, since, hasMark, turns)) read.push('Claude Code');
  if (readCodex(codexDir, since, hasMark, turns)) read.push('Codex');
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
    if (text.trim().length >= 25 && repeats.get(text) > 3) continue;
    const key = `${turn.host}|${turn.at}|${text.slice(0, 200)}`;
    if (unique.has(key)) continue;
    unique.add(key);
    kept.push(turn);
  }
  return { turns: kept, read, unsupported };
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
    since: turns.length ? Math.min(...turns.map(turn => turn.at)) : NaN,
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

export function render({ read, unsupported }, summary) {
  const out = [];
  const notes = [];
  if (unsupported.length) notes.push(`Not read: ${unsupported.join(', ')}. ${unsupported.length === 1 ? 'This agent is' : 'These agents are'} not supported yet.`);
  const testLine = 'In our tests, replies with SimplySay had about half the words of replies without it. That is a test result, not your own chats.';
  if (!read.length || !summary.total) {
    out.push('No chat history found for Claude Code or Codex on this computer.');
  } else if (!summary.withCount) {
    out.push(`No chats with SimplySay found in your history since ${date(summary.since)}.`, '', 'Start a new session after setup, use it for a while, and then run this again.');
  } else if (!summary.overall || summary.overall.count < MIN_WITH) {
    const matched = summary.overall?.count ?? 0;
    out.push(`With SimplySay: ${number(summary.withWords)} words to read per prompt (${plural(summary.withCount, 'prompt')}).`, '');
    if (!summary.withoutCount) out.push('No chats without SimplySay are left to compare, so this cannot estimate what you saved. Claude Code deletes chats older than 30 days by default.');
    else out.push(`Too early to estimate what you saved: ${matched} of ${MIN_WITH} prompts with SimplySay match chats without it on the same agent, model and kind of work.`);
    out.push('', testLine);
  } else {
    const { count, withWords, withoutWords, withoutCount } = summary.overall;
    const change = 1 - withWords / withoutWords;
    out.push(`SimplySay reading estimate, from your local chat history since ${date(summary.since)}`, '',
      `Without SimplySay: ${number(withoutWords)} words to read per prompt (${plural(withoutCount, 'prompt')})`,
      `With SimplySay:    ${number(withWords)} words to read per prompt (${plural(count, 'prompt')})`);
    if (change > 0) out.push(`About ${Math.round(change * 100)}% less to read: about ${duration((withoutWords - withWords) * count / WORDS_PER_MINUTE)} saved over ${plural(count, 'prompt')} at ${WORDS_PER_MINUTE} words a minute.`);
    else out.push(`No reading saved: about ${Math.round(-change * 100)}% more to read with SimplySay.`);
    if (summary.hosts.length > 1) {
      out.push('');
      for (const host of summary.hosts) out.push(`${host.host}: ${number(host.withoutWords)} words without, ${number(host.withWords)} with (${plural(host.count, 'prompt')})`);
    }
    out.push('', 'This is an estimate. It compares your prompts with and without SimplySay on the same agent, model and kind of work (questions or tool tasks). Different work also changes the numbers.');
    if (count < summary.withCount) notes.push(`${number(summary.withCount - count)} prompts with SimplySay had no similar chats without it and are not counted.`);
  }
  if (notes.length) out.push('', ...notes);
  out.push('', 'Nothing was saved or sent. Code blocks, tool output and subagents are not counted.');
  return out.join('\n');
}

export function main(args = process.argv.slice(2)) {
  let days;
  if (args.length) {
    if (args[0] !== '--days' || !(Number(args[1]) > 0) || args.length !== 2) throw new Error('Usage: stats [--days <number>]');
    days = Number(args[1]);
  }
  const found = collect({ days });
  return render(found, summarize(found.turns));
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try { console.log(main()); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
