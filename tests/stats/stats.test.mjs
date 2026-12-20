// Checks the stats command on small fake logs written here. It never reads real chats.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { collect, countWords, duration, firstSentence, releasedMarkers, render, summarize } from '../../skills/simplysay-stats/stats.mjs';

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
const cTool = (model = 'claude-opus-5-5') => ({ type: 'assistant', uuid: `u${uid++}`, timestamp: at(), message: { id: `m${uid}`, model, content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' } }] } });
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
const xAgents = on => xMessage('user', `# AGENTS.md instructions for /work\n\n${on ? MARK : 'Be nice.'}`);
const xCall = () => ({ type: 'response_item', timestamp: at(), payload: { type: 'function_call', name: 'shell', arguments: '{}' } });
const codexSession = (on, count, replyWords, model = 'gpt-6.2-sol') => [
  xMeta(), xContext(model), xAgents(on),
  ...Array.from({ length: count }, (_, i) => [xMessage('user', `task ${i}`), xCall(), xMessage('assistant', words(replyWords))]).flat(),
];
const codexPath = (id, dd = '01') => ['.codex', 'sessions', '2026', '12', dd, `rollout-2026-12-${dd}T00-00-00-${id}.jsonl`];
const ids = ['0199a000-0000-7000-8000-000000000001', '0199a000-0000-7000-8000-000000000002', '0199a000-0000-7000-8000-000000000003', '0199a000-0000-7000-8000-000000000004'];

const run = home => collect({ home, env: {}, now: day + 864e5 * 30 });
const report = home => { const found = run(home); return render(found, summarize(found.turns)); };

test('Claude Code: compares chats with and without SimplySay and shows the saving', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 100));
    b.write(['.claude', 'projects', 'p', 'on.jsonl'], claudeSession(true, 20, 40));
    const found = run(b.home);
    assert.deepEqual(found.read, ['Claude Code']);
    const summary = summarize(found.turns);
    assert.equal(summary.overall.count, 20);
    assert.equal(summary.overall.withoutWords, 100);
    assert.equal(summary.overall.withWords, 40);
    const text = render(found, summary);
    assert.match(text, /Without SimplySay: 100 words to read per prompt \(30 prompts\)/);
    assert.match(text, /With SimplySay: {4}40 words to read per prompt \(20 prompts\)/);
    assert.match(text, /About 60% less to read: about 5 minutes saved over 20 prompts at 240 words a minute\./);
    assert.match(text, /This is an estimate\./);
  } finally { b.done(); }
});

test('Claude Code: progress messages count, code blocks, tools, subagents and non-person rows do not', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 's.jsonl'], [
      cHook(`${MARK}`),
      cUser('please fix it'),
      cText('Looking now.'), // 2 words of progress
      cTool(), cResult(),
      cText('Fixed it.\n```js\nconst a = 1; const b = 2;\n```'), // 2 words, code left out
      cUser('<system-reminder>not a person</system-reminder>'),
      cText(words(50), { row: { isSidechain: true } }),
      cUser('Summary of earlier chat', { isCompactSummary: true }),
      cUser(`${MARK} pasted by the skill`, { isMeta: true }),
      { ...cText(words(70)), message: { id: 'syn', model: '<synthetic>', content: [{ type: 'text', text: words(70) }] } },
      '{"type":"assistant","message":{"content":[{"type":"text","text":"half a li',
    ]);
    b.write(['.claude', 'projects', 'p', 'subagents', 'agent-1.jsonl'], claudeSession(true, 5, 300));
    b.write(['.claude', 'projects', 'p', 'sdk.jsonl'], claudeSession(false, 5, 300).map(row => ({ ...row, entrypoint: 'sdk-cli' })));
    const { turns } = run(b.home);
    assert.equal(turns.length, 1);
    assert.deepEqual(turns[0], { host: 'Claude Code', on: true, model: 'claude-opus-5-5', kind: 'task', at: turns[0].at, read: 4 });
  } finally { b.done(); }
});

test('Claude Code: only SessionStart hook output or the skill text marks a chat as with SimplySay', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'a.jsonl'], [cHook(MARK, 'PostToolUse'), cUser(`Why does ${MARK} appear here?`), cText('Because.')]);
    b.write(['.claude', 'projects', 'p', 'b.jsonl'], [cUser('/simplysay explain', {}), cUser(`# SimplySay\n${MARK}`, { isMeta: true }), cText('Short answer.')]);
    const turns = run(b.home).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.on), [false, true]);
  } finally { b.done(); }
});

test('Claude Code: resumed sessions are counted once, and repeated script prompts are left out', () => {
  const b = box();
  try {
    const rows = claudeSession(false, 3, 10);
    b.write(['.claude', 'projects', 'p', 'first.jsonl'], rows);
    b.write(['.claude', 'projects', 'p', 'resumed.jsonl'], rows);
    const script = 'Run the nightly check and report the results in the usual format please.';
    b.write(['.claude', 'projects', 'q', 'bot.jsonl'], Array.from({ length: 4 }, () => [cUser(script), cText('done')]).flat());
    assert.equal(run(b.home).turns.length, 3);
  } finally { b.done(); }
});

test('Chats started by another agent are left out', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'child.jsonl'], [cUser('Delegated task: review the diff'), cText(words(400)), cUser('one more thing'), cText(words(400))]);
    b.write(['.claude', 'projects', 'p', 'main.jsonl'], [cUser('hi'), cText('hello'), cUser('[T3 Code: the agent finished]'), cText(words(30)), cUser('thanks'), cText('ok')]);
    const turns = run(b.home).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.read), [1, 1]);
  } finally { b.done(); }
});

test('Codex: the AGENTS.md message marks the chat, continued threads inherit it, subagents and exec runs are left out', () => {
  const b = box();
  try {
    b.write(codexPath(ids[0]), codexSession(false, 12, 90));
    b.write(codexPath(ids[1]), codexSession(true, 10, 30));
    b.write(codexPath(ids[1], '02'), [xMeta({ history_base: 'x' }), xContext('gpt-6.2-sol'), ...Array.from({ length: 10 }, (_, i) => [xMessage('user', `more ${i}`), xCall(), xMessage('assistant', words(30))]).flat()]);
    b.write(codexPath(ids[2]), [xMeta({ source: { subagent: 'review' } }), ...codexSession(true, 5, 500).slice(1)]);
    b.write(codexPath(ids[3]), [xMeta({ originator: 'codex_exec' }), ...codexSession(false, 5, 500).slice(1)]);
    const found = run(b.home);
    assert.deepEqual(found.read, ['Codex']);
    const summary = summarize(found.turns);
    assert.equal(summary.withCount, 20);
    assert.equal(summary.withoutCount, 12);
    assert.deepEqual([summary.overall.withoutWords, summary.overall.withWords], [90, 30]);
    assert.ok(found.turns.every(turn => turn.kind === 'task' && turn.model === 'gpt-6.2-sol'));
  } finally { b.done(); }
});

test('Only the same agent, model and kind of work are compared', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 100, { model: 'claude-sonnet-5-5' }));
    b.write(['.claude', 'projects', 'p', 'on.jsonl'], claudeSession(true, 25, 40));
    const text = report(b.home);
    assert.match(text, /Too early to estimate what you saved: 0 of 20 prompts/);
    assert.doesNotMatch(text, /less to read/);
  } finally { b.done(); }
});

test('Messages for no history, no SimplySay chats, nothing to compare and more reading', () => {
  const b = box();
  try {
    assert.match(report(b.home), /No chat history found for Claude Code or Codex/);
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 3, 100));
    assert.match(report(b.home), /No chats with SimplySay found/);
    rmSync(join(b.home, '.claude', 'projects', 'p', 'off.jsonl'));
    b.write(['.claude', 'projects', 'p', 'on.jsonl'], claudeSession(true, 25, 40));
    const nothing = report(b.home);
    assert.match(nothing, /With SimplySay: 40 words to read per prompt \(25 prompts\)/);
    assert.match(nothing, /No chats without SimplySay are left to compare/);
    assert.match(nothing, /In our tests, .* That is a test result, not your own chats\./);
    assert.doesNotMatch(nothing, /saved over/);
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 20));
    assert.match(report(b.home), /No reading saved: about 100% more to read with SimplySay\./);
  } finally { b.done(); }
});

test('Unsupported agents are named, not read', () => {
  const b = box();
  try {
    b.write(['.local', 'share', 'opencode', 'opencode.db'], ['not a database']);
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 3, 100));
    assert.match(report(b.home), /Not read: OpenCode\. This agent is not supported yet\./);
  } finally { b.done(); }
});

test('The command writes nothing and uses no network module', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'off.jsonl'], claudeSession(false, 30, 100));
    b.write(['.claude', 'projects', 'p', 'on.jsonl'], claudeSession(true, 20, 40));
    const list = dir => readdirSync(dir, { recursive: true }).sort().map(name => [name, statSync(join(dir, name)).mtimeMs]);
    const before = list(b.home);
    const output = execFileSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, HOME: b.home, USERPROFILE: b.home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '' } });
    assert.match(output, /About 60% less to read/);
    assert.deepEqual(list(b.home), before);
    const imports = [...readFileSync(script, 'utf8').matchAll(/from '([^']+)'/g)].map(match => match[1]).sort();
    assert.deepEqual(imports, ['node:fs', 'node:os', 'node:path', 'node:url']);
  } finally { b.done(); }
});

test('Every released text is found, including the one in this package', () => {
  const skill = readFileSync(new URL('../../skills/simplysay/SKILL.md', import.meta.url), 'utf8');
  const first = firstSentence(skill);
  assert.ok(first && first.length > 15, 'The skill text must start with a sentence');
  assert.ok(releasedMarkers.includes(first), `Add "${first}" to releasedMarkers in skills/simplysay-stats/stats.mjs when this text ships, so older chats are still found after the next change.`);
});

test('Word counts and durations', () => {
  assert.equal(countWords("Don't run it. See docs/x.md, v2.1 and 3 files.\n```\ncode here\n```"), 9);
  assert.equal(duration(0.5), 'less than a minute');
  assert.equal(duration(1), '1 minute');
  assert.equal(duration(59), '59 minutes');
  assert.equal(duration(434), '7 hours 10 minutes');
  assert.equal(duration(120), '2 hours');
});

test('Claude Code: IDE context keeps the prompt, host notifications end the turn, and this command is not counted', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 's.jsonl'], [
      cUser('first question'), cText(words(10)),
      cUser([{ type: 'text', text: '<ide_opened_file>The user opened a.js</ide_opened_file>' }, { type: 'text', text: 'second question' }]), cText(words(50)),
      cUser('<task-notification>done</task-notification>', { origin: { kind: 'task-notification' } }), cText(words(80)),
      cUser('<command-name>/simplysay-stats</command-name>'), cText(words(100)),
    ]);
    const turns = run(b.home).turns.sort((x, y) => x.at - y.at);
    assert.deepEqual(turns.map(turn => turn.read), [10, 50]);
  } finally { b.done(); }
});

test('Claude Code: a resumed file keeps the /simplysay activation for its new turns', () => {
  const b = box();
  try {
    const old = [cUser('/simplysay hi'), cUser(`${MARK}`, { isMeta: true }), cText('short')];
    b.write(['.claude', 'projects', 'p', 'a-first.jsonl'], old);
    b.write(['.claude', 'projects', 'p', 'b-resumed.jsonl'], [...old, cUser('new question'), cText('new answer')]);
    assert.deepEqual(run(b.home).turns.map(turn => turn.on), [true, true]);
  } finally { b.done(); }
});

test('Claude Code: chats in a project whose CLAUDE.md holds SimplySay are left out and named', () => {
  const b = box();
  try {
    const project = join(b.home, 'work');
    b.write(['work', 'CLAUDE.md'], ['# Rules', `<!-- simplysay:begin new ${'a'.repeat(64)} -->`, MARK, '<!-- simplysay:end -->']);
    b.write(['.claude', 'projects', 'p', 'hidden.jsonl'], claudeSession(false, 5, 40).map(row => ({ ...row, cwd: project })));
    b.write(['.claude', 'projects', 'p', 'plugin.jsonl'], claudeSession(true, 2, 40).map(row => ({ ...row, cwd: project })));
    const found = run(b.home);
    assert.equal(found.hidden, 5);
    assert.deepEqual(found.turns.map(turn => turn.on), [true, true]);
    assert.match(render(found, summarize(found.turns)), /5 Claude Code prompts left out: SimplySay is in a CLAUDE\.md file/);
  } finally { b.done(); }
});

test('Codex: a model switch does not relabel the earlier reply', () => {
  const b = box();
  try {
    b.write(codexPath(ids[0]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(true), xMessage('user', 'one'), xMessage('assistant', 'a b'), xContext('gpt-6.3-astra'), xMessage('user', 'two'), xMessage('assistant', 'c')]);
    assert.deepEqual(run(b.home).turns.sort((x, y) => x.at - y.at).map(turn => turn.model), ['gpt-6.2-sol', 'gpt-6.3-astra']);
  } finally { b.done(); }
});

test('Codex: forks inherit from their base thread, archived chats are read, and $simplysay marks the chat', () => {
  const b = box();
  try {
    b.write(['.codex', 'archived_sessions', `rollout-2026-12-01T00-00-00-${ids[0]}.jsonl`], codexSession(true, 1, 5));
    b.write(codexPath(ids[1]), [xMeta({ history_base: { thread_id: ids[0], end_ordinal_exclusive: 3 } }), xContext('gpt-6.2-sol'), xMessage('user', 'fork'), xMessage('assistant', 'ok')]);
    b.write(codexPath(ids[2]), [xMeta(), xContext('gpt-6.2-sol'), xAgents(false), xMessage('user', '$simplysay go'), xMessage('user', `<skill>\n${MARK}\n</skill>`), xMessage('assistant', 'done')]);
    const turns = run(b.home).turns;
    assert.equal(turns.length, 3);
    assert.ok(turns.every(turn => turn.on));
  } finally { b.done(); }
});

test('A very long line and a large history are handled', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'big.jsonl'], [cUser('q'), cText(words(250000))]);
    assert.equal(run(b.home).turns[0].read, 250000);
  } finally { b.done(); }
  const many = Array.from({ length: 200000 }, (_, i) => ({ host: 'Codex', on: i % 2 === 0, model: 'm', kind: 'task', at: i, read: 10 }));
  assert.equal(summarize(many).since, 0);
});

test('Odd results read plainly: no Infinity, no "0% less", and no Claude Code note for Codex users', () => {
  const found = { read: ['Codex'], unsupported: [] };
  const turns = (on, count, read) => Array.from({ length: count }, (_, i) => ({ host: 'Codex', on, model: 'm', kind: 'task', at: i, read }));
  assert.match(render(found, summarize([...turns(false, 20, 0), ...turns(true, 20, 30)])), /No reading saved: more to read with SimplySay\./);
  assert.match(render(found, summarize([...turns(false, 20, 100), ...turns(true, 20, 100)])), /No reading saved: about the same amount to read/);
  const nothing = render(found, summarize(turns(true, 20, 30)));
  assert.match(nothing, /No chats without SimplySay are left to compare/);
  assert.doesNotMatch(nothing, /Claude Code deletes/);
});

test('The simplysay stats entry point and --days', () => {
  const tool = fileURLToPath(new URL('../../simplysay.mjs', import.meta.url));
  const b = box();
  try {
    const env = { ...process.env, HOME: b.home, USERPROFILE: b.home, CLAUDE_CONFIG_DIR: '', CODEX_HOME: '', XDG_DATA_HOME: '' };
    assert.match(execFileSync(process.execPath, [tool, 'stats', '--days', '7'], { encoding: 'utf8', env }), /No chat history found/);
    assert.throws(() => execFileSync(process.execPath, [tool, 'stats', '--days', 'x'], { encoding: 'utf8', env, stdio: 'pipe' }), /Usage: stats/);
  } finally { b.done(); }
});

test('Flash review cases: prompts starting with <, parent CLAUDE.md, repeated commands, CJK, --days and all left out', () => {
  const b = box();
  try {
    b.write(['.claude', 'projects', 'p', 'tag.jsonl'], [cUser('first'), cText('a'), cUser('<Button> crashes the build'), cText(words(5))]);
    assert.deepEqual(run(b.home).turns.sort((x, y) => x.at - y.at).map(turn => turn.read), [1, 5]);
    rmSync(join(b.home, '.claude'), { recursive: true });
    b.write(codexPath(ids[0]), [xMeta(), xContext('m'), xMessage('user', 'first'), xMessage('assistant', 'a'), xMessage('user', '<div> is not centered'), xMessage('assistant', words(5)), xMessage('user', '<environment_context>cwd</environment_context>'), xMessage('assistant', words(2))]);
    assert.deepEqual(run(b.home).turns.sort((x, y) => x.at - y.at).map(turn => turn.read), [1, 7]);
    rmSync(join(b.home, '.codex'), { recursive: true });

    b.write(['.claude', 'projects', 'p', 'cmd.jsonl'], Array.from({ length: 5 }, () => [cUser('<command-name>/simplysay</command-name>\n<command-args></command-args>'), cUser(MARK, { isMeta: true }), cText('ok')]).flat());
    assert.equal(run(b.home).turns.length, 5);

    b.write(['work', 'CLAUDE.md'], [MARK]);
    b.write(['.claude', 'projects', 'p', 'sub.jsonl'], claudeSession(false, 3, 10).map(row => ({ ...row, cwd: join(b.home, 'work', 'sub', 'deeper') })));
    assert.equal(run(b.home).hidden, 3);
    rmSync(join(b.home, '.claude', 'projects', 'p', 'cmd.jsonl'));
    const found = run(b.home);
    const text = render(found, summarize(found.turns));
    assert.match(text, /No chats to count in Claude Code\./);
    assert.doesNotMatch(text, /No chat history found/);

    const old = collect({ home: b.home, env: {}, days: 1, now: Date.now() + 864e5 * 400 });
    assert.match(render(old, summarize(old.turns)), /No chats to count in the last 1 day in Claude Code\./);
  } finally { b.done(); }
  assert.ok(countWords("这是一个很长的中文回答，包含了许多需要阅读的内容。") >= 10, "Chinese is split into words");
  assert.equal(countWords('Run 测试 now'), 3);
});
