#!/usr/bin/env node
// Estimates how much less a person reads with SimplySay, from the chat logs their agents already keep.
// Reads only. Writes nothing, keeps nothing and sends nothing off the computer.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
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
// keep(line) can skip a line before the costly parse. Claude Code logs can be gigabytes.
// Read in pieces, so a file larger than the biggest string Node can hold is still read.
function* lines(file) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return; }
  try {
    // Pieces of a line that spans chunks are joined once, at its end, so a huge line costs no repeated copies.
    let parts = [];
    for (;;) {
      const chunk = Buffer.allocUnsafe(1 << 20); // new each time: parts may still point into the last one
      const size = readSync(fd, chunk, 0, chunk.length, null);
      if (!size) break;
      let start = 0;
      for (let end; (end = chunk.indexOf(10, start)) !== -1 && end < size; start = end + 1) {
        if (!parts.length) { yield chunk.toString('utf8', start, end); continue; }
        parts.push(chunk.subarray(start, end));
        yield Buffer.concat(parts).toString('utf8');
        parts = [];
      }
      if (start < size) parts.push(chunk.subarray(start, size));
    }
    if (parts.length) yield Buffer.concat(parts).toString('utf8');
  } finally { closeSync(fd); }
}
function* rows(file, keep = () => true) {
  for (const line of lines(file)) {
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

function readClaude(folder, since, hasMark, turns, hiddenIn) {
  const seen = new Set(); // resumed sessions copy old rows into a new file
  let files = 0;
  for (const file of walk(folder)) {
    files++; // found, even if too old for --days
    if (!modifiedSince(file, since)) continue;
    const chat = new Chat('Claude Code', turns, since);
    const first = turns.length;
    let hidden = false;
    for (const row of rows(file, claudeLine)) {
      if (!row || row.isSidechain || /^sdk/.test(row.entrypoint ?? '')) continue;
      if (row.cwd && !hidden) hidden = hiddenIn(row.cwd);
      if (row.type === 'attachment' && row.attachment?.hookEvent === 'SessionStart' && hasMark(JSON.stringify(row.attachment))) chat.on = true;
      if (row.type !== 'user' && row.type !== 'assistant') continue;
      const content = row.message?.content;
      // Before the duplicate check: a resumed file copies this row, and the new turns still had SimplySay.
      if (row.type === 'user' && row.isMeta) { if (hasMark(textOf(content))) { chat.on = true; if (chat.turn) chat.turn.on = true; } continue; } // the /simplysay skill text, right after the prompt that called it
      if (row.uuid) { if (seen.has(row.uuid)) continue; seen.add(row.uuid); }
      if (row.type === 'user') {
        if (row.isCompactSummary || (Array.isArray(content) && content.some(part => part?.type === 'tool_result'))) continue;
        if (row.origin?.kind && row.origin.kind !== 'human') { chat.close(); continue; }
        chat.prompt(textOf(content), Date.parse(row.timestamp));
      } else if (chat.turn && row.message?.model !== '<synthetic>' && Array.isArray(content)) {
        if (row.message.model) chat.turn.model = row.message.model;
        if (content.some(part => part?.type === 'tool_use')) chat.turn.tools = true;
        chat.say(row.message.id ?? row.uuid, content.filter(part => part?.type === 'text').map(part => part.text).join('\n'));
      }
    }
    chat.close();
    // SimplySay in a CLAUDE.md leaves no trace in the log, so "without" is unknown for these turns.
    if (hidden) for (let i = first; i < turns.length; i++) if (!turns[i].on) turns[i].on = null;
  }
  return files;
}

const threadId = file => basename(file).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
// Instructions Codex sends as a user message: AGENTS.md, or <user_instructions> in older versions.
const agentsMessage = payload => payload?.type === 'message' && payload.role === 'user' && /^(# AGENTS\.md|<user_instructions>)/.test(textOf(payload.content));

function readCodex(folders, since, hasMark, turns) {
  const all = folders.flatMap(walk);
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
    files++; // found, even if too old for --days
    if (!modifiedSince(file, since)) continue;
    const chat = new Chat('Codex', turns, since);
    for (const row of rows(file)) {
      const { type, payload } = row ?? {};
      if (type === 'session_meta') {
        // Subagents have an object source; codex exec runs are scripts, not a person reading.
        if ((payload?.source && typeof payload.source === 'object') || payload?.originator === 'codex_exec') { chat.turn = null; break; }
        if (payload?.history_base) chat.on = inherited(threadId(file)) || (!!payload.history_base.thread_id && inherited(payload.history_base.thread_id));
      }
      // The next turn's context can arrive before its prompt, so never relabel a turn that already has replies.
      if (type === 'turn_context' && payload?.model) { chat.model = payload.model; if (chat.turn && !chat.turn.messages.size) chat.turn.model = payload.model; }
      if (type !== 'response_item' || !payload) continue;
      if (/_call$/.test(payload.type ?? '') && chat.turn) chat.turn.tools = true;
      if (payload.type !== 'message') continue;
      const text = textOf(payload.content);
      if (payload.role === 'user') {
        if (agentsMessage(payload)) { if (hasMark(text)) chat.on = true; continue; } // a later instructions message without the text must not undo it
        if (/^\s*<skill\b/.test(text)) { if (hasMark(text)) { chat.on = true; if (chat.turn) chat.turn.on = true; } continue; } // $simplysay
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
  const codexHome = env.CODEX_HOME || join(home, '.codex');
  const read = [];
  // Projects where a CLAUDE.md holds SimplySay now. Claude Code does not log that file.
  const holds = path => { try { const text = readFileSync(path, 'utf8'); return text.includes('<!-- simplysay:begin') || hasMark(text); } catch { return false; } };
  const global = holds(join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'CLAUDE.md'));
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
  if (readClaude(claudeDir, since, hasMark, turns, hiddenIn)) read.push('Claude Code');
  if (readCodex([join(codexHome, 'sessions'), join(codexHome, 'archived_sessions')], since, hasMark, turns)) read.push('Codex');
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
  return { turns: kept.filter(turn => turn.on !== null), read, unsupported, hidden, days };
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

export function render({ read, unsupported, hidden = 0, days }, summary) {
  const out = [];
  const notes = [];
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
