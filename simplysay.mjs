#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  accessSync, closeSync, constants, fchmodSync, linkSync, lstatSync, mkdirSync, openSync,
  readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('./skills/simplysay/SKILL.md', import.meta.url));
const skill = readFileSync(source, 'utf8');
const license = readFileSync(new URL('./skills/simplysay/LICENSE', import.meta.url), 'utf8');
export const instructions = skill.replace(/\r\n/g, '\n').match(/^---\n[\s\S]*?\n---\n([\s\S]+)$/)?.[1].trim();
if (!instructions) throw new Error('Missing SimplySay instructions');

const digest = (mode, text) => createHash('sha256').update(mode + '\n' + text).digest('hex');
const end = '<!-- simplysay:end -->';
const block = /^<!-- simplysay:begin (new|append) ([a-f0-9]{64}) -->\r?\n([\s\S]*?)\r?\n<!-- simplysay:end -->(?:\r?\n|$)/m;

// null means no file. An empty file owned by the user must survive removal.
export function configure(original, action) {
  if (!['enable', 'disable'].includes(action)) throw new Error('Expected enable or disable');
  const text = original ?? '';
  // Editors may add a UTF-8 byte order mark before an existing block.
  const offset = text.startsWith('\uFEFF') ? 1 : 0;
  const matches = text.slice(offset).match(block);
  const markers = text.match(/<!-- simplysay:/g) ?? [];
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  let before = text;
  let after = '';
  let mode = original === null ? 'new' : 'append';
  if (markers.length) {
    if (!matches || markers.length !== 2 || digest(matches[1], matches[3].replace(/\r\n/g, '\n')) !== matches[2]) {
      throw new Error('SimplySay block edited or duplicated. Review the file and remove only the marked blocks manually.');
    }
    mode = matches[1];
    before = text.slice(0, offset + matches.index);
    after = text.slice(offset + matches.index + matches[0].length);
    if (action === 'disable') {
      // Keep paragraph separation if the user added instructions below the block.
      if (!after && mode === 'append' && before.endsWith(newline.repeat(2))) {
        before = before.slice(0, -2 * newline.length);
      }
      return mode === 'new' && !before && !after ? null : before + after;
    }
  } else {
    if (action === 'disable') return original;
    if (text) before += newline.repeat(2);
  }
  const start = `<!-- simplysay:begin ${mode} ${digest(mode, instructions)} -->`;
  return before + [start, instructions, end, ''].join('\n').replace(/\n/g, newline) + after;
}

function snapshot(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) throw new Error('Symbolic link. Use the original instruction file instead.');
  if (stat && (!stat.isFile() || stat.nlink > 1)) throw new Error('Expected a regular file without hard links.');
  const bytes = stat ? readFileSync(path) : null;
  const text = bytes?.toString('utf8') ?? null;
  if (bytes && (!Buffer.from(text).equals(bytes) || text.includes('\0'))) {
    throw new Error('Expected a UTF-8 text file');
  }
  return { stat, text };
}

function editFile(path, transform) {
  // The staging file also excludes concurrent setup commands for this target.
  const temp = path + '.simplysay.tmp';
  let fd;
  try {
    fd = openSync(temp, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Setup file exists (EEXIST). Wait for other setup commands to finish, then inspect ${temp} before removing it.`);
  }
  let renamed = false;
  try {
    let original, next;
    try {
      original = snapshot(path);
      next = transform(original.text);
      if (next === original.text) return false;
      if (next !== null) {
        writeFileSync(fd, next);
        if (original.stat) fchmodSync(fd, original.stat.mode & 0o777);
      }
    } finally {
      closeSync(fd);
    }
    if (!original.stat) {
      // Publish the complete file only if the destination is still absent.
      linkSync(temp, path);
    } else {
      const current = snapshot(path);
      if (!current.stat || current.text !== original.text || current.stat.ino !== original.stat.ino ||
          current.stat.dev !== original.stat.dev || current.stat.ctimeMs !== original.stat.ctimeMs) {
        throw new Error('The file changed during setup. Review it and retry.');
      }
      if (next === null) unlinkSync(path);
      else {
        renameSync(temp, path);
        renamed = true;
      }
    }
  } finally {
    if (!renamed) unlinkSync(temp);
  }
  return true;
}

const instructionFiles = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
function update(path, action) {
  const copilot = basename(path) === 'copilot-instructions.md' && basename(dirname(path)) === '.github';
  if (!copilot && !instructionFiles.includes(basename(path))) {
    throw new Error('Choose AGENTS.md, CLAUDE.md, GEMINI.md or .github/copilot-instructions.md');
  }
  if (copilot) {
    const parent = lstatSync(dirname(path), { throwIfNoEntry: false });
    if (parent && !parent.isDirectory()) throw new Error('Expected a real .github directory.');
    if (!parent && action === 'disable') return 'Unchanged';
    if (!parent) mkdirSync(dirname(path));
  }
  if (!editFile(path, text => configure(text, action))) return 'Unchanged';
  return action === 'enable' ? 'Enabled' : 'Disabled';
}

// Install byte-for-byte copies of the skill and its license. Keep receipts, metadata and helper code out of
// the host's skill directory. Only replace a different copy by its reviewed hash.
function install(root, action, replace) {
  const folder = join(root, 'simplysay');
  const path = join(folder, 'SKILL.md');
  const licensePath = join(folder, 'LICENSE');
  let ancestor = folder;
  while (!lstatSync(ancestor, { throwIfNoEntry: false }) && ancestor !== dirname(ancestor)) {
    ancestor = dirname(ancestor);
  }
  const destination = resolve(realpathSync(ancestor), relative(ancestor, folder));
  const inside = relative(realpathSync(dirname(source)), destination);
  if (!isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep)) {
    throw new Error('Choose a destination outside the source skill.');
  }
  for (const dir of [root, folder]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error(`Expected a real directory at ${dir}`);
    if (!stat && action === 'uninstall') return 'Unchanged';
    if (!stat && replace) throw new Error('No existing skill to replace.');
  }
  if (action === 'install') mkdirSync(folder, { recursive: true });
  if (readdirSync(folder).some(file => !['SKILL.md', 'LICENSE'].includes(file))) {
    throw new Error(`Review unexpected files in ${folder} before changing the skill.`);
  }
  const editLicense = current => {
    if (current !== null && current !== license) {
      throw new Error(`License file differs. Review ${licensePath} and move or remove it before changing the skill.`);
    }
    return action === 'install' ? license : null;
  };
  editLicense(snapshot(licensePath).text); // Check before changing the skill.
  const skillChanged = editFile(path, current => {
    if (action === 'uninstall') {
      if (current !== null && current !== skill) {
        throw new Error(`Installed skill differs. Review ${path} before removing it manually.`);
      }
      return null;
    }
    if (current === null && replace) throw new Error('No existing skill to replace.');
    if (current !== null && current !== skill) {
      const hash = createHash('sha256').update(current).digest('hex');
      if (replace !== hash) {
        throw new Error(`Existing skill differs. Review ${path} and save any edits. To replace this exact file, repeat install with --replace ${hash}`);
      }
    }
    return skill;
  });
  const licenseChanged = editFile(licensePath, editLicense);
  if (!skillChanged && !licenseChanged) return 'Unchanged';
  if (action === 'uninstall') rmdirSync(folder); // Never remove other files or the skills root.
  return action === 'install' ? 'Installed' : 'Uninstalled';
}

// Host setup. Claude Code installs this repository as a plugin. Hosts with a rules or plugins
// folder get one file that only SimplySay owns. The others get the marked block that
// "enable" writes, in their personal instruction file.
const repo = 'Shilo/SimplySay';
const home = homedir();
const dir = (variable, ...fallback) => resolve(process.env[variable] || join(home, ...fallback));
const exists = path => Boolean(lstatSync(path, { throwIfNoEntry: false }));
const windows = process.platform === 'win32';
function onPath(command) {
  const extensions = windows ? ['.exe', '.cmd', '.bat'] : [''];
  for (const entry of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const folder = windows ? entry.replace(/^"(.*)"$/, '$1') : entry;
    for (const extension of extensions) {
      const path = resolve(folder, command + extension);
      try {
        if (!statSync(path).isFile()) continue;
        accessSync(path, constants.X_OK);
        return path;
      } catch {
        // Keep searching when a matching file cannot be executed.
      }
    }
  }
}

const claudeHome = dir('CLAUDE_CONFIG_DIR', '.claude');
const codexHome = dir('CODEX_HOME', '.codex');
const geminiHome = join(dir('GEMINI_CLI_HOME'), '.gemini');
const grokHome = dir('GROK_HOME', '.grok');
const openCodeHome = join(dir('XDG_CONFIG_HOME', '.config'), 'opencode');
const copilotHome = dir('COPILOT_HOME', '.copilot');
const clineHome = dir('CLINE_DIR', '.cline');
const ampHome = join(home, '.config', 'amp');
const cursorPlugin = join(home, '.cursor', 'plugins', 'local', 'simplysay');

// A signed file ends with the hash of everything above it, so later versions can tell
// their own older text from a user's edits.
const hashOf = text => createHash('sha256').update(text).digest('hex');
const rule = (...fields) => {
  const text = (fields.length ? ['---', ...fields, '---', '', ''].join('\n') : '') + instructions + '\n';
  return text + '<!-- simplysay:' + hashOf(text) + ' -->\n';
};
function signed(text) {
  const match = text.replace(/\r\n/g, '\n').match(/^([\s\S]*\n)(?:<!--|\/\/) simplysay:([a-f0-9]{64})(?: -->)?\n$/);
  return Boolean(match) && hashOf(match[1]) === match[2];
}
function openCodePlugin() {
  const text = `const text = ${JSON.stringify(instructions)};
export default {
  id: 'simplysay',
  async setup(ctx) {
    await ctx.session.hook('context', event => { event.system.push({ type: 'text', text }); });
  },
  async server() {
    return { 'experimental.chat.system.transform': async (_input, output) => { output.system.push(text); } };
  },
};
`;
  return text + '// simplysay:' + hashOf(text) + '\n';
}

function changeHostFile(path, action, transform) {
  if (action === 'setup') mkdirSync(dirname(path), { recursive: true });
  else if (!exists(path)) return false;
  return editFile(path, transform);
}
const ownContent = (path, content, action) => current => {
  if (current !== null && current !== content && !signed(current)) {
    throw new Error(`${path} was edited. Save your changes, delete that file and retry.`);
  }
  return action === 'setup' ? content : null;
};
const ownFile = (path, content, action) => changeHostFile(path, action, ownContent(path, content, action));
const sharedFile = (path, action) =>
  changeHostFile(path, action, text => configure(text, action === 'setup' ? 'enable' : 'disable'));

function runClaude(command, ...args) {
  const shim = windows && /\.(cmd|bat)$/i.test(command);
  // Resolve from PATH first, so cmd.exe cannot pick a same-named file in the current project.
  const result = shim
    ? spawnSync([basename(command), 'plugin', ...args].join(' '), {
      cwd: dirname(command), shell: true, encoding: 'utf8',
    })
    : spawnSync(command, ['plugin', ...args], { encoding: 'utf8' });
  if (result.status !== 0) {
    const reason = (result.stderr || result.stdout || '').trim().split('\n')[0];
    throw new Error(`"claude plugin ${args.join(' ')}" failed. ${reason}`);
  }
  return result.stdout;
}

function checkGeminiSetup(folder) {
  if (exists(join(folder, 'extensions', 'simplysay'))) {
    return 'The SimplySay extension is installed. Choose one route and remove any duplicate block.';
  }
  const settings = snapshot(join(folder, 'settings.json')).text;
  if (settings === null) return;
  let config;
  try {
    config = JSON.parse(settings.replace(/^\uFEFF/, ''));
  } catch {
    return 'Check the Gemini context filename in settings.json before adding the printed text.';
  }
  const names = config?.context?.fileName ?? config?.contextFileName ?? 'GEMINI.md';
  if (!(Array.isArray(names) ? names : [names]).includes('GEMINI.md')) {
    return 'Your settings replace GEMINI.md. Add the printed text to the context file you chose.';
  }
}

// Each action returns true when it changed something, or a message when the user must act.
const hosts = {
  claude: {
    found: () => onPath('claude') || exists(claudeHome),
    change(action) {
      const command = onPath('claude');
      if (!command) {
        if (action === 'remove' && !exists(claudeHome)) return false;
        return action === 'setup'
          ? `In Claude Code, run "/plugin install simplysay --marketplace ${repo}".`
          : 'If you added the plugin, run "/plugin marketplace remove simplysay" in Claude Code.';
      }
      const market = JSON.parse(runClaude(command, 'marketplace', 'list', '--json')).find(({ name }) => name === 'simplysay');
      if (market && (market.source !== 'github' || market.repo?.toLowerCase() !== repo.toLowerCase())) {
        throw new Error('A different marketplace already uses the name simplysay.');
      }
      if (action === 'setup') {
        if (!market) {
          runClaude(command, 'install', 'simplysay', '--marketplace', repo, '--scope', 'user');
          return true;
        }
        runClaude(command, 'marketplace', 'update', 'simplysay');
        runClaude(command, 'install', 'simplysay@simplysay', '--scope', 'user');
        runClaude(command, 'update', 'simplysay@simplysay', '--scope', 'user');
        return true;
      }
      if (market) runClaude(command, 'marketplace', 'remove', 'simplysay', '--scope', 'user');
      return Boolean(market);
    },
  },
  codex: {
    found: () => onPath('codex') || exists(codexHome),
    change(action) {
      // Codex reads only the first of these files that has text.
      const paths = ['AGENTS.override.md', 'AGENTS.md'].map(name => join(codexHome, name));
      const [override] = paths.map(path => configure(snapshot(path).text, 'disable'));
      const active = action === 'remove' ? null : override?.trim() ? paths[0] : paths[1];
      return paths.map(path => sharedFile(path, path === active ? 'setup' : 'remove')).includes(true);
    },
  },
  gemini: {
    found: () => onPath('gemini') || exists(join(geminiHome, 'settings.json')),
    change(action) {
      const conflict = action === 'setup' && checkGeminiSetup(geminiHome);
      if (conflict) return conflict;
      return sharedFile(join(geminiHome, 'GEMINI.md'), action);
    },
  },
  antigravity: {
    found: () => onPath('agy') ||
      ['antigravity', 'antigravity-cli', 'antigravity-ide'].some(name => exists(join(home, '.gemini', name))),
    change(action) {
      const folder = join(home, '.gemini');
      const conflict = action === 'setup' && folder === geminiHome && checkGeminiSetup(folder);
      return conflict || sharedFile(join(folder, 'GEMINI.md'), action);
    },
  },
  grok: {
    found: () => onPath('grok') || exists(grokHome),
    change: action => ownFile(join(grokHome, 'rules', 'simplysay.md'), rule(), action),
  },
  cursor: {
    found: () => exists(join(home, '.cursor')),
    note: 'Reload its window.',
    change(action) {
      const folders = ['rules', '.cursor-plugin'].map(name => join(cursorPlugin, name));
      for (const folder of [cursorPlugin, ...folders]) {
        const stat = lstatSync(folder, { throwIfNoEntry: false });
        if (stat && !stat.isDirectory()) throw new Error(`Expected a real directory at ${folder}.`);
      }
      const files = [
        [join(folders[0], 'simplysay.mdc'), rule('description: Short, plain replies to people.', 'alwaysApply: true')],
        // Keep this text as it is. JSON has no comment for a hash, so a new version could not recognize the old one.
        [join(folders[1], 'plugin.json'), '{ "name": "simplysay", "description": "Short, plain replies to people." }\n'],
      ];
      for (const [path, content] of files) ownContent(path, content, action)(snapshot(path).text);
      const changed = files.map(([path, content]) => ownFile(path, content, action)).includes(true);
      for (const folder of action === 'remove' && changed ? [...folders, cursorPlugin] : []) {
        if (exists(folder) && !readdirSync(folder).length) rmdirSync(folder);
      }
      return changed;
    },
  },
  opencode: {
    // Creating AGENTS.md here could hide the user's ~/.claude/CLAUDE.md from OpenCode.
    found: () => onPath('opencode') || exists(openCodeHome),
    change: action => ownFile(join(openCodeHome, 'plugins', 'simplysay.js'), openCodePlugin(), action),
  },
  copilot: {
    found: () => onPath('copilot') || exists(copilotHome),
    change: action => ownFile(join(copilotHome, 'instructions', 'simplysay.instructions.md'), rule('applyTo: "**"'), action),
  },
  devin: {
    found: () => onPath('devin') || exists(join(home, '.devin')) || exists(join(home, '.config', 'devin')),
    change: action => ownFile(join(home, '.devin', 'rules', 'simplysay.md'), rule('trigger: always_on'), action),
  },
  kiro: {
    found: () => exists(join(home, '.kiro')),
    change: action => ownFile(join(home, '.kiro', 'steering', 'simplysay.md'), rule('inclusion: always'), action),
  },
  cline: {
    found: () => exists(clineHome),
    change: action => ownFile(join(clineHome, 'rules', 'simplysay.md'), rule(), action),
  },
  amp: {
    found: () => onPath('amp') || exists(ampHome),
    change: action => sharedFile(join(ampHome, 'AGENTS.md'), action),
  },
};

const pasteHelp = `
These have no local setup. Run "npx -y github:${repo} print" and paste the text once:
  Claude chat: Settings > Profile > instructions for Claude
  Claude Cowork: Settings > Cowork > Global instructions
  ChatGPT: Settings > Personalization > Custom instructions
  Gemini app: Settings > Personal Intelligence > Instructions for Gemini
  Grok app: custom instructions if offered, otherwise the start of each chat
Start a new session to use the change.`;

function changeHosts(action, names) {
  const unknown = names.find(name => !Object.hasOwn(hosts, name));
  if (unknown) throw new Error(`Unknown host "${unknown}". Choose ${Object.keys(hosts).join(', ')}.`);
  for (const [name, host] of Object.entries(hosts)) {
    if (names.length && !names.includes(name)) continue;
    let status;
    try {
      // Removal also covers hosts that were uninstalled after setup.
      const result = action === 'remove' || names.length || host.found() ? host.change(action) : null;
      if (result === null) status = 'skipped, not found';
      else if (typeof result === 'string') status = `needs an action. ${result}`;
      else if (!result) status = action === 'setup' ? 'done, already up to date' : 'done, nothing to remove';
      else status = host.note ? `done. ${host.note}` : 'done';
    } catch (error) {
      status = `needs an action. ${error.message}`;
      process.exitCode = 1;
    }
    console.log(`${name}: ${status}`);
  }
  if (action === 'setup' && !names.length) console.log(pasteHelp);
}

const usage = `Usage: simplysay setup|remove [host...]
       node simplysay.mjs print
       node simplysay.mjs enable|disable <instruction-file>
       node simplysay.mjs install <skills-directory> [--replace <SHA-256>]
       node simplysay.mjs uninstall <skills-directory>
Instruction files: AGENTS.md, CLAUDE.md, GEMINI.md or .github/copilot-instructions.md
Hosts: ${Object.keys(hosts).join(', ')}. Without names, setup uses every host found and remove covers them all.`;

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [action, path, ...extra] = process.argv.slice(2);
  try {
    if (action === '--help' && path === undefined) console.log(usage);
    else if (['setup', 'remove'].includes(action)) changeHosts(action, process.argv.slice(3));
    else if (action === 'print' && path === undefined) console.log(instructions);
    else if (['enable', 'disable'].includes(action) && path && !extra.length) {
      console.log(`${update(resolve(path), action)} in ${path}`);
    } else if (['install', 'uninstall'].includes(action) && path && !path.startsWith('-')) {
      if (extra.length && !(action === 'install' && extra.length === 2 &&
          extra[0] === '--replace' && /^[a-f0-9]{64}$/.test(extra[1]))) throw new Error(usage);
      console.log(`${install(resolve(path), action, extra[1])} in ${join(path, 'simplysay')}`);
    } else throw new Error(usage);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
