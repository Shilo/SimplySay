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
