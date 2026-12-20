// Checks the stats command on small fake logs written here. It never reads real chats.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as zlib from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { startedByAgent, OPENCODE_PLUGIN_FIRST, BUDGET, settle, probeCodex, extractCodex, canReadZstd, sqliteUsable, extractCodexZst, extractCodexZstHead, collect, timeComparison, TIME_SCALE, decideOn, installWindows, loadSqlite, readCopilot, readCursorCli, readCursorIde, readGrok, readKiro, holdsSimplySay, readOthers, limits, readAntigravity, readCline, replayEvents, readGemini, readOpenCode, countWords, duration, measure, READING_RATE, firstSentence, insideAny, lastRun, releasedMarkers, render, summarize, tempRoots, unicodeOutput } from '../../skills/simplysay-stats/stats.mjs';
import { availableParallelism } from 'node:os';

const script = fileURLToPath(new URL('../../skills/simplysay-stats/stats.mjs', import.meta.url));
const MARK = releasedMarkers[0];
const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const day = Date.parse('2026-12-01T00:00:00Z');
let clock = 0;
const at = () => new Date(day + (clock++) * 60e3).toISOString();

function box() {
  const home = mkdtempSync(join(tmpdir(), 'simplysay-stats-'));
  const write = (path, lines) => {
    const file = join(home, ...path);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, lines.map(line => typeof line === 'string' ? line : JSON.stringify(line)).join('\n') + '\n');
    return file;
  };
  return { home, write, done: () => rmSync(home, { recursive: true, force: true }) };
}

// Claude Code rows
let uid = 0;
const cUser = (text, extra = {}) => ({ type: 'user', uuid: `u${uid++}`, timestamp: at(), entrypoint: 'cli', message: { role: 'user', content: text }, ...extra });
const cText = (text, extra = {}) => ({ type: 'assistant', uuid: `u${uid++}`, timestamp: at(), message: { id: `m${uid}`, model: extra.model ?? 'claude-opus-5-5', content: [{ type: 'text', text }] }, ...extra.row });
const cTool = (model = 'claude-opus-5-5') => ({ type: 'assistant', uuid: `u${uid++}`, timestamp: at(), message: { id: `m${uid}`, model, content: [{ type: 'tool_use', id: `t${uid}`, name: 'Bash', input: { command: 'ls' } }] } });
const cResult = () => ({ type: 'user', uuid: `u${uid++}`, timestamp: at(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: words(500) }] } });
const cHook = (text, hookEvent = 'SessionStart') => ({ type: 'attachment', uuid: `u${uid++}`, timestamp: at(), attachment: { type: 'hook_success', hookEvent, hookName: hookEvent + ':startup', stdout: text, content: text } });
const claudeSession = (on, count, replyWords, { model, prefix = 'question' } = {}) => [
  ...(on ? [cHook(`# SimplySay\n\n${MARK} More text.`)] : []),
  ...Array.from({ length: count }, (_, i) => [cUser(`${prefix} ${i}`), cText(words(replyWords), { model })]).flat(),
];

// Codex rows
const xMeta = (extra = {}) => ({ type: 'session_meta', timestamp: at(), payload: { id: 'x', cwd: '/work', originator: 'codex_cli_rs', source: 'cli', ...extra } });
const xContext = model => ({ type: 'turn_context', timestamp: at(), payload: { model } });
const xMessage = (role, text) => ({ type: 'response_item', timestamp: at(), payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });
const xAgents = on => xMessage('user', `# AGENTS.md instructions for /work\n\n<INSTRUCTIONS>\n${on ? MARK : 'Be nice.'}\n</INSTRUCTIONS>`);
const xCall = () => ({ type: 'response_item', timestamp: at(), payload: { type: 'function_call', name: 'shell', arguments: '{}' } });
const codexSession = (on, count, replyWords, model = 'gpt-6.2-sol') => [
  xMeta(), xContext(model), xAgents(on),
  ...Array.from({ length: count }, (_, i) => [xMessage('user', `task ${i}`), xCall(), xMessage('assistant', words(replyWords))]).flat(),
];
const codexPath = (id, dd = '01') => ['.codex', 'sessions', '2026', '12', dd, `rollout-2026-12-${dd}T00-00-00-${id}.jsonl`];
const ids = ['0199a000-0000-7000-8000-000000000001', '0199a000-0000-7000-8000-000000000002', '0199a000-0000-7000-8000-000000000003', '0199a000-0000-7000-8000-000000000004'];

// Several chats (sessions) of the same kind: the estimate needs prompts from at least 5 chats with SimplySay.
const claudeChats = (b, on, files, perFile, replyWords, options) => {
  for (let i = 0; i < files; i++) b.write(['.claude', 'projects', 'p', `${on ? 'on' : 'off'}${i}.jsonl`], claudeSession(on, perFile, replyWords, options));
};
// Turns made by hand, for the math. Each turn is its own chat unless a session is given.
let sid = 0;
const turn = (host, on, read, extra = {}) => ({ host, on, model: 'm', kind: 'task', tools: 1, at: day, read, code: 0, cjk: 0, session: sid++, ...extra });
const flat = text => text.replace(/\s+/g, ' '); // wrapped lines joined, for matching sentences
const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));

// The fake homes live in the system temp folder, so the temp-folder filter is turned off here and tested on its own.
const run = async home => collect({ home, env: {}, now: day + 864e5 * 30, temp: [] });
const report = async home => { const found = await run(home); return render(found, summarize(found.turns)); };

test('Claude Code: compares chats with and without SimplySay and shows the saving', async () => {
  const b = box();
  try {
    claudeChats(b, false, 6, 5, 100);
    claudeChats(b, true, 5, 4, 40);
    const found = (await run(b.home));
    assert.deepEqual(found.read, ['Claude Code']);
    const summary = summarize(found.turns);
    assert.equal(summary.overall.count, 20);
    assert.equal(summary.overall.sessions, 5);
    assert.equal(summary.overall.withoutWords, 100);
    assert.equal(summary.overall.withWords, 40);
    const text = render(found, summary, { unicode: true });
    assert.equal(text, [
      `[${'█'.repeat(16)}${' '.repeat(24)}]`,
      '',
      '40% reading time (estimate)', // every chat gives the same number, so no range; one agent, so no agent line
      '',
      'Time saved',
      '- 5 minutes (estimate)',
      '- 1,200 fewer words',
      '- Enough time to brew a cup of tea.',
      '',
      'Prompts calculated',
      '- With SimplySay: 20',
      '- Without SimplySay: 30',
    ].join('\n'));
  } finally { b.done(); }
});

test('Claude Code: progress messages and code blocks count, tools, subagents and non-person rows do not', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 's.jsonl'], [
      cHook(`${MARK}`),
      cUser('please fix it'),
      cText('Looking now.'), // 2 words of progress
      cTool(), cResult(),
      cText('Fixed it.\n```js\nconst a = 1; const b = 2;\n```'), // 2 words, and 6 words of code also count (people read code too)
      cUser('<system-reminder>not a person</system-reminder>'),
      cText(words(50), { row: { isSidechain: true } }),
      cUser('Summary of earlier chat', { isCompactSummary: true }),
      cUser(`${MARK} pasted by the skill`, { isMeta: true }),
      { ...cText(words(70)), message: { id: 'syn', model: '<synthetic>', content: [{ type: 'text', text: words(70) }] } },
      '{"type":"assistant","message":{"content":[{"type":"text","text":"half a li',
    ]);
    b.write(['.claude', 'projects', 'p', 'subagents', 'agent-1.jsonl'], claudeSession(true, 5, 300));
    b.write(['.claude', 'projects', 'p', 'sdk.jsonl'], claudeSession(false, 5, 300).map(row => ({ ...row, entrypoint: 'sdk-cli' })));
    const { turns } = (await run(b.home));
    assert.equal(turns.length, 1);
    assert.deepEqual(turns[0], { host: 'Claude Code', session: 0, on: true, model: 'claude-opus-5-5', kind: 'task', tools: 1, at: turns[0].at, read: 10, code: 6, cjk: 0 });
  } finally { b.done(); }
});

test('Claude Code: only SessionStart hook output or the skill text marks a chat as with SimplySay', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'a.jsonl'], [cHook(MARK, 'PostToolUse'), cUser(`Why does ${MARK} appear here?`), cText('Because.')]);
    b.write(['.claude', 'projects', 'p', 'b.jsonl'], [cUser('/simplysay explain', {}), cUser(`# SimplySay\n${MARK}`, { isMeta: true }), cText('Short answer.')]);
    const turns = (await run(b.home)).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.on), [false, true]);
  } finally { b.done(); }
});

test('Claude Code: resumed sessions are counted once, and a question a person repeats still counts', async () => {
  const b = box();
  try {
    const rows = claudeSession(false, 3, 10);
    b.write(['.claude', 'projects', 'p', 'first.jsonl'], rows);
    b.write(['.claude', 'projects', 'p', 'resumed.jsonl'], rows);
    const weekly = 'Summarize the changes on the current branch for the weekly report please.';
    b.write(['.claude', 'projects', 'q', 'bot.jsonl'], Array.from({ length: 4 }, () => [cUser(weekly), cText('done')]).flat());
    assert.equal((await run(b.home)).turns.length, 7);
  } finally { b.done(); }
});

test('Chats started by another agent are left out', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'child.jsonl'], [cUser('Delegated task: review the diff'), cText(words(400)), cUser('one more thing'), cText(words(400))]);
    b.write(['.claude', 'projects', 'p', 'main.jsonl'], [cUser('hi'), cText('hello'), cUser('[T3 Code: the agent finished]'), cText(words(30)), cUser('thanks'), cText('ok')]);
    const turns = (await run(b.home)).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.read), [1, 1]);
  } finally { b.done(); }
});

test('Codex: the AGENTS.md message marks the chat, continued threads inherit it, subagents and exec runs are left out', async () => {
  const b = box();
  try {
    b.write(codexPath(ids[0]), codexSession(false, 12, 90));
    b.write(codexPath(ids[1]), codexSession(true, 10, 30));
    b.write(codexPath(ids[1], '02'), [xMeta({ history_base: 'x' }), xContext('gpt-6.2-sol'), ...Array.from({ length: 10 }, (_, i) => [xMessage('user', `more ${i}`), xCall(), xMessage('assistant', words(30))]).flat()]);
    b.write(codexPath(ids[2]), [xMeta({ source: { subagent: 'review' } }), ...codexSession(true, 5, 500).slice(1)]);
    b.write(codexPath(ids[3]), [xMeta({ originator: 'codex_exec' }), ...codexSession(false, 5, 500).slice(1)]);
    const found = (await run(b.home));
    assert.deepEqual(found.read, ['Codex']);
    const summary = summarize(found.turns);
    assert.equal(summary.withCount, 20);
    assert.equal(summary.withoutCount, 12);
    assert.deepEqual([summary.overall.withoutWords, summary.overall.withWords], [90, 30]);
    assert.ok(found.turns.every(turn => turn.kind === 'task' && turn.model === 'gpt-6.2-sol'));
  } finally { b.done(); }
});

test('Only the same agent, model and kind of work are compared', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 100, { model: 'claude-sonnet-5-5' }));
    b.write(['.claude', 'projects', 'p', 'on.jsonl'], claudeSession(true, 25, 40));
    const text = (await report(b.home));
    assert.match(flat(text), /^Not enough data yet - So far: 0 comparable prompts in 0 chats with SimplySay\. It needs 20 prompts in 5 chats$/);
    assert.doesNotMatch(text, /less to read/);
  } finally { b.done(); }
});

test('Messages for no history, no SimplySay chats, nothing to compare and more reading', async () => {
  const b = box();
  try {
    assert.equal((await report(b.home)), 'No chat history found');
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 3, 100));
    assert.match((await report(b.home)), /So far: 0 comparable prompts in 0 chats/);
    rmSync(join(b.home, '.claude', 'projects', 'p', 'off.jsonl'));
    claudeChats(b, true, 5, 5, 40);
    const nothing = (await report(b.home));
    assert.match(nothing, /There are no chats without SimplySay left to compare with$/);
    assert.doesNotMatch(nothing, /saved|%/);
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 20));
    const more = await report(b.home);
    assert.match(more, /^> Replies were not shorter with SimplySay\. This often improves with\n> more chats\.\n\n\[█{40}\]\n\n200% reading time \(estimate\)\n\nTime lost\n- 2 minutes \(estimate\)\n- [56]00 more words\n\n/); // the bar is capped at full
    assert.doesNotMatch(more, /saved/);
  } finally { b.done(); }
});

test('Unsupported agents are named, not read', async () => {
  const b = box();
  try {
    b.write(['.local', 'share', 'opencode', 'opencode.db'], ['not a database']);
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 3, 100));
    assert.match((await report(b.home)), /\n- Not included: OpenCode$/);
  } finally { b.done(); }
});

test('The command writes nothing and uses no network module', async () => {
  const b = box();
  try {
    claudeChats(b, false, 6, 5, 100);
    claudeChats(b, true, 5, 4, 40);
    const list = dir => readdirSync(dir, { recursive: true }).sort().map(name => [name, statSync(join(dir, name)).mtimeMs]);
    const before = list(b.home);
    const output = execFileSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, HOME: b.home, USERPROFILE: b.home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '' } });
    assert.match(output, /^\[█{16} {24}\]\n\n40% reading time \(estimate\)\n\nTime saved\n- 5 minutes \(estimate\)\n- 1,200 fewer words\n- Enough time to brew a cup of tea\.\n\n/);
    assert.deepEqual(list(b.home), before);
    const imports = [...readFileSync(script, 'utf8').matchAll(/from '([^']+)'/g)].map(match => match[1]).sort();
    assert.deepEqual(imports, ['node:fs', 'node:os', 'node:path', 'node:url', 'node:worker_threads', 'node:zlib']);
  } finally { b.done(); }
});

test('Every released text is found, including the one in this package', async () => {
  const skill = readFileSync(new URL('../../skills/simplysay/SKILL.md', import.meta.url), 'utf8');
  const first = firstSentence(skill);
  assert.ok(first && first.length > 15, 'The skill text must start with a sentence');
  assert.ok(releasedMarkers.includes(first), `Add "${first}" to releasedMarkers in skills/simplysay-stats/stats.mjs when this text ships, so older chats are still found after the next change.`);
});

test('Word counts and durations', async () => {
  assert.equal(countWords("Don't run it. See docs/x.md, v2.1 and 3 files.\n```\ncode here\n```"), 9);
  // Paths, URLs and numbers are one word each, as a reader sees them. Link targets and list numbers are not read.
  assert.equal(countWords('Open src/file.ts:42 and C:\\Users\\pat\\notes.md or https://example.com/a/b'), 6);
  assert.equal(countWords('See [the docs](https://example.com/docs "Docs") for 1,234 rows.'), 6);
  assert.equal(countWords('1. First step\n2) Second step\n- Third step\n* Fourth'), 7);
  assert.equal(countWords('Before — after – then'), 3);
  assert.equal(countWords('| a | b |\n| --- | --- |\n## Title'), 3);
  // A fence opens only at the start of a line. An open fence runs to the end, as Markdown shows it.
  assert.equal(countWords('Type ```js``` to start a block.'), 6);
  assert.deepEqual(measure('Run:\n```sh\nnpm test --watch\n'), { words: 1, code: 3, cjk: 0 });
  assert.deepEqual(measure('One\n```\na b\n```\nTwo three'), { words: 3, code: 2, cjk: 0 });
  assert.equal(duration(0.4), 'less than a minute');
  assert.equal(duration(1), '1 minute');
  assert.equal(duration(59), '59 minutes');
  assert.equal(duration(434), '7 hours 10 minutes');
  assert.equal(duration(120), '2 hours');
});

test('Claude Code: IDE context keeps the prompt, host notifications end the turn, and this command is not counted', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 's.jsonl'], [
      cUser('first question'), cText(words(10)),
      cUser([{ type: 'text', text: '<ide_opened_file>The user opened a.js</ide_opened_file>' }, { type: 'text', text: 'second question' }]), cText(words(50)),
      cUser('<task-notification>done</task-notification>', { origin: { kind: 'task-notification' } }), cText(words(80)),
      cUser('<command-name>/simplysay-stats</command-name>'), cText(words(100)),
    ]);
    const turns = (await run(b.home)).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.read), [10, 50]);
  } finally { b.done(); }
});

test('Claude Code: a resumed file keeps the /simplysay activation for its new turns', async () => {
  const b = box();
  try {
    const old = [cUser('/simplysay hi'), cUser(`${MARK}`, { isMeta: true }), cText('short')];
    b.write(['.claude', 'projects', 'p', 'a-first.jsonl'], old);
    b.write(['.claude', 'projects', 'p', 'b-resumed.jsonl'], [...old, cUser('new question'), cText('new answer')]);
    assert.deepEqual((await run(b.home)).turns.map(turn => turn.on), [true, true]);
  } finally { b.done(); }
});

test('Claude Code: chats in a project whose CLAUDE.md holds SimplySay are left out and named', async () => {
  const b = box();
  try {
    const project = join(b.home, 'work');
    b.write(['work', 'CLAUDE.md'], ['# Rules', `<!-- simplysay:begin new ${'a'.repeat(64)} -->`, MARK, '<!-- simplysay:end -->']);
    b.write(['.claude', 'projects', 'p', 'hidden.jsonl'], claudeSession(false, 5, 40).map(row => ({ ...row, cwd: project })));
    b.write(['.claude', 'projects', 'p', 'plugin.jsonl'], claudeSession(true, 2, 40).map(row => ({ ...row, cwd: project })));
    const found = (await run(b.home));
    assert.equal(found.hidden, 5);
    assert.deepEqual(found.turns.map(turn => turn.on), [true, true]);
    assert.match(flat(render(found, summarize(found.turns))), /- Not counted: 5 prompts with SimplySay in CLAUDE\.md$/);
  } finally { b.done(); }
});

test('Codex: a continued thread inherits only from files that started before it, never from itself or later files', async () => {
  const b = box();
  try {
    const file = time => ['.codex', 'sessions', '2026', '12', '01', `rollout-2026-12-01T${time}-${ids[0]}.jsonl`];
    const base = { history_base: { thread_id: ids[0], end_ordinal_exclusive: 3 } };
    b.write(file('10-00-00'), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'first'), xMessage('assistant', 'a')]);
    // The continuation turns SimplySay on in its own later instructions message: its earlier prompt stays off.
    b.write(file('11-00-00'), [xMeta(base), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'before'), xMessage('assistant', 'b'), xAgents(true), xMessage('user', 'after'), xMessage('assistant', 'c')]);
    // A later file of the same thread with SimplySay does not change the files before it.
    b.write(file('12-00-00'), [xMeta(base), xContext('gpt-6.2-sol'), xAgents(true), xMessage('user', 'later'), xMessage('assistant', 'd')]);
    const turns = (await run(b.home)).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.on), [false, false, true, true]);
  } finally { b.done(); }
});

test('Codex: a model switch does not relabel the earlier reply', async () => {
  const b = box();
  try {
    b.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(true), xMessage('user', 'one'), xMessage('assistant', 'a b'), xContext('gpt-6.3-astra'), xMessage('user', 'two'), xMessage('assistant', 'c')]);
    assert.deepEqual((await run(b.home)).turns.sort((x, y) => x.at - y.at).map(turn => turn.model), ['gpt-6.2-sol', 'gpt-6.3-astra']);
  } finally { b.done(); }
});

test('Codex: forks inherit from their base thread, archived chats are read, and $simplysay marks the chat', async () => {
  const b = box();
  try {
    b.write(['.codex', 'archived_sessions', `rollout-2026-12-01T00-00-00-${ids[0]}.jsonl`], codexSession(true, 1, 5));
    b.write(codexPath(ids[1]), [xMeta({ history_base: { thread_id: ids[0], end_ordinal_exclusive: 3 } }), xContext('gpt-6.2-sol'), xMessage('user', 'fork'), xMessage('assistant', 'ok')]);
    b.write(codexPath(ids[2]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', '$simplysay go'), xMessage('user', `<skill>\n${MARK}\n</skill>`), xMessage('assistant', 'done')]);
    const turns = (await run(b.home)).turns;
    assert.equal(turns.length, 3);
    assert.ok(turns.every(turn => turn.on));
  } finally { b.done(); }
});

test('A very long line and a large history are handled', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'big.jsonl'], [cUser('q'), cText(words(250000))]);
    assert.equal((await run(b.home)).turns[0].read, 250000);
  } finally { b.done(); }
  const lots = many(200000, i => turn('Codex', i % 2 === 0, 10 + (i % 7), { at: day + i, session: i % 5000 }));
  const started = Date.now();
  const summary = summarize(lots);
  assert.equal(summary.overall.count, 100000);
  assert.ok(Date.now() - started < 3000, 'the range is quick on a large history');
});

test('Odd results read plainly: no Infinity, no "0% less", and nothing to compare', async () => {
  const found = { read: ['Codex'], unsupported: [] };
  const turns = (on, count, read) => many(count, () => turn('Codex', on, read));
  assert.match(render(found, summarize([...turns(false, 20, 0), ...turns(true, 20, 30)])), /^> Replies were not shorter with SimplySay\. This often improves with\n> more chats\.\n\n\[█{40}\]\n\nMore reading time \(estimate\)\n\nTime lost\n- 2 minutes \(estimate\)\n- [56]00 more words\n\n/);
  assert.match(render(found, summarize([...turns(false, 20, 100), ...turns(true, 20, 100)])), /^> Replies were not shorter with SimplySay\. This often improves with\n> more chats\.\n\n\[█{40}\]\n\n100% reading time \(estimate\)\n/);
  assert.match(render(found, summarize([...turns(false, 20, 0), ...turns(true, 20, 0)])), /^> Replies were not shorter with SimplySay\. This often improves with\n> more chats\.\n\n\[█{40}\]\n\n100% reading time \(estimate\)\n/);
  const nothing = render(found, summarize(turns(true, 20, 30)));
  assert.match(nothing, /There are no chats without SimplySay left to compare with$/);
});

test('The simplysay stats entry point and --days', async () => {
  const tool = fileURLToPath(new URL('../../simplysay.mjs', import.meta.url));
  const b = box();
  try {
    const env = { ...process.env, HOME: b.home, USERPROFILE: b.home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '', XDG_CONFIG_HOME: '', APPDATA: join(b.home, 'Roaming'), GEMINI_CLI_HOME: '', COPILOT_HOME: '', OPENCODE_DB: '' };
    assert.match(execFileSync(process.execPath, [tool, 'stats', '--days', '7'], { encoding: 'utf8', env }), /No chat history found/);
    assert.throws(() => execFileSync(process.execPath, [tool, 'stats', '--days', 'x'], { encoding: 'utf8', env, stdio: 'pipe' }), /Usage: stats/);
  } finally { b.done(); }
});

test('Flash review cases: prompts starting with <, parent CLAUDE.md, repeated commands, CJK, --days and all left out', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'tag.jsonl'], [cUser('first'), cText('a'), cUser('<Button> crashes the build'), cText(words(5))]);
    assert.deepEqual((await run(b.home)).turns.sort((x, y) => x.at - y.at).map(turn => turn.read), [1, 5]);
    rmSync(join(b.home, '.claude'), { recursive: true });
    b.write(codexPath(ids[0]), [xMeta(), xContext('m'), xMessage('user', 'first'), xMessage('assistant', 'a'), xMessage('user', '<div> is not centered'), xMessage('assistant', words(5)), xMessage('user', '<environment_context>cwd</environment_context>'), xMessage('assistant', words(2))]);
    assert.deepEqual((await run(b.home)).turns.sort((x, y) => x.at - y.at).map(turn => turn.read), [1, 7]);
    rmSync(join(b.home, '.codex'), { recursive: true });

    b.write(['.claude', 'projects', 'p', 'cmd.jsonl'], Array.from({ length: 5 }, () => [cUser('<command-name>/simplysay</command-name>\n<command-args></command-args>'), cUser(MARK, { isMeta: true }), cText('ok')]).flat());
    assert.equal((await run(b.home)).turns.length, 5);

    b.write(['work', 'CLAUDE.md'], [MARK]);
    b.write(['.claude', 'projects', 'p', 'sub.jsonl'], claudeSession(false, 3, 10).map(row => ({ ...row, cwd: join(b.home, 'work', 'sub', 'deeper') })));
    assert.equal((await run(b.home)).hidden, 3);
    rmSync(join(b.home, '.claude', 'projects', 'p', 'cmd.jsonl'));
    const found = (await run(b.home));
    const text = render(found, summarize(found.turns));
    assert.match(text, /^No chats to count yet(\n|$)/);
    assert.doesNotMatch(text, /No chat history found/);

    const old = await collect({ home: b.home, env: {}, days: 1, now: Date.now() + 864e5 * 400, temp: [] });
    assert.match(render(old, summarize(old.turns)), /^No chats to count yet in the last 1 day$/);
  } finally { b.done(); }
  assert.ok(countWords("这是一个很长的中文回答，包含了许多需要阅读的内容。") >= 10, "Chinese is split into words");
  assert.equal(countWords('Run 测试 now'), 3);
});

test('Claude Code: progress rows that copy subagent messages are not counted', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 's.jsonl'], [cUser('go'), cText('done'), { type: 'progress', uuid: 'pr1', timestamp: at(), data: { message: { type: 'assistant', message: { content: [{ type: 'text', text: words(300) }] } } } }]);
    assert.deepEqual((await run(b.home)).turns.map(turn => turn.read), [1]);
  } finally { b.done(); }
});

test('Temp folders are found on Windows, macOS and Linux path styles', () => {
  const windows = tempRoots({ home: 'C:\\Users\\pat' });
  assert.ok(insideAny('C:\\Users\\pat\\AppData\\Local\\Temp\\run-1', windows));
  assert.ok(insideAny('c:/users/PAT/appdata/local/temp/run-1/sub', windows));
  assert.ok(insideAny('C:\\Windows\\Temp\\x', windows));
  assert.ok(!insideAny('C:\\Users\\pat\\code\\app', windows));
  assert.ok(!insideAny('C:\\Users\\pat\\AppData\\Local\\Templates', windows));
  const mac = tempRoots({ home: '/Users/pat' });
  assert.ok(insideAny('/private/var/folders/zz/abc123/T/job', mac));
  assert.ok(insideAny('/var/folders/zz/abc123/T/job', mac));
  assert.ok(insideAny('/private/tmp/x', mac));
  assert.ok(!insideAny('/Users/pat/tmp-notes', mac));
  const linux = tempRoots({ home: '/home/pat' });
  assert.ok(insideAny('/tmp/test-123', linux));
  assert.ok(insideAny('/var/tmp/x', linux));
  assert.ok(!insideAny('/home/pat/tmp', linux));
  assert.ok(!insideAny('/tmpfiles/x', linux));
  // The caller's TMP, TEMP and TMPDIR do not matter: the same logs give the same result everywhere.
  const before = { TMP: process.env.TMP, TEMP: process.env.TEMP, TMPDIR: process.env.TMPDIR };
  try {
    Object.assign(process.env, { TMP: 'C:\\Users\\pat\\code', TEMP: 'C:\\Users\\pat\\code', TMPDIR: '/home/pat/code' });
    assert.deepEqual(tempRoots({ home: 'C:\\Users\\pat' }), windows);
    assert.ok(!insideAny('C:\\Users\\pat\\code\\app', tempRoots({ home: 'C:\\Users\\pat' })));
  } finally { for (const [key, value] of Object.entries(before)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});

test('Automated chats are left out and counted: SDK and -p runs, codex exec, and chats in temp folders', async () => {
  const b = box();
  try {
    const temp = join(b.home, 'systemp');
    b.write(['.claude', 'projects', 'p', 'person.jsonl'], claudeSession(false, 2, 10).map(row => ({ ...row, cwd: join(b.home, 'code') })));
    b.write(['.claude', 'projects', 'p', 'sdk.jsonl'], claudeSession(false, 2, 10).map(row => ({ ...row, entrypoint: 'sdk-cli' })));
    b.write(['.claude', 'projects', 'p', 'temp.jsonl'], claudeSession(false, 2, 10).map(row => ({ ...row, cwd: join(temp, 'job') })));
    b.write(codexPath(ids[0]), [xMeta({ originator: 'codex_exec' }), ...codexSession(false, 2, 10).slice(1)]);
    b.write(codexPath(ids[1]), [xMeta({ cwd: join(temp, 'job2') }), ...codexSession(false, 2, 10).slice(1)]);
    const found = await collect({ home: b.home, env: {}, temp: [temp.replace(/\\/g, '/').toLowerCase()] });
    assert.equal(found.turns.length, 2);
    assert.equal(found.automated, 4);
    assert.doesNotMatch(render(found, summarize(found.turns)), /automated|Not counted/); // counted in the result, not shown
  } finally { b.done(); }
});

test('A large history is read fast, in parallel, with the same result as a small one', async () => {
  const b = box();
  try {
    // 64 chats of about 3 MB each, mostly tool output, like real agent logs.
    const output = words(60000);
    for (let i = 0; i < 64; i++) {
      const on = i % 2 === 0;
      const rows = [...(on ? [cHook(MARK)] : [])];
      for (let j = 0; j < 8; j++) rows.push(cUser(`chat ${i} question ${j}`), cTool(), { ...cResult(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: output }] } }, cText(words(on ? 40 : 100)));
      b.write(['.claude', 'projects', `p${i % 4}`, `s${i}.jsonl`], rows);
    }
    const started = Date.now();
    const found = await run(b.home);
    const took = Date.now() - started;
    const summary = summarize(found.turns);
    assert.deepEqual([summary.withCount, summary.withoutCount, summary.overall.withWords, summary.overall.withoutWords], [256, 256, 40, 100]);
    assert.ok(took < 20000, `took ${took} ms for about 200 MB`);
    if (availableParallelism() >= 3) assert.ok(lastRun.workers >= 2, 'files were read in worker threads');
  } finally { b.done(); }
});

test('Sol review 2 cases: resumed answers, forks of forks, Codex sources, huge lines, tilde code and other agents', async () => {
  const b = box();
  try {
    // A resumed file repeats the prompt and adds the rest of the answer: it joins the same turn.
    const prompt = cUser('fix the build');
    const firstReply = cText(words(5));
    b.write(['.claude', 'projects', 'p', 'a.jsonl'], [prompt, firstReply]);
    b.write(['.claude', 'projects', 'p', 'b.jsonl'], [prompt, firstReply, cText(words(7))]);
    assert.deepEqual((await run(b.home)).turns.map(turn => turn.read), [12]);
    rmSync(join(b.home, '.claude'), { recursive: true });

    // A fork of a fork inherits SimplySay from the first thread.
    b.write(codexPath(ids[0]), codexSession(true, 1, 3));
    b.write(codexPath(ids[1]), [xMeta({ history_base: { thread_id: ids[0] } }), xContext('gpt-6.2-sol'), xMessage('user', 'a'), xMessage('assistant', 'b')]);
    b.write(codexPath(ids[2]), [xMeta({ history_base: { thread_id: ids[1] } }), xContext('gpt-6.2-sol'), xMessage('user', 'c'), xMessage('assistant', 'd')]);
    // A custom client counts; an exec source is automated.
    b.write(codexPath(ids[3]), [xMeta({ source: { custom: 'my-ide' } }), ...codexSession(false, 1, 3).slice(1)]);
    b.write(codexPath('0199a000-0000-7000-8000-000000000005'), [xMeta({ source: 'exec', originator: 'my_script' }), ...codexSession(false, 1, 3).slice(1)]);
    const found = await run(b.home);
    assert.deepEqual(found.turns.map(turn => turn.on).sort(), [false, true, true, true]);
    assert.equal(found.automated, 1);
    rmSync(join(b.home, '.codex'), { recursive: true });

    // A 40 MB tool output on one line is passed over, not kept.
    b.write(['.claude', 'projects', 'p', 'huge.jsonl'], [cUser('q'), cTool(), { ...cResult(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'x'.repeat(40e6) }] } }, cText('ok done')]);
    const before = process.memoryUsage().rss;
    const huge = await run(b.home);
    assert.deepEqual(huge.turns.map(turn => [turn.read, turn.kind]), [[2, 'task']]);
    assert.ok(process.memoryUsage().rss - before < 30e6, 'the huge line was not kept in memory');

    b.write(['.copilot', 'config.json'], ['{}']);
    assert.doesNotMatch(await report(b.home), /Not included/); // a config file is not a chat store
    mkdirSync(join(b.home, '.copilot', 'session-state'), { recursive: true });
    assert.match(await report(b.home), /\n- Not included: Copilot$/);
  } finally { b.done(); }
  assert.equal(countWords('Run this:\n~~~\nnpm run build --watch\n~~~\nthen check.'), 4);
});

test('Template: a line for every agent, sorted, "too few prompts yet", and # bars without UTF-8', () => {
  const turns = [];
  const agents = [['Codex', 40], ['Claude Code', 90], ['A very long agent name', 30], ['Four', 25], ['Five', 22], ['Six', 21], ['Seven', 5]];
  for (const [host, withCount] of agents) turns.push(...many(20, () => turn(host, false, 200)), ...many(withCount, () => turn(host, true, 100)));
  const text = render({ read: ['Claude Code', 'Codex'], unsupported: [] }, summarize(turns), { unicode: true });
  // Every agent gets its own line: no cap and no "Other agents".
  assert.match(text, /\n- Claude: 50%\n- Codex: 50%\n- A very long agent name: 50%\n- Four: 50%\n- Five: 50%\n- Six: 50%\n- Seven: too few prompts yet\n\nTime saved\n- 1 hour 30 minutes \(estimate\)\n- 23,300 fewer words\n- Enough time to watch 4 episodes of a show\.\n\nPrompts calculated\n/);
  assert.doesNotMatch(text, /All agents|Other agents/);
  assert.ok(text.split('\n').every(line => [...line].length <= 72), 'every line fits in 72 characters');
  const few = render({ read: ['Codex'], unsupported: [] }, summarize(turns.filter(t => !['Four', 'Five', 'Six'].includes(t.host))), { unicode: false });
  assert.match(few, /\n- Seven: too few prompts yet(\n|$)/);
  assert.match(few, /^\[#{20} {20}\]\n\n50% reading time \(estimate\)\n(- [^\n]+\n)+\nTime saved\n- 1 hour \(estimate\)\n- 16,500 fewer words\n- Enough time to watch 2 episodes of a show\.\n\n/);
  assert.doesNotMatch(few, /[^\x00-\x7f]/);
  // With one agent, no agent line: the header is that agent's result.
  const one = render({ read: ['Codex'], unsupported: [] }, summarize(turns.filter(t => t.host === 'Codex')), { unicode: true });
  assert.match(one, /\n\n50% reading time \(estimate\)\n\nTime saved\n- [^\n]+ \(estimate\)\n- [\d,]+ fewer words\n(- Enough time [^\n]+\n)?\nPrompts calculated\n/);
  assert.doesNotMatch(one, /- Codex:/);
  assert.equal(unicodeOutput({ LANG: 'C' }, 'linux'), false);
  assert.equal(unicodeOutput({ LANG: 'en_US.UTF-8' }, 'linux'), true);
  assert.equal(unicodeOutput({}, 'win32'), true);
  assert.equal(unicodeOutput({ SIMPLYSAY_ASCII: '1' }, 'darwin'), false);
});

test('The time saved: one number at 238 words a minute, to the minute below an hour, to 10 minutes above', () => {
  assert.equal(READING_RATE, 238);
  assert.equal(duration(0.3), 'less than a minute');
  assert.equal(duration(1.4), '1 minute');
  assert.equal(duration(45.4), '45 minutes');
  assert.equal(duration(59.6), '59 minutes'); // rounded down, so it never claims more
  assert.equal(duration(138), '2 hours 10 minutes');
  assert.equal(duration(176), '2 hours 50 minutes');
  assert.equal(duration(180), '3 hours');
  assert.equal(duration(109.99999999999), '1 hour 50 minutes'); // floating-point noise at a step is not rounded down
});

test('Each agent gets its own range, from its own chats; fewer than 5 chats or no spread give only the point', () => {
  const turns = [];
  for (const host of ['Claude Code', 'Codex']) {
    turns.push(...many(40, i => turn(host, false, 80 + (i % 5) * 30, { session: `${host}off${Math.floor(i / 4)}` })));
    turns.push(...many(40, i => turn(host, true, 30 + (i % 4) * 20, { session: `${host}on${Math.floor(i / 4)}` })));
  }
  turns.push(...many(30, () => turn('Grok', false, 100)), ...many(25, i => turn('Grok', true, 50, { session: `g${i % 4}` })));
  const summary = summarize(turns);
  const text = render({ read: ['Claude Code', 'Codex'], unsupported: [] }, summary, { unicode: true });
  const fmt = row => `${100 - Math.round(row.percent)}% \\(${100 - Math.round(row.high)}–${100 - Math.round(row.low)}%\\)`;
  const [cc, cx] = ['Claude Code', 'Codex'].map(name => summary.hosts.find(h => h.host === name));
  const head = row => `${100 - Math.round(row.percent)}% reading time \\(${100 - Math.round(row.high)}–${100 - Math.round(row.low)}%\\)`;
  assert.match(text, new RegExp(`\\n\\n${head(summary.overall)}\\n- Claude: ${fmt(cc)}\\n- Codex: ${fmt(cx)}\\n- Grok: 50%\\n\\nTime saved\\n- [^\\n]+\\n`));
});

test('Markdown mode: bold title, list titles and every number in the lists, and the bar in a code block', async () => {
  const turns = [];
  turns.push(...many(30, () => turn('Claude Code', false, 200)), ...many(25, () => turn('Claude Code', true, 100)));
  turns.push(...many(30, () => turn('Codex', false, 100)), ...many(25, () => turn('Codex', true, 25)));
  const found = { read: ['Claude Code', 'Codex'], unsupported: ['Cursor'], automated: 3 };
  const text = render(found, summarize(turns), { format: 'md' });
  assert.equal(text, [
    '```',
    `[${'█'.repeat(17)}${' '.repeat(23)}]`,
    '```',
    '',
    '**42% reading time** (38–45%)', // the mix of the two agents varies between resampled chats
    '- Claude: **50%**',
    '- Codex: **25%**',
    '',
    '**Time saved**',
    '- **18 minutes**',
    '- **4,370** fewer words',
    '- Enough time to **take a short walk**.',
    '',
    '**Prompts calculated**',
    '- With SimplySay: **50**',
    '- Without SimplySay: **60**',
    '- *Not included: Cursor*',
  ].join('\n'));
  // Plain text: the same, without ** and *, without the code fences, and wrapped at 72 characters.
  const plain = render(found, summarize(turns), { format: 'text', unicode: true });
  assert.equal(plain, text.replace(/\*/g, '').replace(/```\n/g, ''));
  const few = render({ read: ['Codex'], unsupported: [] }, summarize(turns.slice(0, 40)), { format: 'md' });
  assert.equal(few, '**Not enough data yet**\n- So far: **10** comparable prompts in **10** chats with SimplySay. It needs **20** prompts in **5** chats');
});

test('The --format flag and the Claude Code skill', async () => {
  const b = box();
  try {
    const env = { ...process.env, HOME: b.home, USERPROFILE: b.home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '', XDG_CONFIG_HOME: '', APPDATA: join(b.home, 'Roaming'), GEMINI_CLI_HOME: '', COPILOT_HOME: '', OPENCODE_DB: '' };
    claudeChats(b, false, 6, 5, 100);
    claudeChats(b, true, 5, 4, 40);
    const markdown = execFileSync(process.execPath, [script, '--format', 'md', '--days', '3650'], { encoding: 'utf8', env });
    assert.match(markdown, /^```\n\[█{16} {24}\]\n```\n\n\*\*40% reading time\*\* \(estimate\)\n\n\*\*Time saved\*\*\n- \*\*5 minutes\*\* \(estimate\)\n- \*\*1,200\*\* fewer words\n- Enough time to \*\*brew a cup of tea\*\*\.\n\n\*\*Prompts calculated\*\*\n- With SimplySay: \*\*20\*\*\n- Without SimplySay: \*\*30\*\*\n/);
    assert.match(execFileSync(process.execPath, [script], { encoding: 'utf8', env }), /^\[█{16} {24}\]\n\n40% reading time \(estimate\)\n\nTime saved\n- 5 minutes \(estimate\)\n- 1,200 fewer words\n- Enough time to brew a cup of tea\.\n\nPrompts calculated\n/);
    assert.throws(() => execFileSync(process.execPath, [script, '--format', 'html'], { encoding: 'utf8', env, stdio: 'pipe' }), /Usage: stats/);
  } finally { b.done(); }
  const skill = readFileSync(new URL('../../skills/simplysay-stats/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /stats\.mjs" --format md`/);
  assert.match(skill, /exactly as it is/);
  assert.match(skill, /keep the code block/i);
});

test('Baseline: the newest history without SimplySay, widened only to reach 30 prompts', () => {
  const D = 864e5;
  const start = day + 100 * D;
  // Old history had long replies; the 30 days before the start are the baseline.
  const turns = [...many(200, i => turn('Codex', false, 400, { at: start - (40 + i % 50) * D })), ...many(40, i => turn('Codex', false, 100, { at: start - (1 + i % 25) * D })),
    ...many(25, i => turn('Codex', true, 50, { at: start + i * D }))];
  const recent = summarize(turns).overall;
  assert.equal(recent.withoutWords, 100);
  assert.equal(recent.withoutCount, 40);
  assert.equal(Math.round(recent.percent), 50);
  // With only 10 recent prompts, the 20 newest older ones are added.
  const thin = [...turns.filter(t => t.on || t.read === 400), ...many(10, i => turn('Codex', false, 100, { at: start - (1 + i) * D }))];
  const widened = summarize(thin).overall;
  assert.equal(widened.withoutCount, 30);
  assert.equal(Math.round(widened.withoutWords), 300); // (10 x 100 + 20 x 400) / 30
  // Prompts without SimplySay after the start date also count: they are the closest in time.
  const later = summarize([...turns, ...many(10, i => turn('Codex', false, 100, { at: start + i * D }))]).overall;
  assert.equal(later.withoutCount, 50);
});

test('Minimums: 5 chats with SimplySay, 5 prompts with it per group, and the kind of work by tool calls', () => {
  const found = { read: ['Codex'], unsupported: [] };
  const off = many(30, () => turn('Codex', false, 100));
  // 25 prompts in one chat are not enough.
  const oneChat = summarize([...off, ...many(25, () => turn('Codex', true, 50, { session: 'one' }))]);
  assert.equal(oneChat.overall.sessions, 1);
  assert.match(render(found, oneChat), /So far: 25 comparable prompts in 1 chat with SimplySay\./);
  // A group with 4 prompts with SimplySay is not compared.
  const small = summarize([...off, ...many(4, () => turn('Codex', true, 50))]);
  assert.equal(small.overall, null);
  // A turn with 3 tool calls is not compared with one with 30.
  const kinds = summarize([...many(30, () => turn('Codex', false, 300, { tools: 30 })), ...many(25, () => turn('Codex', true, 50, { tools: 3 }))]);
  assert.equal(kinds.overall, null);
  const same = summarize([...many(30, () => turn('Codex', false, 300, { tools: 4 })), ...many(25, () => turn('Codex', true, 50, { tools: 3 }))]);
  assert.equal(same.overall.count, 25);
});

test('Range: a 95% range from whole chats, the same for the same logs, shown in the headline and the time', () => {
  const off = many(60, i => turn('Codex', false, 80 + (i % 5) * 30, { session: `off${Math.floor(i / 4)}` }));
  const on = many(40, i => turn('Codex', true, 30 + (i % 4) * 20, { session: `on${Math.floor(i / 4)}` }));
  const a = summarize([...off, ...on]).overall;
  const b = summarize([...off, ...on]).overall;
  assert.deepEqual([a.low, a.high], [b.low, b.high]);
  assert.ok(a.low < a.percent && a.percent < a.high);
  const text = render({ read: ['Codex'], unsupported: [] }, summarize([...off, ...on]), { unicode: true });
  const remaining = 100 - Math.round(a.percent);
  const cells = Math.round(40 * remaining / 100);
  const saved = (a.withoutWords - a.withWords) * a.count;
  assert.match(text, new RegExp(`^\\[█{${cells}} {${40 - cells}}\\]\\n\\n${remaining}% reading time \\(${100 - Math.round(a.high)}–${100 - Math.round(a.low)}%\\)\\n\\nTime saved\\n- ${duration(saved / READING_RATE)}\\n`));
  assert.doesNotMatch(text, /estimate|- Codex:/);
  assert.match(text, /\n- With SimplySay: 40\n- Without SimplySay: 60$/);
  assert.match(render({ read: ['Codex'], unsupported: [] }, summarize([...off, ...on]), { unicode: false }), /reading time \(\d+-\d+%\)\n/);
  // No clear change: the range crosses zero.
  const unclear = render({ read: ['Codex'], unsupported: [] }, summarize([...off, ...many(40, i => turn('Codex', true, [20, 100, 180, 260][i % 4], { session: `u${Math.floor(i / 4)}` }))]), { unicode: true });
  assert.match(unclear, /^\[█* *\]\n\nNo clear change in reading time \(\d+–1\d\d%\)\n\n/);
  assert.doesNotMatch(unclear, /saved/);
});

test('Checks: a placebo date warns when replies were already changing, no code line, and no time for Chinese chats', () => {
  const D = 864e5;
  const start = day + 200 * D;
  const found = { read: ['Codex'], unsupported: [] };
  const on = many(40, i => turn('Codex', true, 50 + (i % 3) * 10, { at: start + i * D, session: `on${i % 10}` }));
  const steady = many(120, i => turn('Codex', false, 90 + (i % 3) * 10, { at: start - (1 + i) * D, session: `s${i % 30}` }));
  assert.equal(summarize([...steady, ...on]).changing, false);
  assert.doesNotMatch(render(found, summarize([...steady, ...on])), /already changing/);
  // Before the 30-day baseline, replies were twice as long: the work changed before SimplySay.
  const step = steady.map(t => t.at < start - 30 * D ? { ...t, read: t.read * 2 } : t);
  const changed = summarize([...step, ...on]);
  assert.equal(changed.changing, true);
  assert.match(flat(render(found, changed)), /- Replies were already changing before SimplySay, so treat this with care$/);
  // Code-block words are part of the read words, so no line explains them.
  assert.doesNotMatch(render(found, summarize([...steady.map(t => ({ ...t, code: 10 })), ...on.map(t => ({ ...t, code: 40 }))])), /\bcode\b/i);
  // Chats mostly in Chinese, Japanese or Thai get no time line: the reading rates are for English.
  const chinese = summarize([...steady, ...on].map(t => ({ ...t, cjk: t.read })));
  const text = render(found, chinese);
  assert.match(text, /^\[█* *\]\n\n\d+% reading time[^\n]*\n\nTime saved\n- 1,610 fewer words\n\nPrompts calculated\n/); // words only: the reading rate is for English
  assert.doesNotMatch(text, /minutes|Enough time/); // words only, no time
});

test('Codex: compressed chats (.jsonl.zst) are read in stages, or named when Node cannot read them', { skip: !canReadZstd && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const zst = (id, rows, mtime) => {
      const plain = b.write(codexPath(id).map((part, i, all) => i === all.length - 1 ? part.replace('.jsonl', '.txt') : part), rows);
      const file = plain.replace(/\.txt$/, '.jsonl.zst');
      writeFileSync(file, zlib.zstdCompressSync(readFileSync(plain)));
      rmSync(plain);
      if (mtime) utimesSync(file, mtime / 1000, mtime / 1000);
      return file;
    };
    const id = n => `0199b000-0000-7000-8000-${String(n).padStart(12, '0')}`;
    for (let i = 0; i < 5; i++) b.write(codexPath(id(i)), codexSession(true, 5, 30));
    zst(id(10), codexSession(false, 15, 90));
    const second = zst(id(11), codexSession(false, 15, 90));
    // An old chat: its file changed long before the start, so it is read only if a group needs older prompts.
    zst(id(12), codexSession(false, 15, 300), day - 90 * 864e5);
    zst(id(13), [xMeta({ source: { subagent: 'review' } }), ...codexSession(false, 5, 500).slice(1)]);
    zst(id(14), [xMeta({ originator: 'codex_exec' }), ...codexSession(false, 5, 500).slice(1)]);
    zst(id(15), [...codexSession(false, 0, 0), xMessage('user', 'Delegated task: review it'), xMessage('assistant', words(500))]);
    let found = await run(b.home);
    let summary = summarize(found.turns);
    assert.equal(found.automated, 1);
    assert.equal(summary.withCount, 25);
    assert.deepEqual([summary.withoutCount, summary.overall.withoutWords], [30, 90]);
    // With only 15 recent prompts without SimplySay, the old chat is read to reach 30.
    rmSync(second);
    found = await run(b.home);
    summary = summarize(found.turns);
    assert.deepEqual([summary.withoutCount, summary.overall.withoutWords], [30, 195]);
  } finally { b.done(); }
});

test('Older Codex chats are named when this Node cannot read them', () => {
  const text = render({ read: ['Codex'], unsupported: [], zstSkipped: 12 }, summarize([turn('Codex', false, 10)]));
  assert.match(text, /\n- Older Codex chats need Node 22\.15 or later$/);
});

test('Sol review 3: raw values decide, the bar from the raw ratio, and the language share from the matched replies', () => {
  const found = { read: ['Codex'], unsupported: [] };
  const summary = (overall, extra = {}) => ({ total: 100, withCount: 50, withoutCount: 50, overall: { count: 2000, sessions: 10, withoutCount: 50, ...overall }, hosts: [{ host: 'Codex', total: 50 }], cjkShare: 0, ...extra });
  // A range that crosses zero is no clear change, even when both ends round to 0.
  assert.match(render(found, summary({ withWords: 99.99, withoutWords: 100, percent: 0.01, low: -0.05, high: 0.05 })), /\n\nNo clear change in reading time /);
  // A small clear saving keeps its time, and one decimal shows it.
  assert.match(render(found, summary({ withWords: 996, withoutWords: 1000, percent: 0.4, low: 0.2, high: 0.6 })), /\n\n99\.6% reading time \(99–99\.8%\)\n\nTime saved\n- 33 minutes\n- 8,000 fewer words\n- Enough time to take a power nap\.\n\n/);
  // 1 word against 40: 2.5% remains, which fills 1 of 40 cells.
  assert.match(render(found, summary({ withWords: 1, withoutWords: 40, percent: 97.5, low: 97, high: 98 })), /^\[█ {39}\]\n\n3% reading time /);
  // Unmatched replies in Chinese do not hide the time for a matched sample in English.
  const english = [...many(20, () => turn('Codex', false, 100)), ...many(20, i => turn('Codex', true, 50, { session: `e${i % 5}` }))];
  const chinese = many(60, () => turn('Codex', false, 100, { model: 'other', cjk: 100 }));
  assert.equal(summarize([...english, ...chinese]).cjkShare, 0);
  assert.match(render(found, summarize([...english, ...chinese])), /saved/);
  // Chinese inside a code block counts toward the share too.
  assert.deepEqual(measure('```\n中文 中文\n```'), { words: 0, code: 2, cjk: 2 });
});

test('Sol review 3: a draw whose baseline has no words counts as more reading, so the range is not leaned toward a saving', () => {
  const off = [...many(9, i => turn('Codex', false, 0, { session: `z${i}` })), turn('Codex', false, 100, { session: 'big' })];
  const on = many(20, i => turn('Codex', true, 1, { session: `o${i}` }));
  const summary = summarize([...off, ...on]);
  assert.equal(summary.overall.low, -Infinity);
  const text = render({ read: ['Codex'], unsupported: [] }, summary, { unicode: true });
  assert.match(text, /\n\nNo clear change in reading time \(estimate\)\n\n/); // an unbounded range is not shown
});

test('Sol review 3: tool copies, Codex host messages, continued chats and late $simplysay', async () => {
  const b = box();
  try {
    // A resumed Claude Code file repeats a tool call with a large input. Its id sits near the start of the row
    // (the row id comes after the message in real logs), so the copy counts once.
    const bigTool = () => { const row = cTool(); row.message.content[0].input = { content: words(1500) }; const { uuid, ...rest } = row; return { ...rest, uuid }; };
    const first = [cUser('please write it'), bigTool(), cResult(), cText('Written.')];
    b.write(['.claude', 'projects', 'p', 'a.jsonl'], first);
    b.write(['.claude', 'projects', 'p', 'b.jsonl'], [...first, cUser('next one'), cText('Done.')]);
    let { turns } = await run(b.home);
    const write = turns.find(t => t.read === 1);
    assert.equal(write.tools, 1);
    // The resumed file's new turn joins the same chat (session).
    assert.equal(new Set(turns.map(t => t.session)).size, 1);
    rmSync(join(b.home, '.claude'), { recursive: true });
    // Codex: the agent's reply to a background task's result is not added to the person's turn.
    b.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'one'), xMessage('assistant', 'word'),
      xMessage('user', '<task-notification>done</task-notification>'), xMessage('assistant', 'two words')]);
    // A continued thread (history_base) is the same chat as its base.
    b.write(codexPath(ids[1]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(true), xMessage('user', 'start'), xMessage('assistant', words(5))]);
    b.write(codexPath(ids[2], '02'), [xMeta({ history_base: { thread_id: ids[1] } }), xContext('gpt-6.2-sol'), xMessage('user', 'go on'), xMessage('assistant', words(5))]);
    ({ turns } = await run(b.home));
    assert.deepEqual(turns.filter(t => !t.on).map(t => t.read), [1]);
    const continued = turns.filter(t => t.on);
    assert.equal(continued.length, 2);
    assert.equal(new Set(continued.map(t => t.session)).size, 1);
  } finally { b.done(); }
});

test('Sol review 3: a compressed chat that turns SimplySay on later is read when nothing else has it', { skip: !canReadZstd && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const zst = (id, rows) => {
      const plain = b.write(codexPath(id).map((part, i, all) => i === all.length - 1 ? part.replace('.jsonl', '.txt') : part), rows);
      writeFileSync(plain.replace(/\.txt$/, '.jsonl.zst'), zlib.zstdCompressSync(readFileSync(plain)));
      rmSync(plain);
    };
    zst(ids[0], [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'before'), xMessage('assistant', words(50)),
      xMessage('user', '$simplysay'), xMessage('user', `<skill>\n${MARK}\n</skill>`), xMessage('assistant', words(5)), xMessage('user', 'after'), xMessage('assistant', words(5))]);
    const { turns } = await run(b.home);
    assert.ok(turns.some(t => t.on), 'the later $simplysay is found');
    assert.ok(turns.some(t => !t.on), 'and the prompt before it counts without');
  } finally { b.done(); }
});

// OpenCode: a small SQLite store in the newer format, written here.
const Database = await loadSqlite();
// After the first SimplySay OpenCode plugin could exist (OPENCODE_PLUGIN_FIRST), so the plugin rules apply.
const ocDay = Date.parse('2026-12-17T00:00:00Z');
function openCodeStore(file, sessions, base = day) {
  mkdirSync(join(file, '..'), { recursive: true });
  const db = new Database(file);
  db.exec(`create table session_v2 (id text primary key, project_id text, parent_id text, fork_session_id text, directory text, time_created integer, time_updated integer);
    create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, time_updated integer, data text);
    create table instruction_state (session_id text primary key, initial_values text, current_values text);
    create table instruction_blob (hash text primary key, value text);
    create table session_part (message_id text, session_id text, ordinal integer, type text, call_id text, time_created integer, time_updated integer, data text);
    create table session (id text primary key, parent_id text, directory text, time_created integer, time_updated integer);
    create table message (id text primary key, session_id text, time_created integer, time_updated integer, data text);
    create table part (id text primary key, message_id text, session_id text, time_created integer, time_updated integer, data text);`);
  db.prepare('insert into instruction_blob values (?, ?)').run('h-env', 'Working folder: /work');
  db.prepare('insert into instruction_blob values (?, ?)').run('h-on', `# Rules\n\n${MARK} More text.`);
  db.prepare('insert into instruction_blob values (?, ?)').run('h-off', '# Rules\n\nBe nice.');
  db.prepare('insert into instruction_blob values (?, ?)').run('h-path-win', JSON.stringify([{ path: 'C:\\Users\\pat\\.config\\opencode\\simplysay.md', content: 'A newer SimplySay text.' }]));
  db.prepare('insert into instruction_blob values (?, ?)').run('h-path-posix', JSON.stringify([{ path: '/home/pat/.config/opencode/simplysay.md', content: 'A newer SimplySay text.' }]));
  db.prepare('insert into instruction_blob values (?, ?)').run('h-path-near', JSON.stringify([{ path: '/home/pat/.config/notopencode/simplysay.md', content: 'x' }]));
  db.prepare('insert into instruction_blob values (?, ?)').run('h-path-other', JSON.stringify([{ path: '/home/pat/notes/simplysay.md.bak', content: 'x' }]));
  let n = 0;
  for (const s of sessions) {
    const t = base + (n++) * 60e3;
    if (s.old) {
      db.prepare('insert into session values (?, ?, ?, ?, ?)').run(s.id, null, s.dir ?? '/work', t, t + 1e6);
      for (let i = 0; i < s.prompts; i++) {
        db.prepare('insert into message values (?, ?, ?, ?, ?)').run(`${s.id}u${i}`, s.id, t + i * 1000, t, JSON.stringify({ role: 'user' }));
        db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(`${s.id}pu${i}`, `${s.id}u${i}`, s.id, t, t, JSON.stringify({ type: 'text', text: `task ${i}` }));
        db.prepare('insert into message values (?, ?, ?, ?, ?)').run(`${s.id}a${i}`, s.id, t + i * 1000 + 1, t, JSON.stringify({ role: 'assistant', modelID: 'big-model' }));
        db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(`${s.id}pa${i}`, `${s.id}a${i}`, s.id, t, t, JSON.stringify({ type: 'text', text: words(s.words) }));
        db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(`${s.id}ps${i}`, `${s.id}a${i}`, s.id, t, t, JSON.stringify({ type: 'text', text: words(900), synthetic: true }));
        db.prepare('insert into part values (?, ?, ?, ?, ?, ?)').run(`${s.id}pt${i}`, `${s.id}a${i}`, s.id, t, t, JSON.stringify({ type: 'tool', tool: 'bash' }));
      }
      if (!s.both) continue;
    }
    db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?, ?)').run(s.id, 'p', s.parent ?? null, s.fork ?? null, s.dir ?? '/work', t, t + 1e6);
    if (s.instructions !== undefined) db.prepare('insert into instruction_state values (?, ?, ?)').run(s.id, JSON.stringify({ 'core/environment': 'h-env', ...(s.instructions ? { 'core/instructions': s.instructions } : {}) }), '{}');
    let seq = 0;
    for (let i = 0; i < s.prompts; i++) {
      db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run(`${s.id}u${i}`, s.id, 'user', seq++, t + i * 1000, t, JSON.stringify({ time: { created: t + i * 1000 }, text: `task ${i}` }));
      const content = [{ type: 'reasoning', text: words(500) }, { type: 'tool', name: 'bash' }, { type: 'text', text: words(s.words) }];
      db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run(`${s.id}a${i}`, s.id, 'assistant', seq++, t + i * 1000 + 1, t, JSON.stringify({ model: { id: 'big-model' }, content: s.parts ? [] : content }));
      if (s.parts) content.forEach((item, ordinal) => db.prepare('insert into session_part values (?, ?, ?, ?, ?, ?, ?, ?)').run(`${s.id}a${i}`, s.id, ordinal, item.type, null, t, t, JSON.stringify(item)));
    }
  }
  db.close();
}

test('OpenCode: recorded instruction texts split the chats; subagents, temp folders and unknown chats are left out', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const file = join(b.home, '.local', 'share', 'opencode', 'opencode.db');
    const sessions = [
      ...many(5, i => ({ id: `on${i}`, instructions: 'h-on', prompts: 4, words: 40 })),
      ...many(6, i => ({ id: `off${i}`, instructions: 'h-off', prompts: 5, words: 100, parts: i % 2 === 0 })),
      { id: 'off0', old: true, prompts: 9, words: 999 }, // also in the newer tables: read once, from there
      { id: 'v1only', old: true, prompts: 3, words: 70 }, // only in the older tables: no record, so install times only
      { id: 'child', parent: 'on0', instructions: 'h-on', prompts: 3, words: 500 },
      { id: 'temp', dir: join(tmpdir(), 'job'), instructions: 'h-off', prompts: 3, words: 500 },
      { id: 'old', prompts: 3, words: 500 }, // nothing recorded and no install times: unknown
    ];
    openCodeStore(file, sessions, ocDay);
    const found = await collect({ home: b.home, env: {}, now: day + 864e5 * 30, temp: [tmpdir().replace(/\\/g, '/').toLowerCase()] });
    assert.ok(found.read.includes('OpenCode'));
    assert.ok(!found.unsupported.includes('OpenCode'));
    assert.deepEqual(found.notSplit, ['OpenCode']);
    assert.equal(found.automated, 1);
    const summary = summarize(found.turns);
    assert.equal(summary.overall.count, 20);
    assert.equal(summary.overall.withWords, 40); // reasoning and tool parts are not read
    assert.equal(summary.overall.withoutWords, 100);
    assert.equal(found.turns[0].tools, 1);
    const text = render(found, summary, { unicode: true });
    assert.match(text, /\n\n40% reading time/);
    assert.doesNotMatch(text, /Not included/); // OpenCode adds matched prompts, so it is not left out
    // A SimplySay plugin can add its text without a record, so recorded texts without the marker no longer prove "off".
    mkdirSync(join(b.home, '.config', 'opencode', 'plugins'), { recursive: true });
    writeFileSync(join(b.home, '.config', 'opencode', 'plugins', 'simplysay.js'), '// plugin');
    const plugin = await collect({ home: b.home, env: {}, now: day + 864e5 * 30, temp: [tmpdir().replace(/\\/g, '/').toLowerCase()] });
    assert.equal(plugin.turns.filter(t => !t.on).length, 0);
    assert.equal(plugin.turns.filter(t => t.on).length, 20);
    // Install times from the receipt split the unknown chats, and those turns are estimated.
    const timed = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], windows: { periods: [{ from: ocDay + 11 * 60e3, to: null }], fresh: true }, configHome: b.home });
    const old = timed.chats.find(chat => chat.session === 'opencode:old');
    assert.deepEqual(old.decision, { on: true, estimated: true });
    const v1 = timed.chats.find(chat => chat.session === 'opencode:v1only');
    assert.deepEqual(v1.decision, { on: true, estimated: true });
    assert.deepEqual(v1.events.filter(e => e.k === 'reply').map(e => e.words.words), [70, 70, 70]); // synthetic parts not read
    assert.equal(v1.events.filter(e => e.k === 'tool').length, 3);
    assert.equal(timed.chats.filter(chat => chat.session === 'opencode:off0').length, 1);
    // Install times without the plugin file (setup now uses opencode.json "instructions"): a recorded chat without the
    // marker is off after the first recorded install, and unknown before it (it may come from the older plugin).
    const later = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], windows: { periods: [{ from: ocDay + 8 * 60e3, to: null }] }, configHome: b.home });
    const byId = id => later.chats.find(chat => chat.session === `opencode:${id}`)?.decision;
    assert.deepEqual(byId('off5'), { on: false }); // started after the install: recorded, so not estimated
    // Before that install (not fresh), the older plugin may have added SimplySay without a record: unknown, even after a
    // recorded chat with SimplySay (the owner's case: a plugin install, then setup moved SimplySay to "instructions").
    assert.equal(byId('off0'), undefined);
    assert.equal(later.notSplit, true);
    // With a fresh first install (no SimplySay before it), the recorded chat is off.
    const fresh = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], windows: { periods: [{ from: ocDay + 8 * 60e3, to: null }], fresh: true }, configHome: b.home });
    assert.deepEqual(fresh.chats.find(chat => chat.session === 'opencode:off0')?.decision, { on: false });
    assert.deepEqual(byId('on0'), { on: true });
    // Setup 0.2.12 records SimplySay as <config>/opencode/simplysay.md: the path alone shows it.
    const paths = join(b.home, 'paths.db');
    openCodeStore(paths, [{ id: 'win', instructions: 'h-path-win', prompts: 5, words: 5 }, { id: 'posix', instructions: 'h-path-posix', prompts: 5, words: 5 }, { id: 'near', instructions: 'h-path-near', prompts: 1, words: 5 }, { id: 'other', instructions: 'h-path-other', prompts: 1, words: 5 }], ocDay);
    // Only the exact path in this person's config folder counts; a chat before the first recorded one with SimplySay is unknown.
    const byPath = configHome => Object.fromEntries(readOpenCode({ file: paths, Database, since: -Infinity, list: [MARK], roots: [], configHome }).chats.map(chat => [chat.session.slice(9), chat.decision.on]));
    assert.deepEqual(byPath('/home/pat/.config'), { posix: true, near: false, other: false });
    assert.deepEqual(byPath('C:\\Users\\pat\\.config'), { win: true, posix: false, near: false, other: false });
    assert.deepEqual(byPath(b.home), {});
    // OPENCODE_DB: a full path to another database.
    const moved = join(b.home, 'elsewhere.db');
    cpSync(file, moved);
    const viaEnv = await collect({ home: b.home, env: { OPENCODE_DB: moved, XDG_DATA_HOME: join(b.home, 'none') }, now: day + 864e5 * 30, temp: [] });
    assert.ok(viaEnv.read.includes('OpenCode'));
    assert.equal(timed.notSplit, false);
    // Without the newer tables there is nothing to read.
    rmSync(file);
    const legacy = new Database(file); legacy.exec('create table session (id text primary key)'); legacy.close();
    const none = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
    assert.equal(none.found, false);
  } finally { b.done(); }
});

test('Who was on: recorded text first, then install times, then unknown', () => {
  assert.deepEqual(decideOn({ recorded: true }), { on: true });
  assert.deepEqual(decideOn({ recorded: false }), { on: false });
  assert.deepEqual(decideOn({ recorded: false, recordedMayMiss: true }), { on: null });
  const windows = { periods: [{ from: 10, to: 20 }, { from: 30, to: null }] };
  assert.deepEqual(decideOn({ recorded: undefined, windows, at: 15 }), { on: true, estimated: true });
  assert.deepEqual(decideOn({ recorded: undefined, windows, at: 25 }), { on: false, estimated: true });
  assert.deepEqual(decideOn({ recorded: undefined, windows, at: 35 }), { on: true, estimated: true });
  assert.deepEqual(decideOn({ recorded: false, recordedMayMiss: true, windows, at: 25 }), { on: false, estimated: true });
  // Before the first recorded install: unknown, unless setup marked that install fresh.
  assert.deepEqual(decideOn({ recorded: undefined, windows, at: 5 }), { on: null });
  assert.deepEqual(decideOn({ recorded: undefined, windows: { ...windows, fresh: true }, at: 5 }), { on: false, estimated: true });
  assert.deepEqual(decideOn({ recorded: undefined, windows, at: NaN }), { on: null });
  assert.deepEqual(decideOn({ recorded: undefined }), { on: null });
});

test('Install times: read from the receipt; an open period needs a file that still holds SimplySay', () => {
  const b = box();
  try {
    const rule = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    const gone = join(b.home, '.grok', 'rules', 'other.md');
    const file = b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, dirs: [], users: {}, claude: {},
      files: [{ path: rule, hosts: ['gemini'], done: true }, { path: gone, hosts: ['grok'], done: true }],
      installs: {
        gemini: [{ enabled: '2026-12-01T10:00:00.000+02:00', removed: '2026-12-02T10:00:00.000+02:00', fresh: true }, { enabled: '2026-12-05T10:00:00.000+02:00', removed: null }],
        grok: [{ enabled: '2026-12-01T10:00:00.000+02:00', removed: null }],
        cursor: [{ enabled: '2026-12-01T10:00:00.000Z', removed: '2026-12-03T10:00:00.000Z' }],
        bad: [{ enabled: 'yesterday', removed: null }],
      } }]);
    const found = installWindows({ file, list: [MARK] });
    assert.deepEqual(found.get('gemini'), { periods: [{ from: Date.parse('2026-12-01T08:00:00Z'), to: Date.parse('2026-12-02T08:00:00Z') }, { from: Date.parse('2026-12-05T08:00:00Z'), to: null }], fresh: true });
    assert.equal(found.has('grok'), false); // open, but its file is gone
    assert.deepEqual(found.get('cursor').periods, [{ from: Date.parse('2026-12-01T10:00:00Z'), to: Date.parse('2026-12-03T10:00:00Z') }]);
    assert.equal(found.has('bad'), false);
    assert.equal(installWindows({ file: join(b.home, 'none.json'), list: [] }).size, 0);
  } finally { b.done(); }
});

// Gemini CLI: one file per chat, older .json and newer .jsonl records.
const gUser = (text, extra = {}) => ({ id: `g${uid++}`, timestamp: at(), type: 'user', content: [{ text }], ...extra });
const gReply = (text, extra = {}) => ({ id: `g${uid++}`, timestamp: at(), type: 'gemini', content: text, thoughts: [], model: 'gemini-3.5-pro', ...extra });
test('Gemini CLI: reads .json and .jsonl chats, applies updates and rewinds, leaves out subagents, commands and temp folders', () => {
  const b = box();
  try {
    const meta = (id, extra = {}) => ({ sessionId: id, projectHash: 'h', startTime: at(), lastUpdated: at(), kind: 'main', ...extra });
    b.write(['.gemini', 'projects.json'], [{ projects: { '/work/app': 'app', '/tmp/run-1': 'run-1' } }]);
    // Older .json: one prompt, one reply.
    const old = meta('s-old');
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-2026-12-01T00-00-s-old.json'], [{ ...old, messages: [gUser('Explain the cache.'), gReply(words(100))] }]);
    // Newer .jsonl: a reply updated in place, a rewound prompt, a command, a tool call.
    const first = gUser('Fix the build.');
    const reply = gReply('');
    const dropped = gUser('Wrong question.');
    const lines = [meta('s-new'), first, reply, { $set: { lastUpdated: at() } }, { ...reply, content: words(40), toolCalls: [{ id: 't1', name: 'run_shell_command' }] },
      dropped, gReply(words(999)), { $rewindTo: dropped.id }, gUser('/stats'), gReply(words(7)), gUser('Now test it.'), { ...gReply(words(3)), id: 'late' },
      { id: 'fr', timestamp: at(), type: 'user', content: [{ functionResponse: { name: 'x', response: {} } }] }, { $patch: { updates: [{ id: 'late', content: words(60) }], removeIds: ['fr'] } }];
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-2026-12-01T00-01-s-new.jsonl'], lines);
    // A subagent chat in its parent's folder, and a chat from a temp folder.
    b.write(['.gemini', 'tmp', 'app', 'chats', 's-new', 'sub.json'], [{ ...meta('sub', { kind: 'subagent' }), messages: [gUser('x'), gReply(words(5))] }]);
    b.write(['.gemini', 'tmp', 'run-1', 'chats', 'session-2026-12-01T00-02-s-tmp.jsonl'], [meta('s-tmp'), gUser('Run.'), gReply(words(5))]);
    // Gemini CLI records no instruction text. Its injected context, and a marker the person typed or pasted, do not show on.
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-2026-12-01T00-03-s-on.jsonl'], [meta('s-on'), gUser(`<session_context>\nThis is the Gemini CLI.\n${MARK}\n</session_context>`), gUser('Plan it.'), gReply(words(30))]);
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-2026-12-01T00-04-s-typed.jsonl'], [meta('s-typed'), gUser(`Why does this say: ${MARK}`), gReply(words(30))]);
    const roots = ['/tmp'];
    const none = readGemini({ home: b.home, since: -Infinity, list: [MARK], roots });
    assert.equal(none.found, true);
    assert.equal(none.notSplit, true); // no install times: every chat is unknown
    assert.deepEqual(none.chats.filter(chat => !chat.automated).map(chat => chat.session), []);
    assert.equal(none.chats.filter(chat => chat.automated).length, 1);
    const windows = { periods: [{ from: day, to: null }] };
    const timed = readGemini({ home: b.home, since: -Infinity, list: [MARK], roots, windows });
    const sessions = Object.fromEntries(timed.chats.filter(chat => !chat.automated).map(chat => [chat.session, chat]));
    assert.deepEqual(Object.keys(sessions).sort(), ['gemini:s-new', 'gemini:s-old', 'gemini:s-on', 'gemini:s-typed']);
    assert.deepEqual(sessions['gemini:s-typed'].decision, { on: true, estimated: true }); // the install time, not the typed text
    // Injected context is not a prompt: s-on has one prompt.
    assert.deepEqual(sessions['gemini:s-on'].events.filter(event => event.k === 'prompt').map(event => event.text), ['Plan it.']);
    assert.deepEqual(sessions['gemini:s-new'].decision, { on: true, estimated: true });
    const prompts = sessions['gemini:s-new'].events.filter(event => event.k === 'prompt').map(event => event.text);
    assert.deepEqual(prompts, ['Fix the build.', 'Now test it.']);
    const replies = sessions['gemini:s-new'].events.filter(event => event.k === 'reply').map(event => event.words?.words ?? null);
    assert.deepEqual(replies, [40, 7, 60]);
    assert.equal(sessions['gemini:s-new'].events.filter(event => event.k === 'tool').length, 1);
  } finally { b.done(); }
});

test('Gemini CLI: collect reads GEMINI_CLI_HOME and splits by install times', async () => {
  const b = box();
  try {
    const custom = join(b.home, 'elsewhere');
    const write = (path, lines) => b.write(['elsewhere', ...path], lines);
    const meta = (id, start) => ({ sessionId: id, projectHash: 'h', startTime: new Date(start).toISOString(), lastUpdated: new Date(start).toISOString(), kind: 'main' });
    const install = day + 10 * 864e5;
    for (let i = 0; i < 24; i++) {
      const start = install + (i < 12 ? -1 : 1) * (i + 1) * 36e5;
      write(['.gemini', 'tmp', 'app', 'chats', `session-${i}.jsonl`], [meta(`s${i}`, start),
        { id: `u${i}`, timestamp: new Date(start).toISOString(), type: 'user', content: [{ text: `Question ${i}?` }] },
        { id: `r${i}`, timestamp: new Date(start + 1000).toISOString(), type: 'gemini', content: words(i < 12 ? 200 : 100), model: 'gemini-3.5-pro' }]);
    }
    b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [{ path: join(custom, '.gemini', 'GEMINI.md'), hosts: ['gemini'], done: true }], dirs: [], users: {}, claude: {},
      installs: { gemini: [{ enabled: new Date(install).toISOString(), removed: null, fresh: true }] } }]);
    write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    const found = await collect({ home: b.home, env: { GEMINI_CLI_HOME: custom }, now: install + 30 * 864e5, temp: [] });
    assert.ok(found.read.includes('Gemini CLI'));
    assert.deepEqual(found.notSplit, []);
    const gemini = found.turns.filter(turn => turn.host === 'Gemini CLI');
    assert.equal(gemini.filter(turn => turn.on).length, 12);
    assert.equal(gemini.filter(turn => !turn.on).length, 12);
    assert.ok(gemini.every(turn => turn.estimated));
  } finally { b.done(); }
});

// Copilot CLI: one events.jsonl per chat.
const pEvent = (type, data) => ({ type, data, id: `e${uid++}`, timestamp: at() });
const copilotChat = (b, id, { system, cwd = '/work/app', prompts = 1, replyWords = 50, model = 'auto', home = ['.copilot'] } = {}) => b.write([...home, 'session-state', id, 'events.jsonl'], [
  pEvent('session.start', { sessionId: id, producer: 'copilot-agent', startTime: at(), selectedModel: model, context: { cwd } }),
  ...(model === 'auto' ? [pEvent('session.auto_mode_resolved', { chosenModel: 'gpt-6-luna' })] : []),
  ...(system === undefined ? [] : [pEvent('system.message', { content: system })]),
  ...Array.from({ length: prompts }, (_, i) => [
    pEvent('user.message', { content: `Question ${id} ${i}?`, transformedContent: `<hook>x</hook> Question ${id} ${i}?` }),
    pEvent('assistant.turn_start', {}),
    pEvent('assistant.message', { messageId: `m${uid++}`, content: '', model: 'gpt-6-luna', toolRequests: [{ toolCallId: 't', name: 'bash' }] }),
    pEvent('assistant.message', { messageId: `m${uid++}`, content: words(999), parentToolCallId: 't', model: 'gpt-6-luna' }),
    pEvent('assistant.message', { messageId: `m${uid++}`, content: words(replyWords), model: 'gpt-6-luna', toolRequests: [] }),
    pEvent('assistant.turn_end', {}),
  ]).flat(),
]);
test('Copilot CLI: the recorded system prompt splits chats; subagent replies, temp folders and broken files are left out', async () => {
  const b = box();
  try {
    copilotChat(b, 'on', { system: `<custom_instruction>\n${MARK}\n</custom_instruction>`, prompts: 2, replyWords: 30 });
    copilotChat(b, 'off', { system: '<custom_instruction>\nBe nice.\n</custom_instruction>', replyWords: 90 });
    copilotChat(b, 'none');
    copilotChat(b, 'tmp', { system: MARK, cwd: '/tmp/run' });
    b.write(['.copilot', 'session-state', 'broken', 'events.jsonl'], ['not json']);
    mkdirSync(join(b.home, '.copilot', 'session-state', 'empty'), { recursive: true });
    const found = readCopilot({ home: join(b.home, '.copilot'), since: -Infinity, list: [MARK], roots: ['/tmp'] });
    assert.equal(found.found, true);
    assert.ok(found.skipped > 0);
    assert.equal(found.notSplit, true);
    assert.equal(found.chats.filter(chat => chat.automated).length, 1);
    const chats = Object.fromEntries(found.chats.filter(chat => !chat.automated).map(chat => [chat.session, chat]));
    assert.deepEqual(Object.keys(chats).sort(), ['copilot:off', 'copilot:on']);
    assert.deepEqual(chats['copilot:on'].decision, { on: true });
    assert.deepEqual(chats['copilot:off'].decision, { on: false });
    const on = chats['copilot:on'].events;
    assert.deepEqual(on.filter(e => e.k === 'prompt').map(e => e.text), ['Question on 0?', 'Question on 1?']);
    assert.deepEqual(on.filter(e => e.k === 'reply').map(e => e.words?.words ?? null), [0, 30, 0, 30].map((n, i) => i % 2 ? n : null));
    assert.ok(on.some(e => e.k === 'model' && e.model === 'gpt-6-luna'));
    // collect reads COPILOT_HOME.
    const custom = b.write(['cp', 'session-state', 'x', 'events.jsonl'], ['']);
    rmSync(custom);
    copilotChat(b, 'moved', { system: MARK, home: ['cp'] });
    const all = await collect({ home: b.home, env: { COPILOT_HOME: join(b.home, 'cp') }, now: day + 864e5 * 30, temp: [] });
    assert.ok(all.read.includes('Copilot'));
    assert.equal(all.turns.filter(turn => turn.host === 'Copilot').length, 1);
  } finally { b.done(); }
});

// Cursor CLI: store.db with content-addressed blobs and a protobuf root that lists the message blobs in order.
function cursorChat(b, id, { rules, cwd = '/work/app', subagent = false, prompts = ['Fix the bug.'], replyWords = 50, created = day, corrupt = false, mirror = false } = {}) {
  const folder = join(b.home, '.cursor', 'chats', 'h1', id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'meta.json'), JSON.stringify({ schemaVersion: 1, createdAtMs: created, updatedAtMs: created + 1000, cwd, hasConversation: true }));
  const db = new Database(join(folder, 'store.db'));
  db.exec('create table meta (key text primary key, value text); create table blobs (id text primary key, data blob);');
  const put = value => { const data = Buffer.from(JSON.stringify(value)); const hash = createHash('sha256').update(data).digest(); db.prepare('insert or ignore into blobs values (?, ?)').run(hash.toString('hex'), data); return hash; };
  const messages = [{ role: 'system', content: 'You are an agent.' },
    { role: 'user', content: [{ type: 'text', text: `<user_info>OS</user_info>\n<rules>\n<user_rules>\n<user_rule>${rules ?? 'Be nice.'}</user_rule>\n</user_rules>\n</rules>` }] }];
  for (const prompt of prompts) messages.push({ role: 'user', content: [{ type: 'text', text: `<timestamp>Monday</timestamp>\n<user_query>\n${prompt}\n</user_query>` }] },
    { role: 'assistant', id: `a${uid++}`, content: [{ type: 'reasoning', text: words(400) }, { type: 'tool-call', toolName: 'shell', args: {} }] },
    { role: 'tool', content: [{ type: 'tool-result', result: words(300) }] },
    { role: 'assistant', id: `a${uid++}`, content: [{ type: 'text', text: words(replyWords) }] });
  const hashes = messages.map(put);
  if (mirror) hashes.push(...hashes); // the root lists every message blob twice
  const root = Buffer.concat([...hashes.map(hash => Buffer.concat([Buffer.from([0x0a, 0x20]), hash])), Buffer.from([0x2a, 0x03, 1, 2, 3, 0x50, 0x01])]);
  const rootId = createHash('sha256').update(root).digest('hex');
  db.prepare('insert into blobs values (?, ?)').run(rootId, corrupt ? Buffer.from([0x0a, 0x40, 1]) : root);
  const meta = { agentId: id, latestRootBlobId: rootId, name: 'chat', mode: 'default', createdAt: created, ...(subagent ? { subagentInfo: { parentAgentId: 'p' } } : {}) };
  db.prepare("insert into meta values ('0', ?)").run(Buffer.from(JSON.stringify(meta)).toString('hex'));
  db.close();
}
test('Cursor CLI: recorded rules split chats; the root blob gives the order; subagents, temp folders and the plugin case are handled', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    cursorChat(b, 'on', { rules: MARK, prompts: ['One.', 'Two.'], replyWords: 30 });
    cursorChat(b, 'off', { replyWords: 90 });
    cursorChat(b, 'sub', { subagent: true });
    cursorChat(b, 'tmp', { cwd: '/tmp/job', created: day + 1000 });
    cursorChat(b, 'bad', { corrupt: true });
    const args = { home: b.home, Database, since: -Infinity, list: [MARK], roots: ['/tmp'], pluginDir: join(b.home, '.cursor', 'plugins', 'local', 'simplysay') };
    const found = readCursorCli(args);
    assert.equal(found.found, true);
    assert.ok(found.skipped > 0);
    assert.equal(found.chats.filter(chat => chat.automated).length, 1);
    const chats = Object.fromEntries(found.chats.filter(chat => !chat.automated).map(chat => [chat.session, chat]));
    assert.deepEqual(Object.keys(chats).sort(), ['cursor:off', 'cursor:on']);
    assert.deepEqual(chats['cursor:on'].decision, { on: true });
    assert.deepEqual(chats['cursor:off'].decision, { on: false });
    const on = chats['cursor:on'].events;
    assert.deepEqual(on.filter(e => e.k === 'prompt').map(e => e.text), ['One.', 'Two.']);
    assert.deepEqual(on.filter(e => e.k === 'reply').map(e => e.words?.words ?? null), [null, 30, null, 30]); // reasoning is not read
    assert.equal(on.filter(e => e.k === 'tool').length, 2);
    // With the SimplySay Cursor plugin installed, recorded rules without the marker no longer prove "off".
    mkdirSync(args.pluginDir, { recursive: true });
    const plugin = readCursorCli(args);
    assert.equal(plugin.notSplit, true);
    assert.deepEqual(plugin.chats.filter(chat => !chat.automated).map(chat => chat.session), ['cursor:on']);
    rmSync(args.pluginDir, { recursive: true });
    const all = await collect({ home: b.home, env: {}, now: day + 864e5 * 30, temp: [] });
    assert.ok(all.read.includes('Cursor'));
    assert.equal(all.turns.filter(turn => turn.host === 'Cursor').length, 4); // tmp counts too: no temp roots given
  } finally { b.done(); }
});

// Cursor IDE: state.vscdb with composerData, bubbleId and agentKv:blob keys.
function cursorIdeStore(file, chats) {
  mkdirSync(join(file, '..'), { recursive: true });
  const db = new Database(file);
  db.exec('create table cursorDiskKV (key text unique on conflict replace, value blob); create table ItemTable (key text, value blob);');
  const put = (key, value) => db.prepare('insert into cursorDiskKV values (?, ?)').run(key, typeof value === 'string' ? value : JSON.stringify(value));
  for (const chat of chats) {
    const ids = [];
    for (const message of [{ role: 'system', content: 'x' }, ...(chat.rules === undefined ? [] : [{ role: 'user', content: [{ type: 'text', text: `<rules>\n<user_rules>\n<user_rule>${chat.rules}</user_rule>\n</user_rules>\n</rules>` }] }])]) {
      const data = Buffer.from(JSON.stringify(message));
      const hash = createHash('sha256').update(data).digest();
      put(`agentKv:blob:${hash.toString('hex')}`, data.toString());
      ids.push(hash);
    }
    const state = '~' + Buffer.concat(ids.map(hash => Buffer.concat([Buffer.from([0x0a, 0x20]), hash]))).toString('base64');
    const headers = [];
    let n = 0;
    for (let i = 0; i < (chat.prompts ?? 1); i++) {
      const u = `${chat.id}-u${i}`, tool = `${chat.id}-t${i}`, r = `${chat.id}-r${i}`;
      put(`bubbleId:${chat.id}:${u}`, { type: 1, bubbleId: u, text: `Question ${i}?`, createdAt: new Date(chat.created + n++ * 1000).toISOString(), modelInfo: { modelName: 'cursor-big' }, workspaceUris: [chat.uri ?? 'file:///c%3A/work/app'] });
      put(`bubbleId:${chat.id}:${tool}`, { type: 2, bubbleId: tool, text: '', capabilityType: 15, toolFormerData: { name: 'run' }, createdAt: new Date(chat.created + n++ * 1000).toISOString() });
      put(`bubbleId:${chat.id}:${r}`, { type: 2, bubbleId: r, text: words(chat.words ?? 50), createdAt: new Date(chat.created + n++ * 1000).toISOString() });
      headers.push({ bubbleId: u, type: 1 }, { bubbleId: tool, type: 2 }, { bubbleId: r, type: 2 });
    }
    put(`composerData:${chat.id}`, { _v: 14, composerId: chat.id, createdAt: chat.created, lastUpdatedAt: chat.created + 1e5, fullConversationHeadersOnly: chat.mirror ? [...headers, ...headers] : headers,
      subagentComposerIds: chat.children ?? [], conversationState: state, ...(chat.background ? { createdFromBackgroundAgent: true } : {}) });
  }
  db.close();
}
test('Cursor IDE: chats from bubbles, split by the rules in the linked blobs; children and background agents left out', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const file = join(b.home, 'Roaming', 'Cursor', 'User', 'globalStorage', 'state.vscdb');
    cursorIdeStore(file, [
      { id: 'on', rules: MARK, prompts: 2, words: 30, created: day, children: ['child'] },
      { id: 'off', rules: 'Be nice.', words: 90, created: day + 1e6 },
      { id: 'child', rules: 'Be nice.', words: 500, created: day + 2e6 },
      { id: 'bg', rules: 'Be nice.', created: day + 3e6, background: true },
      { id: 'norules', created: day + 4e6 },
      { id: 'tmp', rules: 'Be nice.', created: day + 5e6, uri: 'file:///tmp/job' },
    ]);
    const found = readCursorIde({ file, Database, since: -Infinity, list: [MARK], roots: ['/tmp'], pluginDir: join(b.home, 'none') });
    assert.equal(found.found, true);
    assert.equal(found.notSplit, true); // the chat without recorded rules
    assert.equal(found.chats.filter(chat => chat.automated).length, 2);
    const chats = Object.fromEntries(found.chats.filter(chat => !chat.automated).map(chat => [chat.session, chat]));
    assert.deepEqual(Object.keys(chats).sort(), ['cursor:off', 'cursor:on']);
    assert.deepEqual(chats['cursor:on'].decision, { on: true });
    assert.deepEqual(chats['cursor:off'].decision, { on: false });
    const on = chats['cursor:on'].events;
    assert.deepEqual(on.filter(e => e.k === 'prompt').map(e => e.text), ['Question 0?', 'Question 1?']);
    assert.deepEqual(on.filter(e => e.k === 'reply').map(e => e.words.words), [30, 30]);
    assert.equal(on.filter(e => e.k === 'tool').length, 2);
    const all = await collect({ home: b.home, env: { APPDATA: join(b.home, 'Roaming') }, now: day + 864e5 * 30, temp: ['/tmp'] });
    assert.ok(all.read.includes('Cursor'));
    const cursor = all.turns.filter(turn => turn.host === 'Cursor');
    assert.equal(cursor.length, 3);
    assert.ok(cursor.every(turn => turn.model === 'cursor-big'));
  } finally { b.done(); }
});

// Grok Build: sessions/<encoded folder>/<id>/ with summary.json, system_prompt.txt and updates.jsonl.
const kUser = (text, promptIndex, meta = {}) => ({ sessionId: 's', update: { sessionUpdate: 'user_message_chunk', content: { type: 'text', text, ...(meta.bash ? { _meta: { bashCommand: 'ls' } } : {}) }, _meta: { promptIndex, ...(meta.host ? { hostTurn: true } : {}) } } });
const kText = text => ({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
const kTool = () => ({ sessionId: 's', update: { sessionUpdate: 'tool_call', toolCallId: `t${uid++}`, title: 'run' } });
const kRewind = target => ({ method: '_x.ai/session/update', params: { sessionId: 's', update: { sessionUpdate: 'rewind_marker', target_prompt_index: target, created_at: '' } } });
test('Grok Build: chunks join into prompts, rewinds drop prompts, host turns end a turn, the system prompt decides, subagents are left out', () => {
  const b = box();
  try {
    const group = ['.grok', 'sessions', encodeURIComponent('/work/app')];
    const chat = (id, { system, lines, parent, created = '2026-12-01T10:00:00Z', groupPath = group }) => {
      b.write([...groupPath, id, 'summary.json'], [{ created_at: created, updated_at: created, current_model_id: 'grok-5', ...(parent ? { parent_session_id: parent } : {}) }]);
      if (system !== undefined) b.write([...groupPath, id, 'system_prompt.txt'], [system]);
      b.write([...groupPath, id, 'updates.jsonl'], lines);
    };
    chat('on', { system: `You are Grok.\n${MARK}`, lines: [
      kUser('Fix ', 0), kUser('the bug.', 0), kTool(), kText(words(10)), kText(' ' + words(10)),
      kUser('Wrong.', 1), kText(words(999)), kRewind(1),
      kUser('Test it.', 1), kText(words(30)),
      kUser('ls', 2, { bash: true }), kUser('', 2, { host: true }), kText(words(500)),
    ] });
    chat('off', { system: 'You are Grok.', lines: [kUser('Explain.', 0), kText(words(80))] });
    chat('fork', { system: 'You are Grok.', parent: 'off', lines: [kUser('More.', 0), kText(words(5))] });
    chat('child', { system: MARK, lines: [kUser('Sub task.', 0), kText(words(5))] });
    mkdirSync(join(b.home, ...group, 'on', 'subagents', 'child'), { recursive: true });
    chat('none', { lines: [kUser('Old.', 0), kText(words(5))] });
    chat('tmp', { system: MARK, lines: [kUser('Job.', 0), kText(words(5))], groupPath: ['.grok', 'sessions', encodeURIComponent('/tmp/job')] });
    const found = readGrok({ home: join(b.home, '.grok'), since: -Infinity, list: [MARK], roots: ['/tmp'] });
    assert.equal(found.found, true);
    assert.equal(found.notSplit, true); // "none" has no system prompt
    assert.equal(found.chats.filter(chat => chat.automated).length, 1);
    const chats = found.chats.filter(chat => !chat.automated);
    assert.deepEqual(chats.map(chat => chat.session).sort(), ['grok:off', 'grok:off', 'grok:on']); // the fork joins its source
    const on = chats.find(chat => chat.session === 'grok:on');
    assert.deepEqual(on.decision, { on: true });
    assert.deepEqual(on.events.filter(e => e.k === 'prompt').map(e => e.text), ['Fix the bug.', 'Test it.']);
    assert.deepEqual(on.events.filter(e => e.k === 'reply').map(e => e.words.words), [20, 30, 500]);
    // Replayed, the host turn ends the open turn, so its reply is not added to "Test it."
    const turns = [];
    replayEvents('Grok', on.events, -Infinity, turns, on.session, on.decision);
    assert.deepEqual(turns.map(turn => turn.read), [20, 30]);
  } finally { b.done(); }
});

// Antigravity: brain/<id>/.system_generated/logs/transcript_full.jsonl, in several folders.
test('Antigravity: transcripts split only by install times; one copy per chat id', () => {
  const b = box();
  try {
    const row = (type, extra = {}) => ({ type, source: type === 'USER_INPUT' ? 'USER_EXPLICIT' : type === 'PLANNER_RESPONSE' ? 'MODEL' : 'SYSTEM', status: 'DONE', step_index: uid++, created_at: at(), ...extra });
    const lines = [row('USER_INPUT', { content: '<USER_REQUEST>\nBuild it.\n</USER_REQUEST>\n<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>' }), row('EPHEMERAL_MESSAGE', { content: words(300) }),
      row('PLANNER_RESPONSE', { tool_calls: [{ name: 'run', args: {} }] }), row('RUN_COMMAND'), row('PLANNER_RESPONSE', { content: words(25), thinking: words(200) }), 'not json'];
    b.write(['.gemini', 'antigravity', 'brain', 'c1', '.system_generated', 'logs', 'transcript_full.jsonl'], lines);
    b.write(['.gemini', 'antigravity-backup', 'brain', 'c1', '.system_generated', 'logs', 'transcript_full.jsonl'], lines.slice(0, 2));
    assert.equal(readAntigravity({ home: b.home, since: -Infinity }).notSplit, true);
    const found = readAntigravity({ home: b.home, since: -Infinity, windows: { periods: [{ from: day, to: null }] } });
    assert.equal(found.chats.length, 1);
    const events = found.chats[0].events;
    assert.deepEqual(found.chats[0].decision, { on: true, estimated: true });
    assert.deepEqual(events.filter(e => e.k === 'prompt').map(e => e.text), ['Build it.']);
    assert.deepEqual(events.filter(e => e.k === 'reply').map(e => e.words?.words ?? null), [null, 25]);
    assert.equal(events.filter(e => e.k === 'tool').length, 1);
  } finally { b.done(); }
});

// Cline: messages.json contract v1, and the older ui_messages.json tasks.
test('Cline: reads lead chats from messages.json and older tasks, once per id; split by install times or a recorded marker', () => {
  const b = box();
  try {
    const t0 = day;
    const contract = (id, agent, systemPrompt) => b.write(['.cline', 'data', 'sessions', id, `${id}.messages.json`], [{ version: 1, agent, sessionId: id, ...(systemPrompt ? { system_prompt: systemPrompt } : {}), messages: [
      { id: 'u1', role: 'user', content: [{ type: 'text', text: '<user_input mode="act">Fix it.</user_input>' }] },
      { id: 'a1', role: 'assistant', ts: t0 + 1000, modelInfo: { id: 'claude-sonnet-5-5', provider: 'anthropic' }, content: [{ type: 'thinking', thinking: words(300) }, { type: 'tool_use', id: 't1', name: 'read', input: {} }] },
      { id: 'u2', role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: words(400) }] },
      { id: 'a2', role: 'assistant', ts: t0 + 2000, modelInfo: { id: 'claude-sonnet-5-5', provider: 'anthropic' }, content: [{ type: 'text', text: words(45) }] },
    ] }]);
    contract('s1', 'lead');
    contract('s2', 'subagent');
    contract('s3', 'lead', `Rules:\n${MARK}`);
    const legacy = ['Roaming', 'Code', 'User', 'globalStorage', 'saoudrizwan.claude-dev', 'tasks'];
    b.write([...legacy, 's1', 'ui_messages.json'], [[{ ts: t0, type: 'say', say: 'task', text: 'Copy of s1.' }]]);
    b.write([...legacy, 'old', 'ui_messages.json'], [[{ ts: t0, type: 'say', say: 'task', text: 'Old task.' }, { ts: t0 + 1, type: 'ask', ask: 'tool', text: '{}' },
      { ts: t0 + 2, type: 'say', say: 'text', text: words(12), modelInfo: { modelId: 'm1' } }, { ts: t0 + 3, type: 'say', say: 'user_feedback', text: 'And more.' }, { ts: t0 + 4, type: 'say', say: 'completion_result', text: words(8) }]]);
    const args = { sessionsDir: join(b.home, '.cline', 'data', 'sessions'), legacyDirs: [join(b.home, ...legacy)], since: -Infinity, list: [MARK] };
    const none = readCline(args);
    assert.equal(none.notSplit, true);
    assert.deepEqual(none.chats.map(chat => chat.session), ['cline:s3']); // the recorded marker shows on
    const found = readCline({ ...args, windows: { periods: [{ from: t0 - 1, to: null }] } });
    const chats = Object.fromEntries(found.chats.map(chat => [chat.session, chat]));
    assert.deepEqual(Object.keys(chats).sort(), ['cline:old', 'cline:s1', 'cline:s3']);
    const s1 = chats['cline:s1'].events;
    assert.deepEqual(s1.filter(e => e.k === 'prompt').map(e => e.text), ['Fix it.']);
    assert.deepEqual(s1.filter(e => e.k === 'reply').map(e => e.words?.words ?? null), [null, 45]);
    assert.equal(s1.filter(e => e.k === 'tool').length, 1);
    const old = chats['cline:old'].events;
    assert.deepEqual(old.filter(e => e.k === 'prompt').map(e => e.text), ['Old task.', 'And more.']);
    assert.deepEqual(old.filter(e => e.k === 'reply').map(e => e.words.words), [12, 8]);
  } finally { b.done(); }
});

test('Paths: each agent is found in its Windows, macOS and Linux folders and through its folder setting', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const cases = [
    // [name, layout under home, env]
    ['Cursor', ['Library', 'Application Support', 'Cursor', 'User', 'globalStorage', 'state.vscdb'], {}],
    ['Cursor', ['xdg', 'Cursor', 'User', 'globalStorage', 'state.vscdb'], home => ({ XDG_CONFIG_HOME: join(home, 'xdg') })],
    ['Cursor', ['AppData', 'Roaming', 'Cursor', 'User', 'globalStorage', 'state.vscdb'], {}],
    ['Copilot', ['.copilot', 'session-state', 'id', 'events.jsonl'], {}],
    ['Copilot', ['cp', 'session-state', 'id', 'events.jsonl'], home => ({ COPILOT_HOME: join(home, 'cp') })],
    ['Cline', ['portable', 'user-data', 'User', 'globalStorage', 'saoudrizwan.claude-dev', 'tasks', 'id', 'ui_messages.json'], home => ({ VSCODE_PORTABLE: join(home, 'portable') })],
    ['Kiro', ['AppData', 'Local', 'kiro-cli', 'data.sqlite3'], {}],
    ['Kiro', ['la', 'kiro-cli', 'data.sqlite3'], home => ({ LOCALAPPDATA: join(home, 'la') })],
    ['Kiro', ['Library', 'Application Support', 'kiro-cli', 'data.sqlite3'], {}],
    ['Kiro', ['.local', 'share', 'kiro-cli', 'data.sqlite3'], {}],
    ['Grok', ['g', 'sessions', 'f', 'id', 'updates.jsonl'], home => ({ GROK_HOME: join(home, 'g') })],
    ['Cline', ['c', 'data', 'sessions', 'id', 'id.messages.json'], home => ({ CLINE_DIR: join(home, 'c') })],
    ['Cline', ['cs', 'id', 'id.messages.json'], home => ({ CLINE_SESSION_DATA_DIR: join(home, 'cs') })],
    ['Cline', ['Library', 'Application Support', 'Windsurf', 'User', 'globalStorage', 'saoudrizwan.claude-dev', 'tasks', 'id', 'ui_messages.json'], {}],
    ['Gemini CLI', ['.cache', '.gemini', 'tmp', 'p', 'chats', 'session-1.json'], {}],
    ['Antigravity', ['.gemini', 'antigravity-cli', 'brain', 'id', '.system_generated', 'logs', 'transcript_full.jsonl'], {}],
    ['OpenCode', ['data', 'opencode', 'opencode.db'], home => ({ XDG_DATA_HOME: join(home, 'data') })],
  ];
  for (const [name, layout, env] of cases) {
    const b = box();
    try {
      const file = join(b.home, ...layout);
      if (file.endsWith('state.vscdb')) cursorIdeStore(file, [{ id: 'c', rules: 'x', created: day }]);
      else if (file.endsWith('data.sqlite3')) kiroStore(file, [{ cwd: '/work/app', turns: [['Hi.', 5]] }]);
      else if (file.endsWith('events.jsonl')) b.write(layout, [{ type: 'session.start', data: { sessionId: 'id', startTime: at(), context: { cwd: '/work/app' } }, timestamp: at() }]);
      else if (file.endsWith('opencode.db')) openCodeStore(file, [{ id: 's', instructions: 'h-off', prompts: 1, words: 5 }]);
      else if (file.endsWith('ui_messages.json')) b.write(layout, [[{ ts: day, type: 'say', say: 'task', text: 'x' }]]);
      else if (file.endsWith('messages.json')) b.write(layout, [{ version: 1, agent: 'lead', messages: [] }]);
      else if (file.endsWith('updates.jsonl')) b.write(layout, [kUser('x', 0)]);
      else if (file.endsWith('transcript_full.jsonl')) b.write(layout, [{ type: 'USER_INPUT', content: 'x', created_at: at() }]);
      else b.write(layout, [{ sessionId: 's', projectHash: 'h', startTime: at(), messages: [] }]);
      const found = await collect({ home: b.home, env: typeof env === 'function' ? env(b.home) : env, now: day + 864e5 * 30, temp: [] });
      assert.ok(found.read.includes(name), `${name} at ${layout.join('/')}`);
    } finally { b.done(); }
  }
});

// Kiro CLI: data.sqlite3, table conversations (key: the folder, value: the chat state as JSON).
function kiroStore(file, conversations, { wal = false, keep = false } = {}) {
  mkdirSync(join(file, '..'), { recursive: true });
  const db = new Database(file);
  if (wal) db.exec('pragma journal_mode = wal');
  db.exec('create table if not exists conversations (key text primary key, value text)');
  for (const chat of conversations) {
    const history = chat.turns.map(([text, replyWords, extra = {}]) => ({ user: { content: { Prompt: { prompt: text } }, timestamp: extra.at ?? at() },
      assistant: extra.tool ? { ToolUse: { message_id: `k${uid++}`, content: words(replyWords), tool_uses: [{ id: 't', name: 'shell' }] } } : { Response: { message_id: `k${uid++}`, content: words(replyWords) } } }));
    db.prepare('insert into conversations values (?, ?)').run(chat.cwd, JSON.stringify({ conversation_id: chat.id ?? `c${uid++}`, model: chat.model ?? 'claude-sonnet-5-5', history }));
  }
  if (keep) return db;
  db.close();
}
const listing = folder => readdirSync(folder).sort();

test('Review 4, item 1 and 7: clients of one agent, and recorded and estimated turns, are never matched; a total with estimated turns says so', () => {
  const cli = many(20, i => turn('Cursor', true, 50, { session: `c${i % 5}`, client: 'Cursor|cli|recorded' }));
  const ide = many(30, () => turn('Cursor', false, 100, { client: 'Cursor|ide|recorded' }));
  assert.equal(summarize([...cli, ...ide]).overall, null);
  const guessed = many(30, () => turn('Cursor', false, 100, { client: 'Cursor|cli|estimated', estimated: true }));
  assert.equal(summarize([...cli, ...guessed]).overall, null);
  // Claude Code recorded, Gemini CLI estimated: two groups, so the total holds an estimate.
  const claude = [...many(20, i => turn('Claude Code', true, 50, { session: `a${i % 5}` })), ...many(30, () => turn('Claude Code', false, 100))];
  const gemini = [...many(20, i => turn('Gemini CLI', true, 50, { session: `g${i % 5}`, client: 'Gemini CLI||estimated', estimated: true })),
    ...many(30, () => turn('Gemini CLI', false, 100, { client: 'Gemini CLI||estimated', estimated: true }))];
  const summary = summarize([...claude, ...gemini]);
  assert.equal(summary.overall.estimated, true);
  const text = render({ read: ['Claude Code', 'Gemini CLI'], unsupported: [], days: undefined }, summary, { unicode: true });
  assert.match(text, /\n\n\d+% reading time \([^)]*estimate/);
  assert.equal(summarize(claude).overall.estimated, undefined);
});

test('Review 4, item 2 and 3: recorded "off" counts only after the first recorded "on"; the exact instructions path counts, a longer one does not', () => {
  const b = box();
  try {
    const exact = join(b.home, '.copilot', 'instructions', 'simplysay.instructions.md');
    copilotChat(b, 'early', { system: 'Be brief.' });
    copilotChat(b, 'path', { system: `<custom_instruction path="${exact}">\nShort text.\n</custom_instruction>` });
    copilotChat(b, 'bak', { system: `<custom_instruction path="${exact}.bak">x</custom_instruction>` });
    copilotChat(b, 'late', { system: 'Be brief.' });
    const found = readCopilot({ home: join(b.home, '.copilot'), since: -Infinity, list: [MARK], roots: [] });
    const decided = Object.fromEntries(found.chats.map(chat => [chat.session, chat.decision]));
    assert.deepEqual(decided, { 'copilot:path': { on: true }, 'copilot:bak': { on: false }, 'copilot:late': { on: false } }); // "early" is unknown
    assert.equal(found.notSplit, true);
    // A fresh install time before it decides the early chat, as an estimate.
    const timed = readCopilot({ home: join(b.home, '.copilot'), since: -Infinity, list: [MARK], roots: [], windows: { periods: [{ from: day + 365 * 864e5, to: null }], fresh: true } });
    assert.deepEqual(timed.chats.find(chat => chat.session === 'copilot:early').decision, { on: false, estimated: true });
  } finally { b.done(); }
});

test('Review 4, item 4: a marker the person typed in a prompt does not show on (Cursor CLI)', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    cursorChat(b, 'typed', { prompts: [`What does this mean: ${MARK}`] });
    const found = readCursorCli({ home: b.home, Database, since: -Infinity, list: [MARK], roots: [] });
    assert.equal(found.found, true);
    assert.deepEqual(found.chats, []); // recorded rules without SimplySay and no chat with it: unknown
    assert.equal(found.notSplit, true);
  } finally { b.done(); }
});

test('Review 4, item 5: the receipt counts only while its file holds SimplySay; a bad shape gives nothing; periods are sorted before "fresh" is read', () => {
  const b = box();
  try {
    const rule = b.write(['.grok', 'rules', 'simplysay.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    const receipt = installs => b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [{ path: rule, hosts: ['grok'], done: true }, { path: rule, hosts: ['cline'], done: false }], installs }]);
    const file = receipt({ grok: [{ enabled: '2026-12-05T00:00:00Z', removed: null }, { enabled: '2026-12-01T00:00:00Z', removed: '2026-12-02T00:00:00Z', fresh: true }],
      cline: [{ enabled: '2026-12-01T00:00:00Z', removed: null }] });
    const found = installWindows({ file, list: [MARK] });
    assert.deepEqual(found.get('grok'), { periods: [{ from: Date.parse('2026-12-01T00:00:00Z'), to: Date.parse('2026-12-02T00:00:00Z') }, { from: Date.parse('2026-12-05T00:00:00Z'), to: null }], fresh: true });
    assert.equal(found.has('cline'), false); // its file entry is not done
    writeFileSync(rule, 'Someone replaced the file.\n');
    assert.equal(installWindows({ file, list: [MARK] }).has('grok'), false);
    for (const bad of [null, [], 'x', { grok: null }, { grok: [null] }, { grok: [{ enabled: 5 }] }]) assert.equal(installWindows({ file: receipt(bad), list: [MARK] }).size, 0);
    writeFileSync(file, '{ not json');
    assert.equal(installWindows({ file, list: [MARK] }).size, 0);
  } finally { b.done(); }
});

test('Review 4, item 6: an estimated chat in a folder whose project file holds SimplySay is unknown', async () => {
  const b = box();
  try {
    const project = join(b.home, 'work', 'app');
    const install = day + 10 * 864e5;
    b.write(['.gemini', 'projects.json'], [{ projects: { [project]: 'app' } }]);
    for (let i = 0; i < 4; i++) {
      const start = install + (i < 2 ? -1 : 1) * (i + 1) * 36e5;
      b.write(['.gemini', 'tmp', 'app', 'chats', `session-${i}.jsonl`], [{ sessionId: `s${i}`, projectHash: 'h', startTime: new Date(start).toISOString(), kind: 'main' },
        { id: `u${i}`, timestamp: new Date(start).toISOString(), type: 'user', content: [{ text: `Question ${i}?` }] },
        { id: `r${i}`, timestamp: new Date(start + 1000).toISOString(), type: 'gemini', content: words(50), model: 'gemini-3.5-pro' }]);
    }
    const rule = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [{ path: rule, hosts: ['gemini'], done: true }], installs: { gemini: [{ enabled: new Date(install).toISOString(), removed: null, fresh: true }] } }]);
    const plain = await collect({ home: b.home, env: {}, now: install + 30 * 864e5, temp: [] });
    assert.equal(plain.turns.filter(turn => turn.host === 'Gemini CLI').length, 4);
    b.write(['work', 'AGENTS.md'], ['# Rules', '<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']); // a parent folder of the project
    const held = await collect({ home: b.home, env: {}, now: install + 30 * 864e5, temp: [] });
    assert.equal(held.turns.filter(turn => turn.host === 'Gemini CLI').length, 0);
    assert.deepEqual(held.notSplit, ['Gemini CLI']);
  } finally { b.done(); }
});

test('Review 4, item 8: copies and context are not prompts (Copilot copies, chat copies, Cline tool results and other versions)', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // Copilot CLI: the same events written twice count once.
    const file = copilotChat(b, 'dup', { system: MARK, prompts: 2 });
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    writeFileSync(file, [...lines, ...lines.filter(line => !line.includes('session.start'))].join('\n') + '\n');
    const copilot = readCopilot({ home: join(b.home, '.copilot'), since: -Infinity, list: [MARK], roots: [] });
    assert.equal(copilot.chats[0].events.filter(e => e.k === 'prompt').length, 2);
    // A chat copied into another session (a fork) repeats its turns with the same time and text: counted once.
    const t = new Date(day + 5000).toISOString();
    kiroStore(join(b.home, '.local', 'share', 'kiro-cli', 'data.sqlite3'), [{ cwd: '/work/a', turns: [['Same start.', 10, { at: t }], ['Then this.', 10]] }, { cwd: '/work/b', turns: [['Same start.', 10, { at: t }], ['Other.', 10]] }]);
    b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [], installs: { kiro: [{ enabled: '2026-01-01T00:00:00Z', removed: '2027-06-01T00:00:00Z', fresh: true }] } }]);
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.deepEqual(found.turns.filter(turn => turn.host === 'Kiro').map(turn => turn.read).length, 3);
    // Cline: a user message with a tool result and text is not a prompt; another file version is not read.
    const contract = (id, version, messages) => b.write(['.cline', 'data', 'sessions', id, `${id}.messages.json`], [{ version, agent: 'lead', sessionId: id, system_prompt: MARK, messages }]);
    contract('mixed', 1, [{ role: 'user', content: [{ type: 'text', text: 'Fix it.' }] }, { role: 'assistant', ts: day, content: [{ type: 'tool_use', id: 't', name: 'run', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'done' }, { type: 'text', text: 'Context the tool returned.' }] }, { role: 'assistant', ts: day + 1, content: [{ type: 'text', text: words(9) }] }]);
    contract('future', 99, [{ role: 'user', content: [{ type: 'text', text: 'x' }] }]);
    const cline = readCline({ sessionsDir: join(b.home, '.cline', 'data', 'sessions'), legacyDirs: [], since: -Infinity, list: [MARK] });
    assert.ok(cline.skipped > 0);
    assert.deepEqual(cline.chats.map(chat => chat.session), ['cline:mixed']);
    assert.deepEqual(cline.chats[0].events.filter(e => e.k === 'prompt').map(e => e.text), ['Fix it.']);
  } finally { b.done(); }
});

test('Review 4, item 10 and 11: SQLite stores are read without creating files; a broken one is named', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const folder = join(b.home, 'k');
    const file = join(folder, 'data.sqlite3');
    kiroStore(file, [{ cwd: '/work/a', turns: [['One.', 10]] }], { wal: true });
    const before = listing(folder);
    assert.deepEqual(before, ['data.sqlite3']);
    const windows = { periods: [{ from: 0, to: null }] };
    assert.equal(readKiro({ file, Database, since: -Infinity, roots: [], windows }).chats.length, 1);
    assert.deepEqual(listing(folder), before);
    // While the agent runs: its -wal and -shm files exist, so a read-only open reads the rows still in the -wal file too
    // (an agent that runs for days keeps new chats there), and creates no file.
    const live = kiroStore(file, [{ cwd: '/work/b', turns: [['Two.', 10]] }], { wal: true, keep: true });
    try {
      const running = listing(folder);
      assert.deepEqual(running, ['data.sqlite3', 'data.sqlite3-shm', 'data.sqlite3-wal']);
      const live2 = readKiro({ file, Database, since: -Infinity, roots: [], windows });
      assert.deepEqual([live2.chats.length, live2.walUnread], [2, undefined]);
      assert.deepEqual(listing(folder), running);
      // Round 5: the -shm file is gone (the agent was closing) while the -wal file is left: still nothing is created.
      try { rmSync(join(folder, 'data.sqlite3-shm'), { force: true }); } catch { /* Windows keeps it while the writer is open */ }
      const partial = listing(folder);
      readKiro({ file, Database, since: -Infinity, roots: [], windows });
      assert.deepEqual(listing(folder), partial);
    } finally { live.close(); }
    writeFileSync(file, 'not a database');
    const broken = readKiro({ file, Database, since: -Infinity, roots: [], windows });
    assert.equal(broken.problem, 'database unreadable');
    const text = render({ read: [], unsupported: [], problems: [['Kiro', 'database locked']], late: ['Cursor'] }, summarize([]), { unicode: true });
    assert.match(text, /\n- Kiro was busy; try again later\n- Cursor did not finish reading and is not\s+counted$/);
  } finally { b.done(); }
});

test('Review 4, item 9, 12, 13 and 14: Grok takes no model from the summary; Antigravity skips old copies; every Claude profile and Kiro are read', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // Grok: current_model_id is the model now, not the model of each turn.
    const group = ['.grok', 'sessions', encodeURIComponent('/work/app'), 'g1'];
    b.write([...group, 'summary.json'], [{ created_at: '2026-12-01T10:00:00Z', current_model_id: 'grok-5' }]);
    b.write([...group, 'system_prompt.txt'], [MARK]);
    b.write([...group, 'updates.jsonl'], [kUser('Hi.', 0), kText(words(5))]);
    const grok = readGrok({ home: join(b.home, '.grok'), since: -Infinity, list: [MARK], roots: [] });
    assert.equal(grok.chats[0].events.some(e => e.k === 'model'), false);
    // Antigravity: a longer copy changed before the period does not hide the copy changed inside it.
    const row = (type, extra) => ({ type, source: type === 'USER_INPUT' ? 'USER_EXPLICIT' : 'MODEL', step_index: uid++, created_at: at(), ...extra });
    const old = b.write(['.gemini', 'antigravity', 'brain', 'c1', '.system_generated', 'logs', 'transcript_full.jsonl'], [row('USER_INPUT', { content: 'Old long copy.' }), row('PLANNER_RESPONSE', { content: words(500) })]);
    utimesSync(old, new Date(day - 90 * 864e5), new Date(day - 90 * 864e5));
    b.write(['.gemini', 'antigravity-ide', 'brain', 'c1', '.system_generated', 'logs', 'transcript_full.jsonl'], [row('USER_INPUT', { content: 'New.' })]);
    const anti = readAntigravity({ home: b.home, since: day - 864e5, windows: { periods: [{ from: 0, to: null }] } });
    assert.deepEqual(anti.chats[0].events.filter(e => e.k === 'prompt').map(e => e.text), ['New.']);
    // A second Claude Code profile (~/.claude_api, as T3 Code uses) is read too.
    b.write(['.claude_api', 'projects', 'p', 'x.jsonl'], claudeSession(false, 3, 100));
    // Kiro CLI: prompts, tool use and replies; folders under temp roots are automated.
    kiroStore(join(b.home, 'AppData', 'Local', 'kiro-cli', 'data.sqlite3'), [{ cwd: '/work/app', turns: [['Build it.', 20, { tool: true }], ['Test it.', 30]] }, { cwd: '/tmp/job', turns: [['Job.', 5]] }]);
    const kiro = readKiro({ file: join(b.home, 'AppData', 'Local', 'kiro-cli', 'data.sqlite3'), Database, since: -Infinity, roots: ['/tmp'], windows: { periods: [{ from: 0, to: null }] } });
    assert.equal(kiro.chats.filter(chat => chat.automated).length, 1);
    const events = kiro.chats.find(chat => !chat.automated).events;
    assert.deepEqual(events.filter(e => e.k === 'prompt').map(e => e.text), ['Build it.', 'Test it.']);
    assert.deepEqual(events.filter(e => e.k === 'reply').map(e => e.words.words), [20, 30]);
    assert.ok(events.some(e => e.k === 'model' && e.model === 'claude-sonnet-5-5'));
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.ok(found.read.includes('Claude Code'));
    assert.equal(found.turns.filter(turn => turn.host === 'Claude Code').length, 3);
    assert.ok(found.read.includes('Kiro'));
  } finally { b.done(); }
});

test('Review 4, item 15: other agents not read by the deadline are named, and the rest of the result still comes', async () => {
  const b = box();
  try {
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-1.jsonl'], [{ sessionId: 's', projectHash: 'h', startTime: at(), kind: 'main' }]);
    claudeChats(b, false, 1, 3, 100);
    const late = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [], othersDeadline: 0 });
    assert.deepEqual(late.late, ['Gemini CLI']);
    assert.ok(!late.unsupported.includes('Gemini CLI'));
    assert.equal(late.turns.length, 3);
    assert.match(render(late, summarize(late.turns)), /\n- Gemini CLI did not finish reading and is not\s+counted$/);
    const normal = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.deepEqual(normal.late, []);
    assert.ok(normal.read.includes('Gemini CLI'));
  } finally { b.done(); }
});

// Fault injection: bad input never stops the run. Each case skips only the broken part and names it.
const cleanEnv = home => ({ ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '', XDG_CONFIG_HOME: '', APPDATA: join(home, 'Roaming'),
  LOCALAPPDATA: join(home, 'Local'), GEMINI_CLI_HOME: '', COPILOT_HOME: '', OPENCODE_DB: '', GROK_HOME: '', CLINE_DIR: '', CLINE_DATA_DIR: '', CLINE_SESSION_DATA_DIR: '', KIRO_HOME: '', VSCODE_PORTABLE: '', SIMPLYSAY_STATS_DEBUG: '' });
// Takes read permission away: chmod on macOS and Linux (not as root), an ACL deny on Windows. Returns a function that gives it back, or null.
function denyRead(file) {
  try {
    if (process.platform === 'win32') {
      execFileSync('icacls', [file, '/deny', '*S-1-1-0:(R)'], { stdio: 'ignore' });
      return () => execFileSync('icacls', [file, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
    }
    if (process.getuid?.() === 0) return null;
    execFileSync('chmod', ['000', file]);
    return () => execFileSync('chmod', ['644', file]);
  } catch { return null; }
}
const symlinkLoop = (link, target) => { try { symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir'); return true; } catch { return false; } };

test('Faults: missing folders, folder settings that point nowhere, and an empty home give a plain result', async () => {
  const b = box();
  try {
    const env = { CLAUDE_CONFIG_DIR: join(b.home, 'no'), CODEX_HOME: join(b.home, 'no'), GROK_HOME: join(b.home, 'no'), COPILOT_HOME: join(b.home, 'no'), GEMINI_CLI_HOME: join(b.home, 'no'),
      OPENCODE_DB: join(b.home, 'no', 'x.db'), CLINE_DIR: join(b.home, 'no'), XDG_CONFIG_HOME: join(b.home, 'no'), XDG_DATA_HOME: join(b.home, 'no'), LOCALAPPDATA: join(b.home, 'no'), APPDATA: join(b.home, 'no') };
    const found = await collect({ home: b.home, env, now: day, temp: [] });
    assert.deepEqual([found.turns.length, found.read, found.problems, found.skipped], [0, [], [], []]);
    assert.match(render(found, summarize(found.turns)), /No chat history found/);
    const gone = await collect({ home: join(b.home, 'no-home'), env: {}, now: day, temp: [] });
    assert.equal(gone.turns.length, 0);
  } finally { b.done(); }
});

test('Faults: a file without read permission is skipped and named; the rest of that agent and the others still count', async (t) => {
  const b = box();
  let restore = [];
  try {
    claudeChats(b, false, 3, 2, 100);
    const locked = b.write(['.claude', 'projects', 'p', 'locked.jsonl'], claudeSession(false, 2, 100));
    const gemini = b.write(['.gemini', 'tmp', 'app', 'chats', 'session-1.json'], [{ sessionId: 's', startTime: at(), messages: [] }]);
    restore = [denyRead(locked), denyRead(gemini)];
    if (restore.includes(null)) { t.skip('cannot take read permission away here'); return; }
    const found = await run(b.home);
    assert.equal(found.turns.length, 6);
    assert.deepEqual(found.skipped, [['Claude Code', 1, 'file'], ['Gemini CLI', 1, 'chat']]);
    assert.match(flat(render(found, summarize(found.turns))), /- Skipped: 1 Claude file and 1 Gemini CLI chat that could not be read/);
  } finally { for (const give of restore) give?.(); b.done(); }
});

test('Faults: locked or busy SQLite is still read without waiting long, and a store that cannot open is named "database locked"', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const file = join(b.home, 'k', 'data.sqlite3');
    kiroStore(file, [{ cwd: '/work/a', turns: [['One.', 10]] }]);
    const writer = new Database(file);
    writer.exec('begin exclusive; insert into conversations values (\'/work/z\', \'{}\')');
    const windows = { periods: [{ from: 0, to: null }] };
    try {
      const started = Date.now();
      const found = readKiro({ file, Database, since: -Infinity, roots: [], windows });
      assert.equal(found.problem, null);
      assert.equal(found.chats.length, 1);
      assert.ok(Date.now() - started < 3000);
    } finally { writer.exec('rollback'); writer.close(); }
    class Busy { constructor() { throw new Error('database is locked'); } }
    assert.equal(readKiro({ file, Database: Busy, since: -Infinity, roots: [], windows }).problem, 'database locked');
    const text = render({ read: [], unsupported: [], problems: [['Kiro', 'database locked'], ['Cursor', 'database locked'], ['OpenCode', 'unknown format']] }, summarize([]));
    assert.match(text, /- Not included: OpenCode\n- Kiro and Cursor were busy; try again later/);
  } finally { b.done(); }
});

test('Faults: corrupt and truncated JSON, JSONL and zst files skip only the broken part', async () => {
  const b = box();
  try {
    // JSONL: a garbage line and a cut last line; the whole rows still count.
    const rows = claudeSession(false, 3, 100).map(row => JSON.stringify(row));
    b.write(['.claude', 'projects', 'p', 'cut.jsonl'], [rows[0], 'not json {', ...rows.slice(1), rows[1].slice(0, 30)]);
    // JSON: a cut Gemini chat is skipped; the whole one counts.
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-cut.json'], ['{"sessionId":"cut","messages":[{"type":"user"']);
    const install = new Date(day - 864e5).toISOString();
    const rule = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK]);
    b.write(['.config', 'simplysay', 'setup.json'], [{ files: [{ path: rule, hosts: ['gemini'], done: true }], installs: { gemini: [{ enabled: install, removed: null, fresh: true }] } }]);
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-ok.json'], [{ sessionId: 'ok', startTime: at(), messages: [gUser('Hi.'), gReply(words(5))] }]);
    // zst: a cut compressed Codex chat.
    if (canReadZstd) {
      const whole = zlib.zstdCompressSync(Buffer.from(codexSession(false, 3, 50).map(row => JSON.stringify(row)).join('\n')));
      const file = join(b.home, ...codexPath(ids[0]));
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file + '.zst', Buffer.concat([whole.subarray(0, 4), Buffer.from('damaged bytes, not a zstd frame')]));
    }
    const found = await run(b.home);
    assert.equal(found.turns.filter(turn => turn.host === 'Claude Code').length, 3);
    assert.equal(found.turns.filter(turn => turn.host === 'Gemini CLI').length, 1);
    assert.deepEqual(found.skipped, [...(canReadZstd ? [['Codex', 1, 'file']] : []), ['Gemini CLI', 1, 'chat']]);
  } finally { b.done(); }
});

test('Faults: unknown schema versions are not guessed at', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const file = join(b.home, '.local', 'share', 'opencode', 'opencode.db');
    mkdirSync(join(file, '..'), { recursive: true });
    const db = new Database(file); db.exec('create table session_v9 (id text)'); db.close();
    b.write(['.cline', 'data', 'sessions', 'a', 'a.messages.json'], [{ version: 2, agent: 'lead', messages: [{ role: 'user', content: 'x' }] }]);
    const found = await run(b.home);
    assert.deepEqual(found.problems, [['OpenCode', 'unknown format']]);
    assert.deepEqual(found.skipped, [['Cline', 1, 'chat']]);
    assert.equal(found.turns.length, 0);
  } finally { b.done(); }
});

test('Faults: a file over the size limit is skipped, and a huge Claude Code line is streamed', async () => {
  const b = box();
  const saved = limits.wholeFile;
  try {
    limits.wholeFile = 1000;
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-big.json'], [{ sessionId: 'big', startTime: at(), messages: [gUser('Hi.'), gReply(words(500))] }]);
    b.write(['.claude', 'projects', 'p', 'big.jsonl'], [cUser('Read this.'), { ...cTool(), pad: 'x'.repeat(5 << 20) }, cText(words(100))]);
    // The other agents are read in their own thread, so the limit is tested on the reader here.
    const gemini = readGemini({ home: b.home, since: -Infinity, roots: [], windows: { periods: [{ from: 0, to: null }] } });
    assert.deepEqual([gemini.skipped, gemini.chats.length], [1, 0]);
    const found = await run(b.home);
    assert.equal(found.turns.filter(turn => turn.host === 'Claude Code').length, 1);
  } finally { limits.wholeFile = saved; b.done(); }
});

test('Faults: symlink loops in chat folders are not followed', async (t) => {
  const b = box();
  try {
    claudeChats(b, false, 2, 2, 50);
    const loops = [symlinkLoop(join(b.home, '.claude', 'projects', 'p', 'loop'), join(b.home, '.claude', 'projects')),
      (mkdirSync(join(b.home, '.grok', 'sessions', 'g'), { recursive: true }), symlinkLoop(join(b.home, '.grok', 'sessions', 'g', 'loop'), join(b.home, '.grok')))];
    if (!loops.every(Boolean)) { t.skip('cannot make links here'); return; }
    const found = await run(b.home);
    assert.equal(found.turns.length, 4);
  } finally { b.done(); }
});

test('Faults: byte order marks and UTF-16 files are read', async () => {
  const b = box();
  try {
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const rows = claudeSession(false, 2, 40).map(row => JSON.stringify(row)).join('\n') + '\n';
    const claude = join(b.home, '.claude', 'projects', 'p', 'bom.jsonl');
    mkdirSync(join(claude, '..'), { recursive: true });
    writeFileSync(claude, Buffer.concat([bom, Buffer.from(rows)]));
    const rule = b.write(['.cline', 'rules.md'], ['<!-- simplysay:begin -->', MARK]);
    const receipt = join(b.home, '.config', 'simplysay', 'setup.json');
    mkdirSync(join(receipt, '..'), { recursive: true });
    writeFileSync(receipt, Buffer.concat([bom, Buffer.from(JSON.stringify({ files: [{ path: rule, hosts: ['cline'], done: true }], installs: { cline: [{ enabled: new Date(day - 864e5).toISOString(), removed: null }] } }))]));
    const cline = join(b.home, '.cline', 'data', 'sessions', 'u', 'u.messages.json');
    mkdirSync(join(cline, '..'), { recursive: true });
    const chat = JSON.stringify({ version: 1, agent: 'lead', messages: [{ role: 'user', content: [{ type: 'text', text: 'Grüße, 你好.' }] }, { role: 'assistant', ts: day, content: [{ type: 'text', text: words(12) }] }] });
    writeFileSync(cline, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(chat, 'utf16le')]));
    const found = await run(b.home);
    assert.equal(found.turns.filter(turn => turn.host === 'Claude Code').length, 2);
    const turns = found.turns.filter(turn => turn.host === 'Cline');
    assert.deepEqual(turns.map(turn => [turn.on, turn.read]), [[true, 12]]);
    assert.deepEqual(found.skipped, []);
  } finally { b.done(); }
});

test('Faults: prompts with a future or missing time are left out and counted', async () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'a.jsonl'], [cUser('Now.'), cText(words(10)), { ...cUser('Future.'), timestamp: '2099-01-01T00:00:00Z' }, cText(words(10)),
      { ...cUser('No time.'), timestamp: 'yesterday' }, cText(words(10))]);
    const found = await run(b.home);
    assert.equal(found.turns.length, 1);
    assert.equal(found.badTimes, 2);
    assert.match(render(found, summarize(found.turns)), /Not counted: 2 prompts with a missing or future time/);
  } finally { b.done(); }
});

test('Faults: a crashed worker thread or other-agents thread does not change the result', async () => {
  const b = box();
  try {
    claudeChats(b, false, 12, 3, 100);
    claudeChats(b, true, 12, 3, 40);
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-1.json'], [{ sessionId: 's', startTime: at(), messages: [gUser('Hi.'), gReply(words(5))] }]);
    const options = { home: b.home, env: {}, now: day + 30 * 864e5, temp: [] };
    const plain = await collect(options);
    const crashed = await collect({ ...options, faults: { worker: 'crash', others: 'crash' } });
    assert.deepEqual(summarize(crashed.turns).overall.percent, summarize(plain.turns).overall.percent);
    assert.deepEqual([crashed.read, crashed.skipped, crashed.late], [plain.read, plain.skipped, plain.late]);
    assert.equal(lastRun.workers, 0); // the crash was seen, and the files were read here
  } finally { b.done(); }
});

test('Faults: without node:sqlite or zstd, those stores are named and the rest counts', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    claudeChats(b, false, 2, 2, 50);
    openCodeStore(join(b.home, '.local', 'share', 'opencode', 'opencode.db'), [{ id: 's', instructions: 'h-off', prompts: 1, words: 5 }]);
    const file = join(b.home, ...codexPath(ids[0]));
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file + '.zst', 'x');
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [], faults: { noSqlite: true, noZstd: true } });
    assert.equal(found.turns.length, 4);
    const text = render(found, summarize(found.turns));
    assert.doesNotMatch(text, /Not included/); // its own note names it
    assert.match(text, /- OpenCode needs Node 22\.15 or later\n- Older Codex chats need Node 22\.15 or later/);
  } finally { b.done(); }
});

test('Faults: a damaged setup receipt is named, and install times are not used', async () => {
  const b = box();
  try {
    claudeChats(b, false, 2, 2, 50);
    b.write(['.config', 'simplysay', 'setup.json'], ['{"installs": {"gemini": [']);
    const found = await run(b.home);
    assert.equal(found.receiptDamaged, true);
    assert.equal(found.turns.length, 4);
    assert.match(render(found, summarize(found.turns)), /- Setup record damaged, so install times were not used/);
  } finally { b.done(); }
});

test('Faults: an interrupted run writes nothing; --debug goes to stderr without chat text; no stack traces', async () => {
  const b = box();
  try {
    claudeChats(b, false, 40, 5, 100);
    b.write(['.claude', 'projects', 'p', 'bad.jsonl'], ['{"type":"user","message":{"content":"SECRET-PROMPT-TEXT"']);
    const list = dir => readdirSync(dir, { recursive: true }).sort().map(name => [name, statSync(join(dir, name)).mtimeMs]);
    const before = list(b.home);
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [script], { env: cleanEnv(b.home), stdio: 'ignore' });
    const exited = new Promise(resolve => child.on('exit', resolve));
    await new Promise(resolve => setTimeout(resolve, 150));
    child.kill();
    await exited;
    assert.deepEqual(list(b.home), before);
    const { spawnSync } = await import('node:child_process');
    const debugRun = spawnSync(process.execPath, [script, '--debug'], { env: cleanEnv(b.home), encoding: 'utf8' });
    assert.equal(debugRun.status, 0);
    assert.doesNotMatch(debugRun.stdout + debugRun.stderr, /SECRET-PROMPT-TEXT|\n\s+at /);
    const quiet = spawnSync(process.execPath, [script], { env: cleanEnv(b.home), encoding: 'utf8' });
    assert.equal(quiet.status, 0);
    assert.equal(quiet.stderr, '');
    const usage = spawnSync(process.execPath, [script, '--bad'], { env: cleanEnv(b.home), encoding: 'utf8' });
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /^Usage: stats/);
    assert.deepEqual(list(b.home), before);
  } finally { b.done(); }
});

test('Cursor: a message blob or bubble listed twice counts once (CLI root and IDE headers)', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    cursorChat(b, 'on', { rules: MARK, prompts: ['One.', 'Two.'], replyWords: 30, mirror: true });
    const cli = readCursorCli({ home: b.home, Database, since: -Infinity, list: [MARK], roots: [] });
    const events = cli.chats[0].events;
    assert.deepEqual(events.filter(e => e.k === 'prompt').map(e => e.text), ['One.', 'Two.']);
    assert.deepEqual(events.filter(e => e.k === 'reply').map(e => e.words?.words ?? null), [null, 30, null, 30]);
    const file = join(b.home, 'ide', 'state.vscdb');
    cursorIdeStore(file, [{ id: 'm', rules: MARK, created: day, prompts: 2, words: 20, mirror: true }]);
    const ide = readCursorIde({ file, Database, since: -Infinity, list: [MARK], roots: [] });
    const ideEvents = ide.chats[0].events;
    assert.equal(ideEvents.filter(e => e.k === 'prompt').length, 2);
    assert.deepEqual(ideEvents.filter(e => e.k === 'reply').map(e => e.words.words), [20, 20]);
    assert.equal(ideEvents.filter(e => e.k === 'tool').length, 2);
  } finally { b.done(); }
});

test('Review 5: instructions by shape, Cline answers after tools, chats across an install, Copilot clients', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // 2. A typed prompt that starts with "# AGENTS.md" and quotes the marker is a prompt, and does not turn SimplySay on.
    b.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', `# AGENTS.md\nPlease explain: ${MARK}`), xMessage('assistant', words(30)), xMessage('user', 'Next.'), xMessage('assistant', words(20))]);
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    const codex = found.turns.filter(turn => turn.host === 'Codex');
    assert.deepEqual(codex.map(turn => [turn.on, turn.read]), [[false, 30], [false, 20]]);
    // 4. Cline: the answer after a tool result belongs to the prompt's turn.
    b.write(['.cline', 'data', 'sessions', 'c', 'c.messages.json'], [{ version: 1, agent: 'lead', messages: [
      { role: 'user', content: [{ type: 'text', text: 'Fix it.' }] }, { role: 'assistant', ts: day, content: [{ type: 'text', text: words(4) }, { type: 'tool_use', id: 't', name: 'run', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] }, { role: 'assistant', ts: day + 1, content: [{ type: 'text', text: words(40) }] }] }]);
    const cline = readCline({ sessionsDir: join(b.home, '.cline', 'data', 'sessions'), legacyDirs: [], since: -Infinity, list: [MARK], windows: { periods: [{ from: 0, to: null }] } });
    const turns = [];
    replayEvents('Cline', cline.chats[0].events, -Infinity, turns, 's', cline.chats[0].decision);
    assert.deepEqual(turns.map(turn => [turn.read, turn.tools]), [[44, 1]]);
    // 5. A Kiro chat with prompts before and after the install is unknown, not off.
    const install = day + 864e5;
    const file = join(b.home, 'k', 'data.sqlite3');
    kiroStore(file, [{ cwd: '/work/a', turns: [['Before.', 10, { at: new Date(install - 60e3).toISOString() }], ['After.', 10, { at: new Date(install + 60e3).toISOString() }]] },
      { cwd: '/work/b', turns: [['Only after.', 10, { at: new Date(install + 120e3).toISOString() }]] }]);
    const kiro = readKiro({ file, Database, since: -Infinity, roots: [], windows: { periods: [{ from: install, to: null }], fresh: true } });
    assert.deepEqual(kiro.chats.map(chat => [chat.cwd, chat.decision.on]), [['/work/b', true]]);
    assert.equal(kiro.notSplit, true);
    // 6. Copilot: a session VS Code's agent host wrote is another client than the CLI.
    copilotChat(b, 'cli', { system: MARK });
    copilotChat(b, 'host', { system: MARK });
    b.write(['.copilot', 'session-state', 'host', 'workspace.yaml'], ['id: host', 'client_name: vscode-agent-host']);
    const copilot = readCopilot({ home: join(b.home, '.copilot'), since: -Infinity, list: [MARK], roots: [] });
    assert.deepEqual(Object.fromEntries(copilot.chats.map(chat => [chat.session, chat.client])), { 'copilot:cli': 'cli', 'copilot:host': 'vscode' });
  } finally { b.done(); }
});

test('Review 5: a global CLAUDE.md hides only its own profile; one odd Cursor chat skips only itself; files with no records are named', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // 7. Profiles.
    b.write(['.claude', 'projects', 'p', 'main.jsonl'], claudeSession(false, 3, 100));
    b.write(['.claude_api', 'projects', 'p', 'api.jsonl'], claudeSession(false, 2, 100));
    b.write(['.claude_api', 'CLAUDE.md'], ['<!-- simplysay:begin -->', MARK]);
    // 9. A file with lines but no record, and a file whose last line is torn.
    b.write(['.claude', 'projects', 'p', 'junk.jsonl'], ['not json', 'still not json']);
    const rows = claudeSession(false, 1, 50).map(row => JSON.stringify(row));
    b.write(['.claude', 'projects', 'p', 'torn.jsonl'], [...rows, rows[0].slice(0, 20)]);
    const found = await run(b.home);
    assert.equal(found.turns.filter(turn => turn.host === 'Claude Code').length, 4);
    assert.equal(found.hidden, 2);
    assert.deepEqual(found.skipped, [['Claude Code', 1, 'file']]);
    // 8. Cursor IDE: a chat with numeric child ids and a row of another shape do not hide the other chats.
    const file = join(b.home, 'ide', 'state.vscdb');
    cursorIdeStore(file, [{ id: 'good', rules: MARK, created: day, prompts: 1 }, { id: 'odd', rules: MARK, created: day + 1000, prompts: 1 }]);
    const db = new Database(file);
    const odd = JSON.parse(db.prepare("select value from cursorDiskKV where key = 'composerData:odd'").get().value);
    db.prepare("update cursorDiskKV set value = ? where key = 'composerData:odd'").run(JSON.stringify({ ...odd, subagentComposerIds: [5], fullConversationHeadersOnly: 7 }));
    db.prepare("insert into cursorDiskKV values ('composerData:bad', ?)").run(JSON.stringify({ composerId: 12 }));
    db.close();
    const ide = readCursorIde({ file, Database, since: -Infinity, list: [MARK], roots: [] });
    assert.equal(ide.problem, null);
    assert.deepEqual(ide.chats.map(chat => chat.session), ['cursor:good']);
    assert.equal(ide.skipped, 1);
  } finally { b.done(); }
});

test('Review 5: Codex instruction messages in every shape Codex writes still turn SimplySay on', async () => {
  const b = box();
  try {
    const shapes = [
      [{ type: 'input_text', text: `# AGENTS.md instructions\n\n<INSTRUCTIONS>\n${MARK}\n</INSTRUCTIONS>` }, { type: 'input_text', text: '<environment_context>\n<cwd>/work</cwd>\n</environment_context>' }],
      [{ type: 'input_text', text: `# AGENTS.md instructions for C:\\work\r\n\r\n<INSTRUCTIONS>\r\n${MARK}\r\n</INSTRUCTIONS>` }],
      [{ type: 'input_text', text: `<user_instructions>\n${MARK}\n</user_instructions>` }],
    ];
    shapes.forEach((content, i) => b.write(codexPath(ids[i]), [xMeta(), xContext('gpt-6.2-sol'), { type: 'response_item', timestamp: at(), payload: { type: 'message', role: 'user', content } },
      xMessage('user', 'Go.'), xMessage('assistant', words(10))]));
    const found = await run(b.home);
    assert.deepEqual(found.turns.map(turn => turn.on), [true, true, true]);
  } finally { b.done(); }
});

test('Review 5 (Opus): Grok forks count copied prompts once; a missing OpenCode text is not "off"; more project rule files; a late agent with a store elsewhere is named', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // O2. A fork starts with a copy of its parent's turns; lines have no times, so only its new prompts count.
    const group = ['.grok', 'sessions', encodeURIComponent('/work/app')];
    const chat = (id, lines, parent, created) => {
      b.write([...group, id, 'summary.json'], [{ created_at: created, ...(parent ? { parent_session_id: parent } : {}) }]);
      b.write([...group, id, 'system_prompt.txt'], [MARK]);
      b.write([...group, id, 'updates.jsonl'], lines);
    };
    chat('src', [kUser('One.', 0), kText(words(10)), kUser('Two.', 1), kText(words(20))], null, '2026-12-01T10:00:00Z');
    chat('fork', [kUser('One.', 0), kText(words(10)), kUser('Two.', 1), kText(words(20)), kUser('Three.', 2), kText(words(30))], 'src', '2026-12-01T11:00:00Z');
    const grok = readGrok({ home: join(b.home, '.grok'), since: -Infinity, list: [MARK], roots: [] });
    const prompts = Object.fromEntries(grok.chats.map(c => [c.events.find(e => e.k === 'prompt') && c.session + ':' + c.events.filter(e => e.k === 'prompt').length, c.events.filter(e => e.k === 'prompt').map(e => e.text)]));
    assert.deepEqual(Object.values(prompts).sort(), [['One.', 'Two.'], ['Three.']]);
    const forkChat = grok.chats.find(c => c.events.some(e => e.k === 'prompt' && e.text === 'Three.'));
    assert.deepEqual(forkChat.events.filter(e => e.k === 'reply').map(e => e.words.words), [30]);

    // O3. A hash without its instruction_blob row may have held SimplySay: unknown, not off.
    const file = join(b.home, 'oc', 'opencode.db');
    openCodeStore(file, [{ id: 'on', instructions: 'h-on', prompts: 5, words: 10 }, { id: 'off', instructions: 'h-off', prompts: 1, words: 10 }, { id: 'gone', instructions: 'h-missing', prompts: 1, words: 10 }]);
    const oc = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: join(b.home, '.config') });
    assert.deepEqual(oc.chats.map(c => [c.session, c.decision.on]).sort(), [['opencode:off', false], ['opencode:on', true]]);
    assert.equal(oc.notSplit, true);

    // O5. Rule folders other agents load (.cursor/rules here) also hide estimated chats.
    const project = join(b.home, 'work', 'app');
    const install = day + 10 * 864e5;
    b.write(['.gemini', 'projects.json'], [{ projects: { [project]: 'app' } }]);
    for (let i = 0; i < 2; i++) {
      const start = install + (i + 1) * 36e5;
      b.write(['.gemini', 'tmp', 'app', 'chats', `session-${i}.jsonl`], [{ sessionId: `s${i}`, projectHash: 'h', startTime: new Date(start).toISOString(), kind: 'main' },
        { id: `u${i}`, timestamp: new Date(start).toISOString(), type: 'user', content: [{ text: `Question ${i}?` }] },
        { id: `r${i}`, timestamp: new Date(start + 1000).toISOString(), type: 'gemini', content: words(50), model: 'gemini-3.5-pro' }]);
    }
    const rule = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [{ path: rule, hosts: ['gemini'], done: true }], installs: { gemini: [{ enabled: new Date(install).toISOString(), removed: null, fresh: true }] } }]);
    const plain = await collect({ home: b.home, env: {}, now: install + 30 * 864e5, temp: [] });
    assert.equal(plain.turns.filter(turn => turn.host === 'Gemini CLI').length, 2);
    b.write(['work', '.cursor', 'rules', 'team', 'simplysay.mdc'], ['---', 'alwaysApply: true', '---', MARK]);
    const held = await collect({ home: b.home, env: {}, now: install + 30 * 864e5, temp: [] });
    assert.equal(held.turns.filter(turn => turn.host === 'Gemini CLI').length, 0);
  } finally { b.done(); }
});

test('Time saved: the comparison at every step and on each side of every boundary', () => {
  const steps = [
    [4.99, null], [5, 'Enough time to brew a cup of tea.'], [9.99, 'Enough time to brew a cup of tea.'],
    [10, 'Enough time to take a short walk.'], [19.99, 'Enough time to take a short walk.'],
    [20, 'Enough time to take a power nap.'], [43.99, 'Enough time to take a power nap.'],
    [44, 'Enough time to watch 2 episodes of a show.'], [65.99, 'Enough time to watch 2 episodes of a show.'],
    [66, 'Enough time to watch 3 episodes of a show.'], [87.99, 'Enough time to watch 3 episodes of a show.'],
    [88, 'Enough time to watch 4 episodes of a show.'], [104.99, 'Enough time to watch 4 episodes of a show.'],
    [105, 'Enough time to watch a movie.'], [209.99, 'Enough time to watch a movie.'],
    [210, 'Enough time to watch 2 movies.'], [315, 'Enough time to watch 3 movies.'], [420, 'Enough time to watch 4 movies.'], [479.99, 'Enough time to watch 4 movies.'],
    [480, "Enough time for a full night's sleep."], [959.99, "Enough time for a full night's sleep."],
    [960, 'Enough time for 2 full nights of sleep.'], [5760, 'Enough time for 12 full nights of sleep.'], [6164.99, 'Enough time for 12 full nights of sleep.'],
    [6165, 'Enough time to fly to the Moon.'], [11717.99, 'Enough time to fly to the Moon.'],
    [11718, 'Enough time to fly to the Moon and back.'], [23435.99, 'Enough time to fly to the Moon and back.'],
    [23436, 'Enough time to fly to the Moon and back 2 times.'], [0, null], [NaN, null], [-5, null],
  ];
  for (const [minutes, line] of steps) assert.equal(timeComparison(minutes), line, String(minutes));
  // Markdown bolds only the part that changes.
  const bold = text => `**${text}**`;
  assert.equal(timeComparison(5, bold), 'Enough time to **brew a cup of tea**.');
  assert.equal(timeComparison(44, bold), 'Enough time to **watch 2 episodes of a show**.');
  assert.equal(timeComparison(105, bold), 'Enough time to **watch a movie**.');
  assert.equal(timeComparison(480, bold), "Enough time for **a full night's sleep**.");
  assert.equal(timeComparison(1440, bold), 'Enough time for **3 full nights of sleep**.');
  assert.equal(timeComparison(6165, bold), 'Enough time to **fly to the Moon**.');
  assert.equal(timeComparison(23436, bold), 'Enough time to **fly to the Moon and back 2 times**.');
  for (let n = 1; n <= 12; n++) assert.equal(timeComparison(n * 480), n === 1 ? "Enough time for a full night's sleep." : `Enough time for ${n} full nights of sleep.`);
  // Apollo 11 (NASA): launch 16 Jul 1969 13:32 UTC, landing 20 Jul 20:17 UTC, splashdown 24 Jul 16:50 UTC.
  assert.equal(TIME_SCALE.moon, (Date.UTC(1969, 6, 20, 20, 17) - Date.UTC(1969, 6, 16, 13, 32)) / 60e3);
  assert.equal(TIME_SCALE.moonAndBack, (Date.UTC(1969, 6, 24, 16, 50) - Date.UTC(1969, 6, 16, 13, 32)) / 60e3);
  // In the output, the line uses the time as shown (rounded down), so the two always agree and neither claims more.
  const found = { read: ['Codex'], unsupported: [] };
  const section = minutes => {
    const percent = 100 * minutes / (100 + minutes);
    const summary = { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50 }],
      overall: { count: READING_RATE, sessions: 10, withoutCount: 50, withWords: 100, withoutWords: 100 + minutes, percent, low: percent - 1, high: percent + 1 } };
    return render(found, summary, { unicode: true }).match(/\nTime saved\n((?:- [^\n]+\n?)+)/)?.[1].trim().replace(/\n- [\d,]+ fewer words?/, '');
  };
  // Driven by words: the words shown are rounded down to 3 significant figures, and the time is read from them.
  const byWords = words => section(words / READING_RATE);
  assert.equal(byWords(1189), '- 4 minutes'); // 1,180 words: 4.96 minutes
  assert.equal(byWords(1190), '- 5 minutes\n- Enough time to brew a cup of tea.');
  assert.equal(byWords(26180), '- 1 hour 40 minutes\n- Enough time to watch 4 episodes of a show.'); // 26,100 words
  assert.equal(byWords(26200), '- 1 hour 50 minutes\n- Enough time to watch a movie.');
  assert.equal(byWords(99960), '- 6 hours 50 minutes\n- Enough time to watch 3 movies.'); // 99,900 words: 419.7 minutes
  assert.equal(byWords(100000), '- 7 hours\n- Enough time to watch 4 movies.'); // 420.2 minutes
  assert.equal(byWords(114999), '- 7 hours 50 minutes\n- Enough time to watch 4 movies.'); // 114,000 words: 479 minutes
  assert.equal(byWords(115000), "- 8 hours\n- Enough time for a full night's sleep.");
  assert.equal(byWords(1469999), '- 102 hours 10 minutes\n- Enough time for 12 full nights of sleep.'); // 1,460,000 words
  assert.equal(byWords(1470000), '- 102 hours 50 minutes\n- Enough time to fly to the Moon.');
  // The words line: 3 significant figures, rounded down; whole words below 1,000; one word is singular.
  const wordsLine = words => render(found, { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50 }],
    overall: { count: 20, sessions: 10, withoutCount: 50, withWords: 100, withoutWords: 100 + words / 20, percent: 100 * (words / 20) / (100 + words / 20), low: 0.001, high: 99.9 } }, { format: 'md', unicode: true }).match(/\n- (\*\*[\d,]+\*\* fewer words?)/)?.[1];
  assert.equal(wordsLine(35749.9), '**35,700** fewer words');
  assert.equal(wordsLine(1239), '**1,230** fewer words');
  assert.equal(wordsLine(845.7), '**845** fewer words');
  assert.equal(wordsLine(99), '**99** fewer words');
  assert.equal(wordsLine(1), '**1** fewer word');
  assert.equal(wordsLine(2399999), '**2,390,000** fewer words');
});

test('Review 6: install edges inside a chat, a thread that dies on one agent, "Not included" from what adds prompts, a fixed order', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // S1. A Kiro chat that starts before an install and ends after its removal had SimplySay for part of it: unknown.
    const install = day + 864e5;
    const file = join(b.home, 'k', 'data.sqlite3');
    kiroStore(file, [{ cwd: '/work/a', turns: [['Before.', 10, { at: new Date(install - 60e3).toISOString() }], ['After removal.', 10, { at: new Date(install + 90e3).toISOString() }]] },
      { cwd: '/work/b', turns: [['Long before.', 10, { at: new Date(install - 120e3).toISOString() }]] },
      { cwd: '/work/c', turns: [['Inside.', 10, { at: new Date(install + 10e3).toISOString() }]] }]);
    const windows = { periods: [{ from: install, to: install + 30e3 }], fresh: true };
    const kiro = readKiro({ file, Database, since: -Infinity, roots: [], windows });
    assert.deepEqual(kiro.chats.map(chat => [chat.cwd, chat.decision.on]), [['/work/b', false], ['/work/c', true]]);
    assert.equal(kiro.notSplit, true);

    // S5. Threads finish in any order; the result is the same either way.
    copilotChat(b, 'c1', { system: MARK, prompts: 2, replyWords: 30 });
    copilotChat(b, 'c2', { system: 'Be nice.', prompts: 2, replyWords: 90 });
    const group = ['.grok', 'sessions', encodeURIComponent('/work/app')];
    for (const [id, system, size] of [['g1', MARK, 20], ['g2', 'Be nice.', 70]]) {
      b.write([...group, id, 'summary.json'], [{ created_at: '2026-12-01T10:00:00Z' }]);
      b.write([...group, id, 'system_prompt.txt'], [system]);
      b.write([...group, id, 'updates.jsonl'], [kUser('Do it.', 0), kText(words(size))]);
    }
    const options = { home: b.home, env: {}, now: day + 30 * 864e5, temp: [] };
    const copilotLast = await collect({ ...options, faults: { slow: { name: 'Copilot', ms: 400 } } });
    const grokLast = await collect({ ...options, faults: { slow: { name: 'Grok', ms: 400 } } });
    assert.ok(copilotLast.turns.some(turn => turn.host === 'Grok') && copilotLast.turns.some(turn => turn.host === 'Copilot'));
    assert.deepEqual(grokLast.turns, copilotLast.turns);

    // S2. A thread that dies while reading one agent: that agent is tried once more in a new thread, then named; the
    // others still count, and the main thread never reads it.
    const crashed = await collect({ ...options, faults: { crashOn: 'Grok' } });
    assert.deepEqual(crashed.problems, [['Grok', 'unreadable data']]);
    assert.ok(crashed.turns.some(turn => turn.host === 'Copilot'));
    assert.ok(!crashed.turns.some(turn => turn.host === 'Grok'));
  } finally { b.done(); }

  // S4. With a result, every agent found that adds no matched prompt is listed (here Codex, which has only a baseline),
  // and an agent that adds some is not, even with chats that could not be split.
  const summary = { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Claude Code', total: 50, count: 2000 }, { host: 'Codex', total: 30, count: 0 }],
    overall: { count: 2000, sessions: 10, withoutCount: 50, withWords: 60, withoutWords: 100, percent: 40, low: 39, high: 41 } };
  const text = render({ read: ['Claude Code', 'Codex', 'Grok'], unsupported: ['Devin'], notSplit: ['Claude Code'] }, summary, { unicode: true });
  assert.match(text, /\n- Not included: Codex, Grok, Devin$/);
});

test('Review 6 (Opus): SQLite needs a Node that takes a file: URL; a clear tiny change never reads as exactly 100%', () => {
  assert.deepEqual(['22.13.0', '22.14.9', '22.15.0', '23.9.0', '23.10.0', '24.0.0', '25.0.0', '20.18.0'].map(sqliteUsable), [false, false, true, false, true, true, true, false]);
  const found = { read: ['Codex'], unsupported: [] };
  const summary = overall => ({ total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50 }], overall: { count: 2000, sessions: 10, withoutCount: 50, ...overall } });
  assert.match(render(found, summary({ withWords: 99.96, withoutWords: 100, percent: 0.04, low: 0.01, high: 0.07 })), /\n\n99\.9% reading time /);
  assert.match(render(found, summary({ withWords: 100.04, withoutWords: 100, percent: -0.04, low: -0.07, high: -0.01 })), /\n\n100\.1% reading time /);
  assert.match(render(found, summary({ withWords: 100, withoutWords: 100, percent: 0, low: 0, high: 0 })), /\n\n100% reading time /);
});

test('Review 7: a malformed line with "type" is no record; OpenCode fork copies count once; one damaged agent in the receipt loses only its own times', { skip: !Database && 'needs Node 22.13 or later' }, async () => {
  const b = box();
  try {
    // R3. A file whose only line looks like a record but does not parse is unreadable.
    claudeChats(b, false, 1, 1, 50);
    b.write(['.claude', 'projects', 'p', 'broken.jsonl'], ['{"type":"user","message":{"role":"user","content":"Hi']);
    const found = await run(b.home);
    assert.deepEqual(found.skipped, [['Claude Code', 1, 'file']]);

    // R2. An OpenCode fork copies its parent's messages with the same times and text: each counts once.
    const file = join(b.home, '.local', 'share', 'opencode', 'opencode.db');
    openCodeStore(file, [{ id: 'p', instructions: 'h-on', prompts: 3, words: 10 }, { id: 'f', fork: 'p', instructions: 'h-on', prompts: 3, words: 10 }]);
    const db = new Database(file);
    db.exec(`update session_message set time_created = time_created - 60000 where session_id = 'f'`); // the copy keeps the parent's times
    db.close();
    const oc = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: join(b.home, '.config') });
    assert.deepEqual([...new Set(oc.chats.map(chat => chat.session))], ['opencode:p']); // one chat for the range
    const all = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.equal(all.turns.filter(turn => turn.host === 'OpenCode').length, 3);
  } finally { b.done(); }

  // R4. A bad date for one agent drops only that agent's install times, and the result names it.
  const c = box();
  try {
    const receipt = c.write(['setup.json'], [{ version: 2, files: [], installs: { kiro: [{ enabled: 'yesterday', removed: null }], cline: [{ enabled: '2026-12-01T10:00:00Z', removed: '2026-12-02T10:00:00Z' }] } }]);
    const windows = installWindows({ file: receipt, list: [MARK] });
    assert.ok(windows.has('cline'));
    assert.ok(!windows.has('kiro'));
    assert.deepEqual(windows.badHosts, ['kiro']);
    const summary = { total: 0, hosts: [], overall: null };
    assert.match(render({ read: ['Kiro'], receiptHosts: ['Kiro'] }, summary, { unicode: true }), /- Setup record damaged for Kiro, so its install times were not used/);
  } finally { c.done(); }
});

test('Review 7 (Opus): only agents that add prompts get lines; huge lists; a prompt with no text ends the turn; Antigravity alone; special files', async () => {
  // Q1. An agent with no matched prompts gets no line; with one agent left, no agent line repeats the header.
  const summary = { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Claude Code', total: 50, count: 2000 }, { host: 'Codex', total: 90, count: 0 }],
    overall: { count: 2000, sessions: 10, withoutCount: 50, withWords: 60, withoutWords: 100, percent: 40, low: 39, high: 41 } };
  const text = render({ read: ['Claude Code', 'Codex'] }, summary, { unicode: true });
  assert.doesNotMatch(text, /- (Claude|Codex):/);
  assert.match(text, /\n- Not included: Codex$/);

  // Q3. The reply to a prompt with no text (an image only) is not added to the prompt before it, for every agent.
  for (const host of ['Gemini CLI', 'OpenCode', 'Cursor', 'Copilot', 'Kiro', 'Cline', 'Codex']) {
    const turns = [];
    replayEvents(host, [{ k: 'prompt', text: 'Fix it.', sig: 'a', at: day }, { k: 'reply', id: 'r1', words: measure(words(10)) }, { k: 'prompt', text: '', sig: '', at: day + 1 }, { k: 'reply', id: 'r2', words: measure(words(99)) }], -Infinity, turns, 's', { on: true });
    assert.deepEqual(turns.map(turn => turn.read), [10], host);
  }

  const b = box();
  try {
    // Q2. A transcript with more rows than a spread allows is still read.
    const rows = [JSON.stringify({ type: 'USER_INPUT', source: 'USER_EXPLICIT', created_at: new Date(day).toISOString(), content: '<USER_REQUEST>Go.</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', source: 'MODEL', created_at: new Date(day + 1000).toISOString(), content: words(10) })];
    const filler = JSON.stringify({ type: 'SYSTEM', source: 'SYSTEM', created_at: new Date(day + 2000).toISOString() });
    const file = join(b.home, '.gemini', 'antigravity', 'brain', 'a', '.system_generated', 'logs', 'transcript_full.jsonl');
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, [...rows, ...Array(150000).fill(filler)].join('\n') + '\n');
    const ag = readAntigravity({ home: b.home, since: -Infinity, windows: { periods: [{ from: 0, to: null }] } });
    assert.equal(ag.skipped, 0);
    assert.equal(ag.chats.length, 1);
    // Q4. Antigravity alone makes ~/.gemini; Gemini CLI is not named.
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.ok(!found.unsupported.includes('Gemini CLI') && !found.read.includes('Gemini CLI'));
    // Q5. A pipe named like a chat file is never opened (POSIX only).
    if (process.platform !== 'win32') {
      mkdirSync(join(b.home, '.claude', 'projects', 'p'), { recursive: true });
      execFileSync('mkfifo', [join(b.home, '.claude', 'projects', 'p', 'pipe.jsonl')]);
      const started = Date.now();
      await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
      assert.ok(Date.now() - started < 10000);
    }
  } finally { b.done(); }
});

test('Review 8: link targets in linear time; zip bombs are bounded; odd field types skip only themselves; image-only Codex prompts and Gemini tool results; Other agents keeps (estimate)', async () => {
  // T1. Link targets are removed the same way, and "](" repeated does not take seconds.
  assert.equal(measure('See [the docs](https://x.y/z "Title") now.').words, measure('See [the docs] now.').words);
  assert.equal(measure('A [b](c d) e').words, 4); // not a link target: the space ends it with no title
  const started = Date.now();
  measure('](' .repeat(40000));
  measure('](a "'.repeat(10000));
  assert.ok(Date.now() - started < 500, `took ${Date.now() - started} ms`);

  const b = box();
  const saved = { ...limits };
  try {
    // T2. A small compressed file that holds far more is stopped: the probe hands it to the stream, which stops at the limit.
    const bomb = join(b.home, 'bomb.jsonl.zst');
    writeFileSync(bomb, zlib.zstdCompressSync(Buffer.alloc(48 << 20, 97)));
    Object.assign(limits, { zstHead: 1 << 20, zstOut: 4 << 20, zstAtOnce: 1 << 20 });
    assert.deepEqual(extractCodexZstHead(bomb, [MARK], []), { whole: true });
    await assert.rejects(extractCodexZst(bomb, [MARK], []), { code: 'TOO_LARGE' });
  } finally { Object.assign(limits, saved); }

  try {
    // T3. A Claude row with a number for cwd does not stop the run.
    claudeChats(b, false, 1, 1, 50);
    b.write(['.claude', 'projects', 'p', 'odd.jsonl'], claudeSession(true, 1, 20).map(row => ({ ...row, cwd: 42 })));
    b.write(['.gemini', 'tmp', 'app', 'chats', 'session-g.json'], [{ sessionId: 'g', startTime: at(), messages: [gUser('Hi.'), gReply(words(5))] }]);
    const found = await run(b.home);
    assert.ok(found.turns.some(turn => turn.host === 'Claude Code'));
    assert.ok(found.read.includes('Gemini CLI'));

    // T4. Codex: the reply to an image-only prompt is not added to the prompt before it.
    const image = { type: 'response_item', timestamp: at(), payload: { type: 'message', role: 'user', content: [{ type: 'input_image', image_url: 'x' }], internal_chat_message_metadata_passthrough: { content_item_kinds: ['user.image'] } } };
    b.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'Look.'), xMessage('assistant', words(2)), image, xMessage('assistant', words(3))]);
    const codex = (await run(b.home)).turns.filter(turn => turn.host === 'Codex');
    assert.deepEqual(codex.map(turn => turn.read), [2]);
  } finally { b.done(); }

  // T5. Gemini: a tool result keeps the turn open, so the final reply still counts.
  const g = box();
  try {
    g.write(['.gemini', 'tmp', 'app', 'chats', 'session-t.json'], [{ sessionId: 't', startTime: at(), messages: [gUser('Run it.'), gReply(words(2), { toolCalls: [{ id: 'c', name: 'shell' }] }),
      { id: `g${uid++}`, timestamp: at(), type: 'user', content: [{ functionResponse: { id: 'c', name: 'shell', response: { output: 'ok' } } }] }, gReply(words(2))] }]);
    const gem = readGemini({ home: g.home, since: -Infinity, roots: [], windows: { periods: [{ from: 0, to: null }] } });
    const turns = [];
    replayEvents('Gemini CLI', gem.chats[0].events, -Infinity, turns, 's', gem.chats[0].decision);
    assert.deepEqual(turns.map(turn => turn.read), [4]);
  } finally { g.done(); }

  // T6. The sixth agent gets its own line, and it says (estimate) when it was split by install times.
  const host = (name, estimated = false) => ({ host: name, total: 50, count: 30, sessions: 2, withWords: 50, withoutWords: 100, percent: 50, estimated });
  const summary = { total: 300, withCount: 180, withoutCount: 100, cjkShare: 0, hosts: [host('A'), host('B'), host('C'), host('D'), host('E'), host('F', true)],
    overall: { count: 180, sessions: 12, withoutCount: 100, withWords: 50, withoutWords: 100, percent: 50, low: 45, high: 55 } };
  const six = render({ read: ['A'] }, summary, { unicode: true });
  assert.match(six, /\n- A: 50%\n- B: 50%\n- C: 50%\n- D: 50%\n- E: 50%\n- F: 50% \(estimate\)\n/);
  assert.doesNotMatch(six, /Other agents/);
});

test('Review 8 (Opus): a shared GEMINI.md keeps a removed agent unknown; bounds near 100; a damaged Cursor IDE store is named; one thread that cannot run loses no agent; home rule folders are global', { skip: !Database && 'needs Node 22.13 or later' }, async () => {
  const b = box();
  try {
    // U1. After "remove gemini", setup keeps ~/.gemini/GEMINI.md for Antigravity; Gemini CLI still loads it.
    const shared = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    const from = Date.UTC(2026, 11, 1), to = Date.UTC(2026, 11, 5);
    const receipt = b.write(['setup.json'], [{ version: 2, files: [{ path: shared, hosts: ['antigravity'], kept: ['gemini'], done: true }],
      installs: { gemini: [{ enabled: new Date(from).toISOString(), removed: new Date(to).toISOString() }], antigravity: [{ enabled: new Date(from).toISOString(), removed: null }] } }]);
    const windows = installWindows({ file: receipt, list: [MARK] });
    assert.equal(windows.get('gemini').unknownFrom, to);
    assert.deepEqual(decideOn({ windows: windows.get('gemini'), at: from + 1 }), { on: true, estimated: true });
    assert.deepEqual(decideOn({ windows: windows.get('gemini'), at: to + 1 }), { on: null });
    writeFileSync(shared, 'Be nice.\n'); // the file no longer holds SimplySay: after the removal is off again
    assert.deepEqual(decideOn({ windows: installWindows({ file: receipt, list: [MARK] }).get('gemini'), at: to + 1 }), { on: false, estimated: true });

    // U4. The Cursor CLI counts while the Cursor IDE store is damaged: Cursor is not "Not included", and the IDE is named.
    cursorChat(b, 'on', { rules: MARK, prompts: ['One.', 'Two.'], replyWords: 30 });
    cursorChat(b, 'off', { replyWords: 90 });
    b.write(['AppData', 'Roaming', 'Cursor', 'User', 'globalStorage', 'state.vscdb'], ['not a database']);
    const found = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [] });
    assert.ok(found.read.includes('Cursor'));
    assert.deepEqual(found.problems, []);
    assert.deepEqual(found.partProblems, ['Cursor IDE']);
    assert.match(render(found, { total: 0, hosts: [], overall: null }, { unicode: true }), /- Cursor IDE chats could not be read/);

    // U5. One thread that cannot run does not lose the agent another thread is reading.
    const crashed = await collect({ home: b.home, env: {}, now: day + 30 * 864e5, temp: [], faults: { others: 'crash-one', slow: { name: 'Cursor', ms: 1500 }, pause: 800 } });
    assert.deepEqual(crashed.turns, found.turns);
    assert.deepEqual(crashed.late, []);

  } finally { b.done(); }

  // Home-level rule folders are the agents' global settings (setup adds SimplySay to ~/.kiro/steering), not a project's:
  // estimated chats in projects under home still count.
  const h = box();
  try {
    const project = join(h.home, 'work', 'app');
    const install = day + 10 * 864e5;
    h.write(['.gemini', 'projects.json'], [{ projects: { [project]: 'app' } }]);
    for (let i = 0; i < 2; i++) {
      const start = install + (i + 1) * 36e5;
      h.write(['.gemini', 'tmp', 'app', 'chats', `session-${i}.jsonl`], [{ sessionId: `s${i}`, projectHash: 'h', startTime: new Date(start).toISOString(), kind: 'main' },
        { id: `u${i}`, timestamp: new Date(start).toISOString(), type: 'user', content: [{ text: `Question ${i}?` }] },
        { id: `r${i}`, timestamp: new Date(start + 1000).toISOString(), type: 'gemini', content: words(50), model: 'gemini-3.5-pro' }]);
    }
    const rule = h.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    h.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, files: [{ path: rule, hosts: ['gemini'], done: true }], installs: { gemini: [{ enabled: new Date(install).toISOString(), removed: null, fresh: true }] } }]);
    h.write(['.kiro', 'steering', 'simplysay.md'], [MARK]);
    h.write(['.cursor', 'rules', 'simplysay.mdc'], [MARK]);
    const homeRules = await collect({ home: h.home, env: {}, now: install + 30 * 864e5, temp: [] });
    assert.equal(homeRules.turns.filter(turn => turn.host === 'Gemini CLI').length, 2);
  } finally { h.done(); }

  // U2. A bound just under 100 shows 99.9, never 100.
  const summary = { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50 }],
    overall: { count: 2000, sessions: 10, withoutCount: 50, withWords: 99, withoutWords: 100, percent: 1, low: 0.04, high: 2 } };
  assert.match(render({ read: ['Codex'] }, summary, { unicode: true }), /\n\n99% reading time \(98–99\.9%\)/);
});

test('More reading: the true percent over 100 with its range, a full bar, and a Time lost section', () => {
  const found = { read: ['Codex'], unsupported: [] };
  // 20 prompts, 238 words more each: 4,760 more words, 20 minutes.
  const summary = overall => ({ total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50, count: 20 }], overall: { count: 20, sessions: 10, withoutCount: 50, ...overall } });
  const text = render(found, summary({ withWords: 2221.6667, withoutWords: 1983.6667, percent: -12, low: -21, high: -4 }), { format: 'md', unicode: true });
  assert.equal(text, [
    '> Replies were not shorter with SimplySay. This often improves with more chats.', '',
    '```', `[${'█'.repeat(40)}]`, '```', '',
    '**112% reading time** (104–121%)',
    '',
    '**Time lost**',
    '- **20 minutes**',
    '- **4,760** more words',
    '',
    '**Prompts calculated**',
    '- With SimplySay: **20**',
    '- Without SimplySay: **50**',
  ].join('\n'));
  // Bounds just over 100 follow the 100.1 rule; with no range, the time line says (estimate).
  assert.match(render(found, summary({ withWords: 101, withoutWords: 100, percent: -0.5, low: -1, high: -0.04 }), { unicode: true }), /\n\n101% reading time \(100\.1–101%\)\n/);
  assert.match(render(found, summary({ withWords: 2221.6667, withoutWords: 1983.6667, percent: -12, low: null, high: null }), { unicode: true }), /\nTime lost\n- 20 minutes \(estimate\)\n- 4,760 more words\n/);
});

test('Chats without SimplySay are read only when they can be a baseline', () => {
  const read = new Set();
  // One prompt and one reply a chat, at its start; the chat's last change is a minute later.
  const chat = (id, at, recorded, extra = {}) => ({ session: id, client: 'c', at, end: at + 60e3, recorded, ...extra,
    events: () => { read.add(id); return [{ k: 'prompt', text: 'Do it.', sig: 'x' + (extra.copyOf ?? id), at }, { k: 'reply', id: 'r' + id, words: { words: 10, code: 0, cjk: 0 } }]; } });
  // Install times decide: SimplySay is on from `on`, and the period is fresh (off before it).
  const on = day + 100 * 864e5;
  const run = candidates => { read.clear(); return settle({ chats: [], notSplit: false, skipped: 0 }, candidates, { periods: [{ from: on - 1000, to: null }], fresh: true }); };
  // No chat with SimplySay: no chat is read, and none is returned.
  assert.deepEqual(run([chat('a', day), chat('b', day + 1e6)]).chats, []);
  assert.equal(read.size, 0);
  // One chat with SimplySay. The baseline needs 30 turns: 1 inside the 30-day window, then the 29 newest older ones.
  const old = Array.from({ length: 40 }, (_, i) => chat('old' + i, day - i * 864e5));
  const result = run([...old, chat('new', on - 5 * 864e5), chat('on', on)]);
  assert.equal(read.size, 1 + 1 + 29);
  assert.ok(read.has('old28') && !read.has('old29'), 'the newest older chats first');
  assert.deepEqual(result.chats.map(item => item.session), [...old.slice(0, 29).map(item => item.session), 'new', 'on']); // the reader's order
  // With 5 turns in the 30-day window, the "already changing" check treats them as "with" and needs the 30 newest
  // turns from before that window as its baseline, so one more older chat is read.
  const recent = Array.from({ length: 5 }, (_, i) => chat('recent' + i, on - (5 + i) * 864e5));
  run([...old, ...recent, chat('on', on)]);
  assert.ok(read.has('old29') && !read.has('old30'));
  // The same when those 5 chats are in a project folder (they may be dropped later, so they do not stop the search,
  // but they still make the check need older turns), even when 30 later chats without SimplySay fill the baseline.
  const projects = recent.map(item => ({ ...item, cwd: '/work' }));
  const after = Array.from({ length: 30 }, (_, i) => chat('after' + i, on + (2 + i) * 864e5));
  read.clear();
  settle({ chats: [], notSplit: false, skipped: 0 }, [...old, ...projects, chat('on', on), ...after], { periods: [{ from: on - 1000, to: on + 864e5 }], fresh: true });
  assert.ok(read.has('old29') && !read.has('old30'));
  // A long chat (an old prompt, a recent last change) is read first, but its old turn does not end the search early.
  run([chat('long', day - 60 * 864e5, undefined, { end: day + 3600e3 }), ...old, chat('new', on - 5 * 864e5), chat('on', on)]);
  assert.ok(read.has('long') && read.has('old28') && !read.has('old29'));
  // A copy of a chat (the same time and text in another chat) counts once, so one more older chat is read.
  run([...old.slice(0, 1), chat('copy', day, undefined, { copyOf: 'old0' }), ...old.slice(1), chat('new', on - 5 * 864e5), chat('on', on)]);
  assert.ok(read.has('copy') && read.has('old28') && !read.has('old29'));
  // A forked family, or a chat without a last-change time, is always read.
  run([...old, chat('fork', day - 90 * 864e5, undefined, { session: 'old39', source: 'f' }), chat('noEnd', day - 80 * 864e5, undefined, { end: undefined }), chat('on', on)]);
  assert.ok(read.has('old39') && read.has('fork') && read.has('noEnd'));
});

test('A byte budget reads the newest files only and names the agent', async () => {
  const b = box();
  try {
    claudeChats(b, false, 6, 2, 100);
    const files = readdirSync(join(b.home, '.claude', 'projects'), { recursive: true }).filter(name => name.endsWith('.jsonl')).map(name => join(b.home, '.claude', 'projects', name));
    files.forEach((file, i) => utimesSync(file, new Date(day + i * 864e5), new Date(day + i * 864e5)));
    const size = statSync(files[0]).size;
    const options = { home: b.home, env: {}, now: day + 30 * 864e5, temp: [] };
    const all = await collect(options);
    const some = await collect({ ...options, budget: size * 2.5 }); // two files fit
    assert.deepEqual(all.capped, []);
    assert.deepEqual(some.capped, ['Claude Code']);
    assert.equal(some.turns.length, 4);
    assert.ok(some.turns.every(turn => turn.at >= Math.min(...all.turns.map(turn => turn.at))));
    assert.match(render({ ...some, budget: BUDGET }, summarize(some.turns), { format: 'md' }), /- \*Read the newest 30 GB of Claude chats\. Run with --all to read everything\.\*$/);
  } finally { b.done(); }
});

test('A home with only the folders setup writes lists no agents', async () => {
  const b = box();
  try {
    // Setup writes rules, skills and config files for every agent it supports, installed or not.
    for (const path of [['.grok', 'rules', 'simplysay.md'], ['.cline', 'rules', 'simplysay.md'], ['.cline', 'skills', 'shorter', 'SKILL.md'],
      ['.kiro', 'steering', 'simplysay.md'], ['.devin', 'rules', 'simplysay.md'], ['.config', 'amp', 'AGENTS.md'],
      ['.copilot', 'instructions', 'simplysay.instructions.md'], ['.cursor', 'rules', 'simplysay.mdc'], ['.cursor', 'plugins', 'local', 'simplysay', 'plugin.json'],
      ['.config', 'opencode', 'simplysay.md'], ['.gemini', 'GEMINI.md'], ['.gemini', 'antigravity', 'skills', 'shorter', 'SKILL.md']]) b.write(path, [MARK]);
    const found = await collect({ home: b.home, env: {}, temp: [] });
    assert.deepEqual(found.read, []);
    assert.deepEqual(found.unsupported, []);
    assert.deepEqual(found.late, []);
    assert.doesNotMatch(render(found, summarize(found.turns)), /Not included/);
  } finally { b.done(); }
});

test('More reading with 2 agents: note, bar, header, agent lines, Time lost, prompts, in that order', () => {
  const summary = { total: 100, withCount: 50, withoutCount: 50, cjkShare: 0,
    hosts: [{ host: 'Claude Code', total: 50, count: 20, sessions: 5, percent: -15, low: -25, high: -6 }, { host: 'Codex', total: 50, count: 20, sessions: 5, percent: -8, low: -20, high: 3 }],
    overall: { count: 40, sessions: 10, withoutCount: 50, withWords: 2221.6667, withoutWords: 1983.6667, percent: -12, low: -21, high: -4 } };
  assert.equal(render({ read: ['Claude Code', 'Codex'], unsupported: [] }, summary, { format: 'md', unicode: true }), [
    '> Replies were not shorter with SimplySay. This often improves with more chats.', '',
    '```', `[${'█'.repeat(40)}]`, '```', '',
    '**112% reading time** (104–121%)',
    '- Claude: **115%** (106–125%)',
    '- Codex: **108%** (97–120%)',
    '',
    '**Time lost**',
    '- **40 minutes**',
    '- **9,520** more words',
    '',
    '**Prompts calculated**',
    '- With SimplySay: **40**',
    '- Without SimplySay: **50**',
  ].join('\n'));
});

test('The "not shorter" note shows only when the shown reading time is 100% or more', () => {
  const found = { read: ['Codex'], unsupported: [] };
  const summary = overall => ({ total: 100, withCount: 50, withoutCount: 50, cjkShare: 0, hosts: [{ host: 'Codex', total: 50, count: 20 }], overall: { count: 20, sessions: 10, withoutCount: 50, ...overall } });
  const rare = /^> Replies were not shorter with SimplySay\. This often improves with more chats\.\n\n```/;
  const md = overall => render(found, summary(overall), { format: 'md' });
  assert.match(md({ withWords: 112, withoutWords: 100, percent: -12, low: -21, high: -4 }), rare);
  assert.match(md({ withWords: 100.04, withoutWords: 100, percent: -0.04, low: -0.05, high: -0.03 }), rare); // shows 100.1%
  assert.match(md({ withWords: 5, withoutWords: 0, percent: -Infinity, low: null, high: null }), rare); // More reading time
  // Agent lines still show under the note.
  const two = { ...summary({ withWords: 112, withoutWords: 100, percent: -12, low: -21, high: -4 }),
    hosts: [{ host: 'Codex', total: 50, count: 20, percent: -12, low: -21, high: -4, sessions: 5 }, { host: 'Claude Code', total: 50, count: 20, percent: -12, low: -21, high: -4, sessions: 5 }] };
  const both = render({ read: ['Codex', 'Claude Code'], unsupported: [] }, two, { format: 'md' });
  assert.match(both, rare);
  assert.match(both, /- Claude: \*\*112%\*\*/);
  assert.match(both, /- Codex: \*\*112%\*\*/);
  assert.match(md({ withWords: 100, withoutWords: 100, percent: 0, low: 0, high: 0 }), rare); // exactly 100%
  const any = /not shorter/;
  assert.doesNotMatch(md({ withWords: 99.96, withoutWords: 100, percent: 0.04, low: 0.03, high: 0.05 }), any); // shows 99.9%
  assert.doesNotMatch(md({ withWords: 60, withoutWords: 100, percent: 40, low: 35, high: 45 }), any); // saving
  assert.doesNotMatch(md({ withWords: 105, withoutWords: 100, percent: -5, low: -20, high: 10 }), any); // no clear change
  assert.doesNotMatch(md({ withWords: 112, withoutWords: 100, percent: -12, low: -21, high: -4, count: 10 }), any); // not enough data
  // Text mode keeps the "> " prefix; the wrapped line starts with "> " again.
  assert.match(render(found, summary({ withWords: 112, withoutWords: 100, percent: -12, low: -21, high: -4 })), /^> Replies were not shorter with SimplySay\. This often improves with\n> more chats\.\n\n\[/);
});

test('Review 9: a kept shared file keeps an install period; forks inherit only SimplySay that came before them; files over the budget are probed, not read; future times decide nothing', async () => {
  const b = box();
  try {
    // W1: the receipt setup 0.2.16 writes for "setup gemini antigravity", then "remove gemini" (checked in a sandbox
    // home): GEMINI.md is kept for Antigravity, Gemini is listed under "kept", and its period stays open.
    const rule = b.write(['.gemini', 'GEMINI.md'], ['<!-- simplysay:begin -->', MARK, '<!-- simplysay:end -->']);
    const receipt = entry => b.write(['.config', 'simplysay', 'setup.json'], [{ version: 2, dirs: [], users: {}, claude: {}, files: [entry],
      installs: { gemini: [{ enabled: '2026-12-01T02:39:46.810-08:00', removed: null, fresh: true }], antigravity: [{ enabled: '2026-12-01T02:39:46.813-08:00', removed: null, fresh: true }] } }]);
    const found = installWindows({ file: receipt({ path: rule, hosts: ['antigravity'], done: true, kept: ['gemini'] }), list: [MARK] });
    assert.deepEqual(found.get('gemini'), { periods: [{ from: Date.parse('2026-12-01T10:39:46.810Z'), to: null }], fresh: true });
    assert.ok(found.has('antigravity'));
    // An older receipt without "kept": the shared GEMINI.md still counts for Gemini while it holds SimplySay.
    assert.ok(installWindows({ file: receipt({ path: rule, hosts: ['antigravity'], done: true }), list: [MARK] }).has('gemini'));
    // A file that no longer holds SimplySay keeps no open period.
    writeFileSync(rule, 'Be nice.\n');
    assert.equal(installWindows({ file: receipt({ path: rule, hosts: ['antigravity'], done: true, kept: ['gemini'] }), list: [MARK] }).has('gemini'), false);
  } finally { b.done(); }

  const c = box();
  try {
    // W4: the base thread turns SimplySay on 5 hours in. A fork from 1 hour in stays off; a fork from 6 hours in is on.
    const stamp = (row, ms) => ({ ...row, timestamp: new Date(ms).toISOString() });
    const file = (time, id) => ['.codex', 'sessions', '2026', '12', '01', `rollout-2026-12-01T${time}-${id}.jsonl`];
    const hour = 3600e3;
    c.write(file('00-00-00', ids[0]), [stamp(xMeta(), day), stamp(xContext('gpt-6.2-sol'), day), stamp(xAgents(false), day + 60e3), stamp(xMessage('user', 'base'), day + 120e3), stamp(xMessage('assistant', 'a'), day + 180e3),
      stamp(xAgents(true), day + 5 * hour), stamp(xMessage('user', 'base on'), day + 5 * hour + 60e3), stamp(xMessage('assistant', 'b'), day + 5 * hour + 120e3)]);
    const fork = (time, id, ms) => c.write(file(time, id), [stamp(xMeta({ history_base: { thread_id: ids[0], end_ordinal_exclusive: 3 } }), ms), stamp(xContext('gpt-6.2-sol'), ms), stamp(xMessage('user', 'fork'), ms + 60e3), stamp(xMessage('assistant', 'c'), ms + 120e3)]);
    fork('01-00-00', ids[1], day + hour);
    fork('06-00-00', ids[2], day + 6 * hour);
    const turns = (await run(c.home)).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.on), [false, false, true, true]); // base, early fork, base on, late fork
  } finally { c.done(); }

  const d = box();
  try {
    // W5: a base thread over the budget is probed up to its first prompt only, so SimplySay that it turns on later is
    // not seen: its fork counts as without. (Read in full, the fork would count as with.)
    const base = d.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', 'first'), xMessage('assistant', 'a'), ...codexSession(true, 40, 200).slice(2)]);
    const forked = d.write(codexPath(ids[1], '02'), [xMeta({ history_base: { thread_id: ids[0], end_ordinal_exclusive: 3 } }), xContext('gpt-6.2-sol'), xMessage('user', 'fork'), xMessage('assistant', 'ok')]);
    utimesSync(base, new Date(day), new Date(day));
    assert.deepEqual(probeCodex(base, [MARK], []), { base: null, marked: false, markedAt: null, startAt: Date.parse(JSON.parse(readFileSync(base, 'utf8').split('\n')[0]).timestamp) });
    assert.equal(extractCodex(base, [MARK], []).marked, true);
    const some = await collect({ home: d.home, env: {}, now: day + 864e5 * 30, temp: [], budget: statSync(forked).size * 2 });
    assert.deepEqual(some.capped, ['Codex']);
    assert.deepEqual(some.turns.map(turn => turn.on), [false]);
  } finally { d.done(); }

  // W3: a future time never counts toward the baseline, so the older chats are still read.
  const read = new Set();
  const on = day + 100 * 864e5;
  const chat = (id, at) => ({ session: id, client: 'c', at, end: at + 60e3, events: () => { read.add(id); return [{ k: 'prompt', text: 'Do it.', sig: 'x' + id, at }, { k: 'reply', id: 'r' + id, words: { words: 10, code: 0, cjk: 0 } }]; } });
  const future = Array.from({ length: 40 }, (_, i) => chat('future' + i, on + (10 + i) * 864e5));
  const old = Array.from({ length: 40 }, (_, i) => chat('old' + i, day - i * 864e5));
  settle({ chats: [], notSplit: false, skipped: 0 }, [...future, ...old, chat('on', on)], { periods: [{ from: on - 1000, to: on + 864e5 }], fresh: true }, on + 864e5);
  assert.ok(read.has('old29') && !read.has('old30'));
  // Without the time limit, the future chats fill the baseline and no older chat is read.
  read.clear();
  settle({ chats: [], notSplit: false, skipped: 0 }, [...future, ...old, chat('on', on)], { periods: [{ from: on - 1000, to: on + 864e5 }], fresh: true });
  assert.ok(!read.has('old0'));
});

test('OpenCode: while the agent runs, chats still in its -wal file are read, and no file is created', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    const file = join(b.home, '.local', 'share', 'opencode', 'opencode.db');
    openCodeStore(file, [{ id: 'on0', instructions: 'h-on', prompts: 1, words: 40 }]);
    const read = () => readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
    // Closed agent, no -wal file: read as before.
    assert.equal(read().chats.length, 1);
    assert.ok(!existsSync(file + '-wal') && !existsSync(file + '-shm'));
    // The agent runs: WAL mode, a new chat not yet checkpointed into the main file.
    const agent = new Database(file);
    try {
      agent.exec('pragma journal_mode = wal; pragma wal_autocheckpoint = 0;');
      agent.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?, ?)').run('live', 'p', null, null, '/work', day + 864e5, day + 864e5 + 1e6);
      agent.prepare('insert into instruction_state values (?, ?, ?)').run('live', JSON.stringify({ 'core/instructions': 'h-on' }), '{}');
      agent.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run('liveu', 'live', 'user', 0, day + 864e5, day + 864e5, JSON.stringify({ text: 'task' }));
      agent.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)').run('livea', 'live', 'assistant', 1, day + 864e5 + 1, day + 864e5, JSON.stringify({ model: { id: 'deepseek-v4.1-flash' }, content: [{ type: 'text', text: words(30) }] }));
      assert.ok(statSync(file + '-wal').size > 0 && existsSync(file + '-shm'));
      const live = read();
      assert.deepEqual(live.chats.map(chat => chat.session).sort(), ['opencode:live', 'opencode:on0']);
      assert.equal(live.walUnread, undefined);
      assert.deepEqual(live.chats.find(chat => chat.session === 'opencode:live').decision, { on: true });
    } finally { agent.close(); }
  } finally { b.done(); }
});

test('OpenCode through T3 Code: the global simplysay.md marks a chat in any project; agent-started chats and chats before a non-fresh install are left out', { skip: !Database && 'needs Node 22.15 or later' }, async () => {
  const b = box();
  try {
    // The shape of a T3 Code OpenCode store (column and key names as found; no real text).
    const config = join(b.home, '.config');
    const file = join(b.home, '.local', 'share', 'opencode', 'opencode.db');
    mkdirSync(join(file, '..'), { recursive: true });
    const db = new Database(file);
    db.exec(`create table session_v2 (id text primary key, project_id text, workspace_id text, parent_id text, fork_session_id text, fork_boundary text, slug text, directory text, path text, title text, version text, agent text, model text, time_created integer, time_updated integer, time_archived integer);
      create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, time_updated integer, data text);
      create table session_part (message_id text, session_id text, ordinal integer, type text, call_id text, time_created integer, time_updated integer, data text);
      create table instruction_state (session_id text primary key, epoch_start integer, through_seq integer, initial_values text, current_values text);
      create table instruction_blob (hash text primary key, value text);`);
    const global = join(config, 'opencode', 'simplysay.md');
    const blob = db.prepare('insert into instruction_blob values (?, ?)');
    blob.run('i-simplysay-repo', JSON.stringify([{ path: global, content: `# SimplySay\n\n${MARK}` }, { path: '/src/SimplySay/AGENTS.md', content: `${MARK}` }]));
    blob.run('i-other-project', JSON.stringify([{ path: global, content: `# SimplySay\n\n${MARK}` }, { path: '/src/other/AGENTS.md', content: 'Be nice.' }]));
    blob.run('i-before', JSON.stringify([{ path: '/src/other/AGENTS.md', content: 'Be nice.' }]));
    blob.run('i-before-repo', JSON.stringify([{ path: '/src/SimplySay/AGENTS.md', content: `${MARK}` }]));
    for (const key of ['codemode', 'skill-guidance', 'date', 'environment', 't3']) blob.run(`h-${key}`, `${key} text`);
    const install = ocDay + 3 * 864e5;
    const session = (id, at, dir, instructions, firstPrompt, model = 'deepseek-v4.1-flash') => {
      db.prepare('insert into session_v2 (id, project_id, directory, title, agent, model, time_created, time_updated) values (?, ?, ?, ?, ?, ?, ?, ?)').run(id, 'p', dir, 'title', 'build', JSON.stringify({ id: model, providerID: 'opencode-go' }), at, at + 600e3);
      db.prepare('insert into instruction_state values (?, ?, ?, ?, ?)').run(id, 0, 9, JSON.stringify({ 'core/codemode': 'h-codemode', 'core/skill-guidance': 'h-skill-guidance', 'core/instructions': instructions, 'core/date': 'h-date', 'core/environment': 'h-environment', 'api/t3-code': 'h-t3' }), '{}');
      const message = db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)');
      let seq = 0;
      message.run(`${id}-s`, id, 'system', seq++, at, at, JSON.stringify({ text: 'system text', time: { created: at } }));
      for (let i = 0; i < 3; i++) {
        const t = at + (i + 1) * 60e3;
        message.run(`${id}-u${i}`, id, 'user', seq++, t, t, JSON.stringify({ text: i ? `next ${i}` : firstPrompt, time: { created: t } }));
        message.run(`${id}-a${i}`, id, 'assistant', seq++, t + 1, t + 1, JSON.stringify({ agent: 'build', model: { id: model, providerID: 'opencode-go' }, content: [{ type: 'reasoning', text: words(300), native: {}, time: {} }, { type: 'tool', id: 't', name: 'bash', state: {}, executed: true, time: {} }], finish: 'tool-calls', cost: 0, tokens: {}, time: {}, snapshot: {}, rawFinish: 'x' }));
        message.run(`${id}-b${i}`, id, 'assistant', seq++, t + 2, t + 2, JSON.stringify({ agent: 'build', model: { id: model, providerID: 'opencode-go' }, content: [{ type: 'text', text: words(40) }], finish: 'stop', cost: 0, tokens: {}, time: {}, snapshot: {}, rawFinish: 'x' }));
        message.run(`${id}-i${i}`, id, 'idle', seq++, t + 3, t + 3, JSON.stringify({ time: { created: t + 3 } }));
      }
    };
    session('repo', install + 3600e3, '/src/SimplySay', 'i-simplysay-repo', 'Fix the bug.');
    session('other', install + 7200e3, '/src/other', 'i-other-project', 'Add a test.');
    session('agent', install + 9000e3, '/src/other', 'i-other-project', '[T3 Code: the agent in T3 thread "x" sent this message]');
    // Before the install: a chat in the SimplySay repo records SimplySay from its AGENTS.md, then a chat elsewhere records
    // none. The older plugin may still have added SimplySay to that one, so it is unknown, not "without".
    session('early', install - 2 * 864e5, '/src/SimplySay', 'i-before-repo', 'Early work.');
    session('before', install - 864e5, '/src/other', 'i-before', 'Old work.');
    // Before any SimplySay OpenCode plugin could exist: its record without SimplySay is "without".
    session('ancient', OPENCODE_PLUGIN_FIRST - 864e5, '/src/other', 'i-before', 'Older work.');
    db.close();
    const receipt = { periods: [{ from: install, to: null }], fresh: false };
    const out = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], windows: receipt, configHome: config });
    const turns = [];
    for (const chat of out.chats) replayEvents('OpenCode', chat.events, -Infinity, turns, chat.session, chat.decision, chat.client);
    // Both person chats count as "with" (the other project only through the global file); each prompt is one turn
    // with the final text only; the agent-started chat and the chat before the install are left out.
    assert.deepEqual([...new Set(turns.map(turn => turn.session))].sort(), ['opencode:ancient', 'opencode:early', 'opencode:other', 'opencode:repo']);
    assert.ok(turns.every(turn => turn.on === (turn.session !== 'opencode:ancient') && turn.model === 'deepseek-v4.1-flash' && turn.read === 40 && turn.tools === 1));
    assert.equal(turns.length, 12);
    assert.equal(out.notSplit, true); // the chat before the install
  } finally { b.done(); }
});

test('Cursor: a deleted chat (a composerData row with no value) is skipped quietly; the unsaved-chats note is plain', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const file = join(b.home, 'state.vscdb');
    cursorIdeStore(file, [{ id: 'c', rules: MARK, created: day }]);
    const db = new Database(file);
    db.prepare('insert into cursorDiskKV values (?, ?)').run('composerData:gone', null);
    db.prepare('insert into cursorDiskKV values (?, ?)').run('composerData:odd', '{"no":"id"}');
    db.close();
    const out = readCursorIde({ file, Database, since: -Infinity, list: [MARK], roots: [], windows: undefined });
    assert.equal(out.skipped, 1); // only the row of another shape
    assert.equal(out.chats.length, 1);
  } finally { b.done(); }
  const text = render({ read: ['OpenCode'], unsupported: [], walUnread: ['OpenCode'] }, summarize([]), { unicode: true, format: 'md' });
  assert.match(text, /\n- \*OpenCode: the newest chats are not saved to disk yet, so they are not counted\*$/);
});

test('OpenCode: chats without SimplySay are read only for a group with 5 or more prompts with it', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const read = prompts => {
      const file = join(b.home, `oc${prompts}.db`);
      openCodeStore(file, [{ id: 'on', instructions: 'h-on', prompts, words: 40 }, ...many(40, i => ({ id: `off${i}`, instructions: 'h-off', prompts: 1, words: 100 }))], ocDay);
      return readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
    };
    // 4 prompts with SimplySay: no group can be compared, so no chat without it is read.
    assert.deepEqual(read(4).chats.map(chat => chat.session), ['opencode:on']);
    // 5 prompts: the group is compared, and its baseline is read.
    const five = read(5);
    assert.equal(five.chats.length, 41);
    const turns = [];
    for (const chat of five.chats) replayEvents('OpenCode', chat.events, -Infinity, turns, chat.session, chat.decision, chat.client);
    assert.deepEqual([turns.filter(turn => turn.on).length, turns.filter(turn => !turn.on).length], [5, 40]);
  } finally { b.done(); }
});

// A store in the T3 Code OpenCode shape, with the session's model. Each chat: [id, minutes after ocDay, recorded
// SimplySay, prompts, session model (null: none), reply model, a recorded model switch, first prompt text (optional), the session it forks (optional)].
function t3OpenCodeStore(file, chats, { sessionModel = true } = {}) {
  mkdirSync(join(file, '..'), { recursive: true });
  const db = new Database(file);
  db.exec(`create table session_v2 (id text primary key, parent_id text, fork_session_id text, directory text, ${sessionModel ? 'model text, ' : ''}time_created integer, time_updated integer);
    create table session_message (id text primary key, session_id text, type text, seq integer, time_created integer, time_updated integer, data text);
    create table instruction_state (session_id text primary key, initial_values text, current_values text);
    create table instruction_blob (hash text primary key, value text);`);
  db.prepare('insert into instruction_blob values (?, ?)').run('h-on', `# Rules\n\n${MARK}`);
  db.prepare('insert into instruction_blob values (?, ?)').run('h-off', '# Rules\n\nBe nice.');
  const message = db.prepare('insert into session_message values (?, ?, ?, ?, ?, ?, ?)');
  for (const [id, minutes, on, prompts, model, replyModel, switched, firstText, forkOf = null] of chats) {
    const at = ocDay + minutes * 60e3;
    if (sessionModel) db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?, ?)').run(id, null, forkOf, '/work', model === null ? null : JSON.stringify({ id: model, providerID: 'p' }), at, at + 600e3);
    else db.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?)').run(id, null, forkOf, '/work', at, at + 600e3);
    db.prepare('insert into instruction_state values (?, ?, ?)').run(id, JSON.stringify({ 'core/instructions': on ? 'h-on' : 'h-off' }), '{}');
    let seq = 0;
    if (switched) message.run(`${id}-sw`, id, 'model-switched', seq++, at, at, '{}');
    for (let i = 0; i < prompts; i++) {
      const time = at + (i + 1) * 1000;
      message.run(`${id}-u${i}`, id, 'user', seq++, time, time, JSON.stringify({ text: i === 0 && firstText != null ? firstText : `task ${i}` }));
      message.run(`${id}-a${i}`, id, 'assistant', seq++, time + 1, time + 1, JSON.stringify({ model: { id: replyModel }, content: [{ type: 'text', text: words(on ? 40 : 100) }] }));
    }
  }
  db.close();
}

test('OpenCode: the session model narrows the baseline read, and the result equals the full read', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const chats = [
      ...many(6, i => [`on${i}`, 1000 + i, true, 1, 'm-a', 'm-a', false]), // 6 prompts with SimplySay on model A
      ...many(10, i => [`a${i}`, 1100 + i, false, 1, 'm-a', 'm-a', false]), // its baseline
      ...many(10, i => [`b${i}`, 1200 + i, false, 1, 'm-b', 'm-b', false]), // another model: not read
      ['none', 1300, false, 1, null, 'm-a', false], // no session model: read
      ['switch', 1301, false, 1, 'm-b', 'm-a', true], // a recorded switch: read
    ];
    const read = sessionModel => {
      const file = join(b.home, `${sessionModel}.db`);
      t3OpenCodeStore(file, chats, { sessionModel });
      const out = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
      const turns = [];
      for (const chat of out.chats) replayEvents('OpenCode', chat.events, -Infinity, turns, chat.session, chat.decision, chat.client);
      return { sessions: out.chats.map(chat => chat.session.slice(9)).sort(), summary: summarize(turns.map(turn => ({ ...turn, host: 'OpenCode' }))) };
    };
    const narrow = read(true), full = read(false);
    assert.ok(!narrow.sessions.some(id => id.startsWith('b')) && narrow.sessions.includes('none') && narrow.sessions.includes('switch'));
    assert.ok(full.sessions.includes('b0'));
    assert.deepEqual(narrow.summary.overall, full.summary.overall);
    assert.equal(narrow.summary.overall.withoutCount, 12);
  } finally { b.done(); }
});

test('OpenCode: a chat an agent started is skipped from its prompts alone, and the result is unchanged', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const agent = '[T3 Code: the agent in T3 thread "x" sent this message, not the user.]\n\nDo the task.';
    const firsts = [agent, `<system-reminder>context</system-reminder>\n${agent}`, '', 'Delegated task: check it'];
    const chats = [
      ...many(6, i => [`on${i}`, 1000 + i, true, 1, 'm-a', 'm-a', false]),
      ...many(10, i => [`p${i}`, 1100 + i, false, 1, 'm-a', 'm-a', false]), // started by the person
      ...firsts.map((text, i) => [`g${i}`, 1200 + i, false, 3, 'm-a', 'm-a', false, text]), // started by an agent, except g2 (no text first)
    ];
    const file = join(b.home, 'agent.db');
    t3OpenCodeStore(file, chats);
    const out = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
    const sessions = out.chats.map(chat => chat.session.slice(9));
    assert.deepEqual(sessions.filter(id => id.startsWith('g')), ['g2']);
    // The skip follows Chat's own rule: each skipped chat, replayed in full, gives no turns.
    for (const text of firsts) {
      const turns = [];
      const events = [text, 'task 1', 'task 2'].flatMap((t, i) => [{ k: 'prompt', text: t, sig: t, at: day + i }, { k: 'reply', id: `r${i}`, words: measure('some words') }]);
      replayEvents('OpenCode', events, -Infinity, turns, 's', { on: false }, 'v2');
      assert.equal(startedByAgent([text, 'task 1', 'task 2']), turns.length === 0, text);
    }
    const turns = [];
    for (const chat of out.chats) replayEvents('OpenCode', chat.events, -Infinity, turns, chat.session, chat.decision, chat.client);
    assert.equal(summarize(turns.map(turn => ({ ...turn, host: 'OpenCode' }))).overall.withoutCount, 12); // 10 + g2's 2 later prompts
  } finally { b.done(); }
});

test('OpenCode: a resumed chat from before the first plugin, a bad row, and a fork with another model', { skip: !Database && 'needs Node 22.15 or later' }, () => {
  const b = box();
  try {
    const before = (OPENCODE_PLUGIN_FIRST - 1500 - ocDay) / 60e3; // prompts 0.5 s before and 0.5 s after the first plugin
    const chats = [
      ...many(6, i => [`on${i}`, 1000 + i, true, 1, 'm-a', 'm-a', false]),
      ['old', before, false, 2, 'm-a', 'm-a', false],
      ['bad', 1100, false, 1, 'm-a', 'm-a', false],
      ['src', 1101, false, 1, 'm-a', 'm-a', false],
      ['fork', 1102, false, 1, 'm-b', 'm-a', false, null, 'src'], // copied replies of m-a, no recorded switch
    ];
    const file = join(b.home, 'review.db');
    t3OpenCodeStore(file, chats);
    const db = new Database(file);
    db.prepare("update session_message set data = '{bad' where id = 'bad-u0'").run();
    db.close();
    const out = readOpenCode({ file, Database, since: -Infinity, list: [MARK], roots: [], configHome: b.home });
    assert.equal(out.problem, null); // a bad row skips only its chat
    const sources = out.chats.map(chat => chat.source.slice(9));
    assert.ok(!sources.includes('bad') && sources.includes('fork') && sources.includes('old'));
    assert.ok(out.notSplit);
    const turns = [];
    for (const chat of out.chats) replayEvents('OpenCode', chat.events, -Infinity, turns, chat.session, chat.decision, chat.client, chat.source);
    assert.equal(turns.filter(turn => turn.source === 'opencode:old').length, 1); // the prompt after the first plugin is unknown
  } finally { b.done(); }
});
