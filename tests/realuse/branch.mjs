// Paid live runs. Delivers each arm through the agent's real install route in a throwaway home.
// node live.mjs <host:effort> <casefile> <case> <arm> <trial>
// arm = off | <name> (arms/<name>.md through the real route) | <name>+<delivery> (delivery: ctx = Claude additionalContext with a lead line, turn = add per-turn reminder)
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

// Branch runner: one j1 turn 1, then fork the session into a plain follow-up and a /shorter follow-up.
// node branch.mjs <host:effort> <casefile> <case> <trial> [skill arms, comma list; default shorter-s2]
// One skill arm is saved as arm j1short; a list saves each skill under its own arm name.
// The /shorter turn is simulated: the skill body follows the command, as a host expands a slash command.
const [hostEffort, caseFile, scenario, trial, skillArm = 'shorter-s2'] = process.argv.slice(2); const armSpec = 'j1';
const [host, effort] = hostEffort.split(':');
const models = { sol: 'gpt-6.2-sol', astra: 'gpt-6.3-astra', haiku: 'claude-haiku-5-5', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', flash: 'opencode-go/deepseek-v4.1-flash' };
const model = models[host];
if (!model || !effort || ![scenario, armSpec, trial].every(x => x && /^[a-z0-9+]+$/.test(x))) throw Error('Expected host:effort casefile case arm trial');
const [arm, delivery = 'route'] = armSpec.split('+');
const codex = model.startsWith('gpt-'), claude = model.startsWith('claude-');
const root = realpathSync(process.cwd());
const check = p => { for (let dir = realpathSync(p); ; dir = dirname(dir)) {
  for (const f of ['AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md', '.claude', '.git', 'opencode.json']) if (existsSync(join(dir, f)) && dir !== root) throw Error('Instruction file above: ' + join(dir, f));
  if (dirname(dir) === dir) break; } };
check(root);
const read = f => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');
const sha = s => createHash('sha256').update(s).digest('hex');
const suite = JSON.parse(read(caseFile))[scenario];
if (!suite) throw Error('No case');
const policy = arm === 'off' ? '' : read('arms/' + arm + '.md').trim();
const reminder = delivery === 'turn' ? read('arms/' + arm + '.turn.md').trim() : '';
const key = [hostEffort.replace(':', '-'), scenario, armSpec.replace('+', '-'), trial].join('_');
const out = b => join(root, 'results', [hostEffort.replace(':', '-'), scenario, b, trial].join('_') + '.json');
const skills = skillArm.split(','), armOf = k => skills.length === 1 ? 'j1short' : k;
const output = out(armOf(skills[0]));
mkdirSync(join(root, 'results'), { recursive: true });
if ([...skills.map(armOf), 'j1plain'].some(a => existsSync(out(a)))) throw Error('Exists ' + key);
const box = join(root, 'iso', sha(key).slice(0, 12));
rmSync(box, { recursive: true, force: true });
const dir = join(box, 'w');
mkdirSync(dir, { recursive: true });
for (const [name, content] of Object.entries(suite.files || {})) writeFileSync(join(dir, name), content);
const env = { ...process.env };
for (const k of Object.keys(env)) if (k !== 'CODEX_EXE' && /^(CLAUDE|CODEX|T3|OPENCODE|AI_AGENT|ANTHROPIC)/i.test(k)) delete env[k];
env.PWD = dir;
let settings;
if (codex) {
  env.CODEX_HOME = join(box, 'codex-home'); mkdirSync(env.CODEX_HOME);
  cpSync(join(homedir(), '.codex', 'auth.json'), join(env.CODEX_HOME, 'auth.json'));
  if (policy) writeFileSync(join(env.CODEX_HOME, 'AGENTS.md'), policy + '\n');
} else if (claude) {
  const hooks = {};
  if (policy) {
    const script = join(box, 'hook.mjs');
    const out = delivery === 'ctx'
      ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: read('arms/_ctxlead.md').trim() + '\n\n' + policy } })
      : policy;
    writeFileSync(script, `process.stdout.write(${JSON.stringify(out)});\n`);
    hooks.SessionStart = [{ matcher: 'startup|clear|compact', hooks: [{ type: 'command', command: `node "${script.replaceAll('\\', '/')}"` }] }];
    if (reminder) {
      const r = join(box, 'turn.mjs');
      writeFileSync(r, `process.stdout.write(${JSON.stringify(reminder)});\n`);
      hooks.UserPromptSubmit = [{ hooks: [{ type: 'command', command: `node "${r.replaceAll('\\', '/')}"` }] }];
    }
  }
  if (suite.reminderEvery) {
    const r = join(box, 'remind.mjs'), n = join(box, 'count.txt');
    writeFileSync(r, `import fs from "node:fs";const f=${JSON.stringify(n)};const c=(fs.existsSync(f)?+fs.readFileSync(f,"utf8"):0)+1;fs.writeFileSync(f,String(c));if(c%${suite.reminderEvery}===0)process.stdout.write(JSON.stringify({hookSpecificOutput:{hookEventName:"PostToolUse",additionalContext:"The user hasn't heard from you in a while \u2014 say in a few words what you're doing, then continue."}}));\n`);
    hooks.PostToolUse = [{ matcher: '.*', hooks: [{ type: 'command', command: `node "${r.replaceAll('\\', '/')}"` }] }];
  }
  settings = join(box, 'settings.json');
  writeFileSync(settings, JSON.stringify({ hooks }));
} else {
  env.XDG_DATA_HOME ||= join(homedir(), '.local', 'share');
  env.HOME = env.USERPROFILE = join(box, 'op-home'); mkdirSync(env.HOME);
  env.XDG_CONFIG_HOME = join(box, 'op-config');
  mkdirSync(join(env.XDG_CONFIG_HOME, 'opencode', 'plugins'), { recursive: true });
  writeFileSync(join(env.XDG_CONFIG_HOME, 'opencode', 'opencode.json'), JSON.stringify({ permission: { edit: 'deny', bash: 'deny', webfetch: 'deny', task: 'deny' } }));
  if (policy) writeFileSync(join(env.XDG_CONFIG_HOME, 'opencode', 'plugins', 'simplysay.js'),
    `const text = ${JSON.stringify(policy)};\nexport default { id: 'simplysay', async setup(ctx) { await ctx.session.hook('context', e => { e.system.push({ type: 'text', text }); }); },\n  async server() { return { 'experimental.chat.system.transform': async (_i, o) => { o.system.push(text); } }; } };\n`);
  for (const f of ['CLAUDE_CODE', 'CLAUDE_CODE_PROMPT', 'PROJECT_CONFIG', 'EXTERNAL_SKILLS']) env['OPENCODE_DISABLE_' + f] = 'true';
}
let session, fork = false;
function command(input) {
  if (codex) return [process.env.CODEX_EXE || 'codex', 'exec', '--ignore-user-config', '--skip-git-repo-check', '--sandbox', 'read-only', '--json', '-m', model,
    '-c', `model_reasoning_effort="${effort}"`, '-c', 'web_search="disabled"', '-c', 'approval_policy="never"',
    ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []), ...(session ? ['resume', session] : []), input];
  if (claude) return ['claude', '-p', '--setting-sources', '', '--settings', settings, '--strict-mcp-config', '--tools', 'Read,Grep,Glob',
    '--model', model, '--effort', effort, '--output-format', 'stream-json', '--verbose', ...(session ? ['--resume', session] : []), ...(fork ? ['--fork-session'] : []), input];
  return ['opencode', 'run', '--standalone', '--archived', '--format', 'json', '--model', model + '#' + effort,
    ...(session ? ['--session', session] : ['--title', 'Synthetic evaluation']), ...(fork ? ['--fork'] : []), input];
}
async function invoke(input) {
  const [exe, ...args] = command(input);
  const proc = spawn(exe, args, { cwd: dir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000, shell: false });
  let raw = '', err = '';
  proc.stdout.setEncoding('utf8').on('data', x => raw += x);
  proc.stderr.setEncoding('utf8').on('data', x => err += x);
  const code = await new Promise((res, rej) => proc.once('error', rej).once('close', res));
  const events = raw.trim().split(/\r?\n/).filter(Boolean).flatMap(s => { try { return [JSON.parse(s)]; } catch { return []; } });
  if (code || !events.length || events.some(e => e.is_error || e.type === 'turn.failed'))
    throw Error('Failed turn: ' + (events.at(-1)?.error?.message || err.slice(-300) || code));
  return events;
}

const bodyOf = k => read('arms/' + k + '.md').replace(/^---\n[\s\S]*?\n---\n/, '').trim();
// SHORTER_DELIVERY=real sends the command the way each host does. Claude Code: command tags, the body with
// $ARGUMENTS filled in, or "ARGUMENTS: <words>" appended when the body has no $ARGUMENTS. Codex: "$shorter <words>"
// with the skill body beside it. sv8 keeps $ARGUMENTS filled in on Codex too, as its best case.
const realSlash = (k, arg) => { const body = bodyOf(k), uses = body.includes('$ARGUMENTS');
  if (claude) return '<command-name>/shorter</command-name><command-args>' + (arg || '') + '</command-args>\n\n' + body.replaceAll('$ARGUMENTS', arg || '') + (!uses && arg ? '\n\nARGUMENTS: ' + arg : '');
  return '$shorter' + (arg ? ' ' + arg : '') + '\n\n<skill name="shorter">\n' + body.replaceAll('$ARGUMENTS', arg || '') + '\n</skill>'; };
const slash = (k, arg) => process.env.SHORTER_DELIVERY === 'real' && !k.startsWith('hand') ? realSlash(k, arg) : k.startsWith('hand') ? (arg ? bodyOf(k) + ' My question: ' + arg : 'Still too long.') : '/shorter' + (arg ? ' ' + arg : '') + '\n\n<skill name="shorter">\n' + bodyOf(k).replaceAll('$ARGUMENTS', arg || '(none)') + '\n</skill>';
async function turn(result, ask, first) {
  const t0 = Date.now();
  const events = await invoke(ask);
  const index = first ? 0 : 1;
  const id = codex ? events.find(e => e.type === 'thread.started')?.thread_id : claude ? events.find(e => e.subtype === 'init')?.session_id : events.find(e => e.part)?.part.sessionID;
  if (!id || (session && !fork && session !== id) || (fork && id === session)) throw Error('Session continuity lost');
  fork = false;
  session = id;
  const trace = []; let usage;
  const message = (text, phase) => { if (text?.trim()) trace.push({ text: text.replaceAll(dir.replaceAll('\\', '/'), 'OUTPUT').replaceAll(dir, 'OUTPUT'), phase }); };
  const tool = (name, ok) => trace.push({ tool: name, ok });
  if (codex) {
    for (const e of events) { if (e.type !== 'item.completed') continue; const it = e.item;
      if (it.type === 'agent_message') message(it.text, it.phase === 'commentary' ? 'progress' : it.phase === 'final_answer' ? 'final' : undefined);
      else if (!['reasoning'].includes(it.type)) tool(it.type, it.exit_code === undefined || it.exit_code === 0); }
    const u = events.findLast(e => e.type === 'turn.completed')?.usage; if (u) usage = [u.input_tokens, u.output_tokens, u.reasoning_output_tokens];
  } else if (claude) {
    if (index === 0 && policy && !events.some(e => e.subtype === 'hook_response' || e.subtype === 'init')) throw Error('No init');
    for (const e of events.filter(e => e.type === 'assistant')) {
      if (e.message.model !== model) throw Error('Model mismatch ' + e.message.model);
      for (const b of e.message.content) { if (b.type === 'text') message(b.text); if (b.type === 'tool_use') tool(b.name, true); } }
    const last = events.find(e => e.type === 'result' && e.subtype === 'success');
    const u = last?.usage; if (u) usage = [u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, u.output_tokens];
  } else {
    const { messages } = JSON.parse(execFileSync('opencode', ['session', 'export', '--standalone', session], { cwd: dir, env, windowsHide: true, encoding: 'utf8', maxBuffer: 50_000_000 }));
    const replies = messages.slice(messages.findLastIndex(m => m.type === 'user') + 1).filter(m => m.type === 'assistant');
    if (replies.at(-1)?.finish !== 'stop') throw Error('Unfinished OpenCode turn');
    usage = [0, 0, 0];
    for (const { model: m, content, tokens: t } of replies) {
      if (m.providerID + '/' + m.id !== model || m.variant !== effort) throw Error('Model or effort mismatch');
      usage[0] += t.input + t.cache.read + t.cache.write; usage[1] += t.output; usage[2] += t.reasoning;
      for (const b of content) { if (b.type === 'text') message(b.text); if (b.type === 'tool') tool(b.name, b.state.status === 'completed'); } }
  }
  if (!trace.some(x => x.text)) throw Error('No text');
  const lastTool = trace.findLastIndex(x => x.tool);
  const texts = trace.filter(x => x.text);
  for (const [i, e] of trace.entries()) if (e.text) e.phase ||= (i < lastTool ? 'progress' : 'final');
  // only the last text message is final
  for (const e of texts.slice(0, -1)) if (e.phase === 'final') e.phase = 'progress';
  texts.at(-1).phase = 'final';
  result.turns.push({ trace, usage, ms: Date.now() - t0 });
  console.log(result.arm, key, result.turns.length, trace.map(e => e.tool ? 'T' : e.phase[0] + e.text.split(/\s+/).length).join(' '));
}
const base = { host, model, effort, scenario, set: suite.set, delivery, trial, policyHash: sha(policy) };
const plain = { ...base, arm: 'j1plain', turns: [] };
await turn(plain, suite.ask1, true);
const root1 = session, home1 = env.CODEX_HOME;
if (codex) for (const k of skills) cpSync(home1, home1 + '-' + k, { recursive: true });
await turn(plain, 'Too much text to read. ' + suite.focus, false);
await turn(plain, 'Still too long.', false);
const done = [plain];
for (const k of skills) {
  const short = { ...base, arm: armOf(k), skill: k, skillHash: sha(bodyOf(k)), turns: [structuredClone(plain.turns[0])] };
  session = root1; fork = true;
  if (codex) { env.CODEX_HOME = home1 + '-' + k; fork = false; }
  await turn(short, slash(k, suite.focus), false);
  await turn(short, slash(k, ''), false);
  done.push(short);
}
for (const r of done) writeFileSync(out(r.arm), JSON.stringify(r, null, 2) + '\n', { flag: 'wx' });
rmSync(box, { recursive: true, force: true });
