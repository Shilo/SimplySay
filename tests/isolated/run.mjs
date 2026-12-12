// Run a fixed set of synthetic examples in clean, external directories only.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(process.cwd());
const read = name => readFileSync(join(root, name), 'utf8').replace(/\r\n/g, '\n');
const check = path => {
  for (let dir = realpathSync(path); ; dir = dirname(dir)) {
    for (const file of ['AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md', '.claude/CLAUDE.md', '.git']) {
      if (existsSync(join(dir, file))) throw new Error('Use a clean external directory without ' + file);
    }
    if (dirname(dir) === dir) return;
  }
};
check(root);
if (root !== realpathSync(dirname(fileURLToPath(import.meta.url)))) throw new Error('Copy the runner to the external directory first.');
const [host, group, mode, filter] = process.argv.slice(2);
const models = {
  sol: 'gpt-6.2-sol',
  haiku: 'claude-haiku-5-5',
  flash: 'opencode-go/deepseek-v4.1-flash',
};
if (!Object.hasOwn(models, host) || !/^(off|on|draft\d+)$/.test(mode)) throw new Error('Expected sol|haiku|flash, group and off|on|draftN');
const model = models[host];
const cases = JSON.parse(read('cases.json'))[group];
const original = JSON.parse(read('original.json'));
const body = mode === 'off' ? '' : read(mode === 'on' ? 'SKILL.md' : mode + '.md').split('\n---\n')[1]?.trim();
if (mode !== 'off' && !body) throw new Error('Missing policy');
const sha256 = text => createHash('sha256').update(text).digest('hex');
const env = { ...process.env };
const home = name => {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  check(path);
  return path;
};
if (host === 'sol') {
  env.CODEX_HOME = home('sol-home');
  delete env.CODEX_THREAD_ID;
  delete env.CODEX_SESSION_ID;
}
if (host === 'flash') {
  env.XDG_DATA_HOME ||= join(homedir(), '.local', 'share');
  env.USERPROFILE = env.HOME = home('op-home');
  env.XDG_CONFIG_HOME = home('op-config');
  home('op-config/opencode');
  env.OPENCODE_DISABLE_CLAUDE_CODE = 'true';
  env.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT = 'true';
  env.OPENCODE_DISABLE_PROJECT_CONFIG = 'true';
  env.OPENCODE_DISABLE_EXTERNAL_SKILLS = 'true';
  delete env.OPENCODE_CONFIG;
  delete env.OPENCODE_CONFIG_CONTENT;
  delete env.OPENCODE_CONFIG_DIR;
}

function command(prompt, files) {
  if (host === 'haiku') return ['claude', '-p', '--safe-mode', '--restricted', '--strict-mcp-config',
    '--no-session-persistence', '--tools', files ? 'Read' : '', '--model', model, '--effort', 'low',
    '--output-format', 'stream-json', '--verbose', prompt];
  if (host === 'flash') return ['opencode', 'run', '--standalone', '--archived', '--title', 'Synthetic reply evaluation',
    '--format', 'json', '--model', model + '#low', prompt];
  return [process.env.CODEX_EXE || 'codex', 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config',
    '--json', '--sandbox', 'read-only', '-m', model, '-c', 'model_reasoning_effort="high"',
    '-c', 'project_doc_max_bytes=0', '-c', 'web_search="disabled"',
    ...(files && process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []), prompt];
}

async function invoke(prompt, dir, files) {
  const [exe, ...args] = command(prompt, files);
  const proc = spawn(exe, args, { cwd: dir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
  let raw = '', err = '';
  proc.stdout.setEncoding('utf8').on('data', text => raw += text);
  proc.stderr.setEncoding('utf8').on('data', text => err += text);
  const code = await new Promise((res, rej) => proc.once('error', rej).once('close', res));
  if (code !== 0) throw new Error('Host exit ' + code + ' ' + err.slice(-500) + ' ' + raw.slice(-350));
  return raw.trim().split(/\r?\n/).map(line => JSON.parse(line));
}

const target = home('results');
for (const [id, value] of Object.entries(cases)) {
  if (filter && !filter.split(',').includes(id)) continue;
  const key = [host, group, mode, id].join('-');
  const output = join(target, key + '.json');
  if (existsSync(output)) continue;
  const dir = home('work/' + key);
  const files = id === 'audit' || id === 'route';
  if (id === 'audit') writeFileSync(join(dir, 'shipments.csv'), read('shipments.csv'));
  if (id === 'route') {
    for (const [name, text] of Object.entries(JSON.parse(read('route.json')))) writeFileSync(join(dir, name), text);
  }
  const audience = (id === 'handoff' || id === 'machine') ? '' :
    files ? 'Reply directly to the person asking. Only read the supplied local file' + (id === 'route' ? 's' : '') +
      '. No other actions or delegation.\n\n' :
    original.chat + '\n\n';
  const input = audience + (Object.hasOwn(original, value) ? original[value] : value);
  const prompt = (body ? body + '\n\n' : '') + input;
  const events = await invoke(prompt, dir, files);
  if (host === 'flash') {
    const session = events.find(e => e.part?.sessionID)?.part.sessionID;
    if (!session) throw new Error('Missing OpenCode session');
    const dump = JSON.parse(execFileSync('opencode', ['session', 'export', '--standalone', session],
      { cwd: dir, env, encoding: 'utf8', windowsHide: true }));
    const replies = dump.messages.filter(m => m.model);
    if (!replies.length || replies.some(({ model: m }) =>
      m.providerID + '/' + m.id !== model || m.variant !== 'low')) throw new Error('Unexpected OpenCode model or effort');
  }
  const result = extract(events);
  if (!files && result.tools.length) throw new Error('Unexpected tool use in chat');
  if (files && (!result.tools.some(t => ['command:0', 'Read', 'read:completed'].includes(t)) ||
      result.tools.some(t => !['command:0', 'Read', 'read:completed', 'glob:completed'].includes(t)))) {
    throw new Error('Check the file access before scoring');
  }
  writeFileSync(output, JSON.stringify({ host, group, mode, id, model, effort: host === 'sol' ? 'high' : 'low',
    promptHash: sha256(input), policyHash: body && sha256(body), ...result }, null, 2) + '\n', { flag: 'wx' });
  console.log(key, result.messages.map(m => m.split(/\s+/).length), result.tools);
}

function extract(events) {
  const messages = [], tools = [];
  let inputTokens = 0, outputTokens = 0, finished = false;
  for (const e of events) {
    // Codex also emits an error notice when reconnecting. Require a completed turn below.
    if (host === 'sol' && e.type === 'error' && e.message?.startsWith('Reconnecting...') &&
        events.at(-1)?.type === 'turn.completed') continue;
    if (e.is_error || e.type === 'error' || e.type === 'turn.failed') {
      throw new Error('Host error: ' + (e.message || e.error?.message || e.type).slice(0, 200));
    }
    if (host === 'sol') {
      if (e.type === 'item.completed') {
        if (e.item.type === 'agent_message') messages.push(e.item.text);
        else if (e.item.type === 'command_execution') {
          tools.push('command:' + e.item.exit_code);
          if (e.item.exit_code !== 0) console.warn(e.item.aggregated_output?.slice(0, 200));
        }
        else if (e.item.type !== 'reasoning') tools.push(e.item.type);
      }
      if (e.type === 'turn.completed') {
        inputTokens = e.usage.input_tokens;
        outputTokens = e.usage.output_tokens;
        finished = true;
      }
    } else if (host === 'haiku') {
      if (e.type === 'assistant') {
        if (e.message.model !== model) throw new Error('Unexpected Haiku model');
        for (const block of e.message.content) {
          if (block.type === 'text') messages.push(block.text);
          if (block.type === 'tool_use') tools.push(block.name);
        }
      }
      if (e.type === 'result') {
        inputTokens = e.usage.input_tokens + e.usage.cache_read_input_tokens + e.usage.cache_creation_input_tokens;
        outputTokens = e.usage.output_tokens;
        finished = e.subtype === 'success';
      }
    } else {
      if (e.type === 'text') messages.push(e.part.text);
      if (e.type === 'tool_use') tools.push(e.part.tool + ':' + e.part.state.status);
      if (e.type === 'step_finish') {
        const { input, output, cache } = e.part.tokens;
        inputTokens += input + cache.read + cache.write;
        outputTokens += output;
        finished = e.part.reason === 'stop';
      }
    }
  }
  if (!finished || !messages.length || !inputTokens || !outputTokens) throw new Error('Incomplete host response');
  return { messages, tools, inputTokens, outputTokens };
}
