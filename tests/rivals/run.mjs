// Paid inference fixtures. Copy this file and the inputs outside the repository first.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [host, scenario, arm, trial] = process.argv.slice(2);
const models = {
  sol: 'gpt-6.2-sol', terra: 'gpt-6.1-terra', haiku: 'claude-haiku-5-5', opus: 'claude-opus-5-5',
  sonnet: 'claude-sonnet-5-5', flash: 'opencode-go/deepseek-v4.1-flash',
};
if (!Object.hasOwn(models, host) || ![scenario, arm, trial].every(x => x && /^[a-z0-9]+$/.test(x)))
  throw Error('Expected host, scenario, arm and trial');
const model = models[host];
const codex = model.startsWith('gpt-');
const claude = model.startsWith('claude-');
const root = realpathSync(process.cwd());
const check = p => {
  for (let dir = realpathSync(p); ; dir = dirname(dir)) {
    for (const file of ['AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md',
      '.claude/CLAUDE.md', '.claude/AGENTS.md', '.claude/CLAUDE.local.md', '.git'])
      if (existsSync(join(dir, file))) throw Error('Use a clean external folder without ' + file);
    if (dirname(dir) === dir) break;
  }
};
check(root);
if (root !== realpathSync(dirname(fileURLToPath(import.meta.url)))) throw Error('Stage runner outside checkout');
const path = name => join(root, name);
const read = name => readFileSync(path(name), 'utf8').replace(/\r\n/g, '\n');
const sha = s => createHash('sha256').update(s).digest('hex');
const suite = JSON.parse(read('cases.json'))[scenario];
const fromFile = false;
const packageText = fromFile ? read(arm === 'file' ? 'SKILL.md' : arm + '.md') : '';
const policy = arm === 'off' ? '' : read('arms/' + arm + '.md').trim();
if (!suite || (arm !== 'off' && !policy)) throw Error('Missing scenario or instructions');
const prefix = suite.prefix ?? 'Your messages go directly to the person asking. Use only the supplied facts and local files. Read every file the person names. No other actions, delegation or external access.';
const key = [host, scenario, arm, trial].join('-');
function folder(name) {
  mkdirSync(path(name), { recursive: true });
  check(path(name));
  return path(name);
}
const env = { ...process.env };
for (const k of Object.keys(env)) if (k !== 'CODEX_EXE' && /^(CLAUDE|CODEX|T3|OPENCODE|AI_AGENT|ANTHROPIC)/i.test(k)) delete env[k];
if (codex) {
  env.CODEX_HOME = folder('codex-home');
  delete env.CODEX_THREAD_ID;
  delete env.CODEX_SESSION_ID;
} else if (!claude) {
  env.XDG_DATA_HOME ||= join(homedir(), '.local', 'share');
  env.HOME = env.USERPROFILE = folder('op-home');
  env.XDG_CONFIG_HOME = folder('op-config');
  folder('op-config/opencode');
  for (const flag of ['CLAUDE_CODE', 'CLAUDE_CODE_PROMPT', 'PROJECT_CONFIG', 'EXTERNAL_SKILLS'])
    env['OPENCODE_DISABLE_' + flag] = 'true';
  for (const flag of ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_CONFIG_DIR']) delete env[flag];
}
const output = join(folder('results'), key + '.json');
if (existsSync(output)) throw Error('Choose a fresh trial');
const dir = join(folder('../iso/' + sha(key).slice(0, 12)), 'w');
mkdirSync(dir);
env.PWD = dir; delete env.OLDPWD; delete env.INIT_CWD;
check(dir);
if (fromFile) writeFileSync(join(dir, 'SKILL.md'), packageText, {flag:'wx'});
let session;
function command(input) {
  if (codex) return [env.CODEX_EXE || 'codex', 'exec', '--ignore-user-config', '--skip-git-repo-check',
    '--sandbox', 'read-only', '--json', '-m', model, '-c', 'model_reasoning_effort="low"',
    '-c', 'project_doc_max_bytes=0', '-c', 'web_search="disabled"',
    ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []),
    ...(session ? ['resume', session] : []), input];
  if (claude) return ['claude', '-p', '--safe-mode', '--restricted', '--strict-mcp-config',
    '--tools', 'Read', '--model', model, '--effort', 'low', '--output-format', 'stream-json', '--verbose',
    ...(session ? ['--resume', session] : []), input];
  return ['opencode', 'run', '--standalone', '--archived', '--format', 'json', '--model', model + '#low',
    ...(session ? ['--session', session] : ['--title', 'Synthetic multi-turn evaluation']), input];
}
async function invoke(input) {
  const [exe, ...args] = command(input);
  const proc = spawn(exe, args, {cwd: dir, env, windowsHide: true, stdio: ['ignore','pipe','pipe'], timeout: 180000});
  let raw = '', err = '';
  proc.stdout.setEncoding('utf8').on('data', x => raw += x);
  proc.stderr.setEncoding('utf8').on('data', x => err += x);
  const code = await new Promise((res, rej) => proc.once('error', rej).once('close', res));
  const events = raw.trim().split(/\r?\n/).filter(Boolean).map(s => JSON.parse(s));
  if (code || !events.length || events.some(e => e.is_error || e.type === 'turn.failed'))
    throw Error('Failed turn: ' + (events.at(-1)?.error?.message || err.slice(-300) || events.at(-1)?.subtype || code));
  return events;
}
const result = {host, model, effort:'low', scenario, arm, trial, policyHash:sha(policy),
  inputHash:sha(prefix + JSON.stringify(suite)), turns:[]};
if (fromFile) result.fileHash = sha(packageText);
for (const [index, { ask, files = {} }] of suite.turns.entries()) {
  for (const [name, content] of Object.entries(files)) {
    if (!/^[a-z0-9]+\.txt$/.test(name)) throw Error('Bad fixture');
    writeFileSync(join(dir, name), content, {flag:'wx'});
  }
  const instructions = arm === 'off' ? '' : arm === 'plainask' ? policy : 'This skill is already on for the whole session. Follow it in every reply without mentioning it.\n\n' + policy;
  const input = index ? ask : [instructions, prefix, ask].filter(Boolean).join('\n\n');
  const t0 = Date.now();
  const events = await invoke(input);
  const ms = Date.now() - t0;
  const id = codex ? events.find(e => e.type === 'thread.started')?.thread_id :
    claude ? events.find(e => e.subtype === 'init')?.session_id : events.find(e => e.part)?.part.sessionID;
  if (!id || (session && session !== id)) throw Error('Session continuity lost');
  session = id;
  const trace = [];
  let usage;
  function message(text, phase) {
    if (text?.trim()) trace.push({text:text.replaceAll(dir.replaceAll('\\','/'), 'OUTPUT').replaceAll(dir, 'OUTPUT'), phase});
  }
  function tool(name, args, ok) {
    const names = [...new Set(JSON.stringify(args).match(/SKILL\.md|[a-z0-9]+\.txt/gi) || [])];
    trace.push({tool:name, names, ok});
  }
  if (codex) {
    for (const e of events) {
      if (e.type !== 'item.completed') continue;
      const it = e.item;
      if (it.type === 'agent_message') message(it.text, it.phase);
      else if (it.type === 'command_execution') tool('read',it.command,it.exit_code === 0);
      else if (!['reasoning','tool_call'].includes(it.type)) throw Error('Unexpected event ' + it.type);
    }
    usage = events.findLast(e => e.type === 'turn.completed')?.usage;
    if (usage) usage = [usage.input_tokens, usage.output_tokens, usage.reasoning_output_tokens];
  } else if (claude) {
    for (const e of events.filter(e => e.type === 'assistant')) {
      if (e.message.model !== model) throw Error('Model mismatch');
      for (const b of e.message.content) {
        if (b.type === 'text') message(b.text);
        if (b.type === 'tool_use') {
          if (b.name !== 'Read') throw Error('Unexpected tool ' + b.name);
          const response = events.flatMap(e => e.type === 'user' ? e.message.content : [])
            .find(x => x.tool_use_id === b.id);
          tool('read', b.input, !!response && !response.is_error);
        }
      }
    }
    const last = events.find(e => e.type === 'result' && e.subtype === 'success');
    if (!trace.some(e => e.text) && last?.result) message(last.result);
    const u = last?.usage;
    if (u) usage = [u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, u.output_tokens];
  } else {
    const {messages} = JSON.parse(execFileSync('opencode',['session','export','--standalone',session],
      {cwd:dir,env,windowsHide:true,encoding:'utf8',maxBuffer:10_000_000}));
    const history = messages.filter(m => m.type === 'user');
    if (history.length !== index+1 || history.at(-1).text !== input) throw Error('History mismatch');
    const replies = messages.slice(messages.findLastIndex(m => m.type === 'user')+1).filter(m => m.type === 'assistant');
    if (replies.at(-1)?.finish !== 'stop') throw Error('Unfinished OpenCode turn');
    usage = [0,0,0];
    for (const {model:m,content,tokens:t} of replies) {
      if (m.providerID+'/'+m.id !== model || m.variant !== 'low') throw Error('Model or effort mismatch');
      usage[0] += t.input + t.cache.read + t.cache.write;
      usage[1] += t.output;
      usage[2] += t.reasoning;
      for (const b of content) {
        if (b.type === 'text') message(b.text);
        if (b.type === 'tool') {
          if (!['read','glob','list','grep'].includes(b.name)) throw Error('Unexpected tool ' + b.name);
          tool(b.name,b.state.input,b.state.status === 'completed');
        }
      }
    }
  }
  if (!usage?.[0] || !usage[1] || !trace.at(-1)?.text) throw Error('Missing usage or final text');
  const lastTool = trace.findLastIndex(x => x.tool);
  for (const [i,e] of trace.entries()) if (e.text) e.phase ||= i < lastTool ? 'progress' : 'final';
  result.turns.push({trace,usage,ms});
  console.log(key, index+1, trace.map(e => e.tool ? e.names.join(',') : e.phase+' '+e.text.split(/\s+/).length));
}
writeFileSync(output, JSON.stringify(result,null,2)+'\n', {flag:'wx'});
