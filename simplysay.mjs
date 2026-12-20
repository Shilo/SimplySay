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
// Only LF and CRLF end a line here. The m flag would also accept characters such as U+2028.
const block = /(?<![^\n])<!-- simplysay:begin (new|append) ([a-f0-9]{64}) -->\r?\n([\s\S]*?)(?:\r?\n)?(?<![^\n])<!-- simplysay:end -->(?:\r?\n|$)/;

// A block is intact if its text still matches its hash, also when an older version wrote it.
// It is edited if both markers stand but the text changed, and damaged if a marker is missing or repeated.
function findBlock(text) {
  const markers = text.match(/<!-- simplysay:/g)?.length ?? 0;
  if (!markers) return { state: 'missing' };
  // Editors may add a UTF-8 byte order mark before an existing block.
  const offset = text.startsWith('\uFEFF') ? 1 : 0;
  const match = text.slice(offset).match(block);
  if (!match || markers !== 2) {
    const where = kind => text.split('\n').flatMap((line, index) => line.includes('<!-- simplysay:' + kind) ? [index + 1] : []).join(', ');
    return { state: 'damaged', lines: `begin marker: ${where('begin') ? 'line ' + where('begin') : 'none'}, end marker: ${where('end') ? 'line ' + where('end') : 'none'}` };
  }
  const [whole, mode, hash, content] = match;
  const body = content.replace(/\r\n/g, '\n');
  const start = offset + match.index;
  return { state: digest(mode, body) === hash ? 'intact' : 'edited', mode, body, start, stop: start + whole.length };
}

// null means no file. An empty file owned by the user must survive removal.
// "discard" also removes an edited block, so save a copy first.
export function configure(original, action) {
  if (!['enable', 'disable', 'discard'].includes(action)) throw new Error('Expected enable, disable or discard');
  const text = original ?? '';
  const found = findBlock(text);
  if (found.state === 'damaged' || (found.state === 'edited' && action !== 'discard')) {
    throw new Error('SimplySay block edited or duplicated. Review the file and remove only the marked blocks manually.');
  }
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  let before = text;
  let after = '';
  let mode = original === null ? 'new' : 'append';
  if (found.state !== 'missing') {
    mode = found.mode;
    before = text.slice(0, found.start);
    after = text.slice(found.stop);
    if (action !== 'enable') {
      // Keep paragraph separation if the user added instructions below the block.
      if (!after && mode === 'append' && before.endsWith(newline.repeat(2))) {
        before = before.slice(0, -2 * newline.length);
      }
      return mode === 'new' && !before && !after ? null : before + after;
    }
  } else {
    if (action !== 'enable') return original;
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
  const match = text.replace(/\r\n/g, '\n').match(/^([\s\S]*\n)(?:<!--|\/\/|#) simplysay:([a-f0-9]{64})(?: -->)?\n$/);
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
  if (current !== null && current.replace(/\r\n/g, '\n') !== content && !signed(current)) {
    throw new Error(`${path} was edited. Save your changes, delete that file and retry.`);
  }
  return action === 'setup' ? content : null;
};
// Removal also deletes the folder that held the file, if nothing else is in it.
const removeEmpty = (...dirs) => { for (const dir of dirs) if (exists(dir) && !readdirSync(dir).length) rmdirSync(dir); };
function ownFile(path, content, action) {
  const changed = changeHostFile(path, action, ownContent(path, content, action));
  if (action === 'remove' && changed) removeEmpty(dirname(path));
  return changed;
}

// Removing an edited block would lose those edits, so keep a copy of the whole file next to it.
function saveBackup(path, text) {
  for (let count = 1; ; count++) {
    const backup = path + '.simplysay-backup' + (count > 1 ? '-' + count : '');
    try {
      writeFileSync(backup, text, { flag: 'wx', mode: statSync(path).mode & 0o777 });
      return backup;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}
function checkBlock(path, text, action) {
  const found = findBlock(text ?? '');
  if (found.state === 'damaged') {
    throw new Error(`The SimplySay markers in ${path} are incomplete, repeated or not on their own lines (${found.lines}). Open the file, remove only the SimplySay text and markers, then retry.`);
  }
  if (found.state === 'edited' && action !== 'remove') {
    throw new Error(`The SimplySay text in ${path} was edited. To replace it, run "remove" and then "setup". Remove saves a backup first.`);
  }
  return found;
}
// "move" removes a block that setup replaced elsewhere, and refuses an edited one.
function sharedFile(path, action) {
  let backup, changed;
  try {
    changed = changeHostFile(path, action, text => {
      const found = checkBlock(path, text, action);
      if (action === 'setup') return configure(text, 'enable');
      if (found.state === 'edited') backup = saveBackup(path, text);
      return configure(text, 'discard');
    });
  } catch (error) {
    throw backup ? new Error(`${error.message} A copy of ${path} is saved as ${backup}.`) : error;
  }
  return backup ? { note: `The SimplySay text in ${path} was edited, so the old file is saved as ${backup}.` } : changed;
}

// Status only reads files. It can't see whether a session that is already open has the text.
const ready = where => ({ ready: `active in ${where}` });
const missing = { ready: 'not set up. Run "setup" to add it.' };
const outdated = path => `${path} has a different version. Run "setup".`;
function sharedStatus(path) {
  const found = checkBlock(path, snapshot(path).text, 'setup');
  if (found.state === 'missing') return missing;
  return found.body === instructions ? ready(path) : outdated(path);
}
function ownStatus(files) {
  const current = files.map(([path]) => snapshot(path).text?.replace(/\r\n/g, '\n'));
  if (current.every(text => text === undefined)) return missing;
  for (const [index, [path, content]] of files.entries()) {
    if (current[index] === undefined) return `${path} is missing. Run "setup".`;
    if (current[index] !== content) return signed(current[index]) ? outdated(path) : `${path} was edited. Save your changes, delete that file and run "setup".`;
  }
  return ready(files[0][0]);
}
const ownHost = (found, path, content) => ({
  found,
  change: action => ownFile(path, content, action),
  status: () => ownStatus([[path, content]]),
});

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

function hasGeminiExtension(folder) {
  const read = (...parts) => JSON.parse(readFileSync(join(...parts), 'utf8'));
  let root = join(folder, 'extensions', 'simplysay');
  try {
    // A linked extension keeps only a pointer to its source folder here.
    const link = join(root, '.gemini-extension-install.json');
    if (exists(link)) {
      const { type, source: target } = read(link);
      if (type === 'link') root = target;
    }
    const { name, contextFileName } = read(root, 'gemini-extension.json');
    return name === 'simplysay' && statSync(join(root, contextFileName)).isFile();
  } catch {
    return false;
  }
}
function checkGeminiSetup(folder) {
  if (hasGeminiExtension(folder)) {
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

function geminiStatus(folder, path) {
  if (findBlock(snapshot(path).text ?? '').state !== 'missing') return checkGeminiSetup(folder) || sharedStatus(path);
  return hasGeminiExtension(folder) ? { ready: 'installed as a Gemini extension. Run "gemini extensions list" to check that it is on and current.' } : missing;
}

const codexFiles = ['AGENTS.override.md', 'AGENTS.md'].map(name => join(codexHome, name));
const cursorFiles = [
  [join(cursorPlugin, 'rules', 'simplysay.mdc'), rule('description: Short, plain replies to people.', 'alwaysApply: true')],
  // Keep this text as it is. JSON has no comment for a hash, so a new version could not recognize the old one.
  [join(cursorPlugin, '.cursor-plugin', 'plugin.json'), '{ "name": "simplysay", "description": "Short, plain replies to people." }\n'],
];

// "change" returns true when it changed something, a note to add, or a message when the user must act.
// "status" returns { ready } with the state to print, or a message when the user must act.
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
    status() {
      const command = onPath('claude');
      if (!command) return !exists(claudeHome) ? missing : 'Cannot check without the claude command. Run "/plugin" in Claude Code and look for simplysay.';
      const plugin = JSON.parse(runClaude(command, 'list', '--json'))
        .find(({ id, scope }) => id === 'simplysay@simplysay' && !['project', 'local'].includes(scope));
      if (!plugin) return missing;
      if (!plugin.enabled) return 'The plugin is turned off. Run "claude plugin enable simplysay@simplysay".';
      const settings = snapshot(join(claudeHome, 'settings.json')).text;
      if (settings && JSON.parse(settings.replace(/^\uFEFF/, '')).disableAllHooks === true) {
        return 'Hooks are turned off, so the plugin cannot add the text. Check disableAllHooks in settings.json.';
      }
      // Run the same command as the plugin's hook, so a missing or broken file can't pass as active.
      const printed = spawnSync(process.execPath, [join(plugin.installPath, 'simplysay.mjs'), 'print'], { encoding: 'utf8' });
      if (printed.status !== 0) return `The plugin in ${plugin.installPath} cannot load its text. Run "claude plugin uninstall simplysay@simplysay" and then "setup".`;
      if (printed.stdout.trim() !== instructions) return outdated(plugin.installPath);
      return { ready: `active as plugin version ${plugin.version}` };
    },
  },
  codex: {
    found: () => onPath('codex') || exists(codexHome),
    change(action) {
      // Check both files before changing either.
      for (const path of codexFiles) checkBlock(path, snapshot(path).text, action);
      if (action === 'remove') {
        const notes = [];
        let changed = false;
        for (const path of codexFiles) {
          try {
            const result = sharedFile(path, 'remove');
            if (result.note) notes.push(result.note);
            changed ||= Boolean(result);
          } catch (error) {
            throw new Error([`${path}: ${error.message}`, ...notes].join(' ')); // A saved backup must still be named.
          }
        }
        return notes.length ? { note: notes.join(' ') } : changed;
      }
      // Codex reads only the first of these files that has text.
      const [override] = codexFiles.map(path => configure(snapshot(path).text, 'disable'));
      const [active, other] = override?.trim() ? codexFiles : [codexFiles[1], codexFiles[0]];
      // Make sure the new block is in place before removing an old one.
      const changed = sharedFile(active, 'setup');
      const placed = findBlock(snapshot(active).text ?? '');
      if (placed.state !== 'intact' || placed.body !== instructions) throw new Error(`${active} changed during setup. Retry.`);
      return sharedFile(other, 'move') || changed;
    },
    status() {
      // An edited or damaged block in either file stops the next setup, so report it first.
      for (const path of codexFiles) checkBlock(path, snapshot(path).text, 'status');
      const [override, base] = codexFiles;
      const active = snapshot(override).text?.trim() ? override : base;
      const result = sharedStatus(active);
      if (result === missing && active === override && findBlock(snapshot(base).text ?? '').state !== 'missing') {
        return `Codex reads ${override} instead of ${base}, so the SimplySay text is hidden. Run "setup".`;
      }
      return result;
    },
  },
  gemini: {
    found: () => onPath('gemini') || exists(join(geminiHome, 'settings.json')),
    change(action) {
      const conflict = action === 'setup' && checkGeminiSetup(geminiHome);
      if (conflict) return conflict;
      return sharedFile(join(geminiHome, 'GEMINI.md'), action);
    },
    status: () => geminiStatus(geminiHome, join(geminiHome, 'GEMINI.md')),
  },
  antigravity: {
    found: () => onPath('agy') ||
      ['antigravity', 'antigravity-cli', 'antigravity-ide'].some(name => exists(join(home, '.gemini', name))),
    change(action) {
      const folder = join(home, '.gemini');
      const conflict = action === 'setup' && folder === geminiHome && checkGeminiSetup(folder);
      return conflict || sharedFile(join(folder, 'GEMINI.md'), action);
    },
    status: () => sharedStatus(join(home, '.gemini', 'GEMINI.md')), // Gemini CLI settings and extensions don't apply here.
  },
  grok: ownHost(() => onPath('grok') || exists(grokHome), join(grokHome, 'rules', 'simplysay.md'), rule()),
  cursor: {
    found: () => exists(join(home, '.cursor')),
    note: 'Reload its window.',
    change(action) {
      const folders = ['rules', '.cursor-plugin'].map(name => join(cursorPlugin, name));
      for (const folder of [cursorPlugin, ...folders]) {
        const stat = lstatSync(folder, { throwIfNoEntry: false });
        if (stat && !stat.isDirectory()) throw new Error(`Expected a real directory at ${folder}.`);
      }
      for (const [path, content] of cursorFiles) ownContent(path, content, action)(snapshot(path).text);
      const changed = cursorFiles.map(([path, content]) => ownFile(path, content, action)).includes(true);
      if (action === 'remove' && changed) removeEmpty(...folders, cursorPlugin, dirname(cursorPlugin), dirname(dirname(cursorPlugin)));
      return changed;
    },
    status: () => ownStatus(cursorFiles),
  },
  // Creating AGENTS.md here could hide the user's ~/.claude/CLAUDE.md from OpenCode.
  opencode: ownHost(() => onPath('opencode') || exists(openCodeHome),
    join(openCodeHome, 'plugins', 'simplysay.js'), openCodePlugin()),
  copilot: ownHost(() => onPath('copilot') || exists(copilotHome),
    join(copilotHome, 'instructions', 'simplysay.instructions.md'), rule('applyTo: "**"')),
  devin: ownHost(() => onPath('devin') || exists(join(home, '.devin')) || exists(join(home, '.config', 'devin')),
    join(home, '.devin', 'rules', 'simplysay.md'), rule('trigger: always_on')),
  kiro: ownHost(() => exists(join(home, '.kiro')), join(home, '.kiro', 'steering', 'simplysay.md'), rule('inclusion: always')),
  cline: ownHost(() => exists(clineHome), join(clineHome, 'rules', 'simplysay.md'), rule()),
  amp: {
    found: () => onPath('amp') || exists(ampHome),
    change: action => sharedFile(join(ampHome, 'AGENTS.md'), action),
    status: () => sharedStatus(join(ampHome, 'AGENTS.md')),
  },
};

// On-demand skills (/shorter and /simplysay-stats). Claude Code gets them from its plugin. Other hosts get one signed copy
// per skills folder; a folder that several hosts read holds one copy for all of them.
const extraSkills = ['shorter', 'simplysay-stats'];
const skillRoots = [
  { folder: join(home, '.agents', 'skills'), hosts: ['codex', 'gemini', 'copilot', 'opencode', 'devin'] },
  { folder: join(home, '.cursor', 'skills'), hosts: ['cursor'] },
  { folder: join(home, '.kiro', 'skills'), hosts: ['kiro'] },
  { folder: join(home, '.config', 'agents', 'skills'), hosts: ['amp'] },
];
const skillsSkipped = 'Antigravity, Grok and Cline: no tested skills folder yet. See docs/install.md to add them by hand.';
// Places where a same-name skill that setup did not write would also show up.
const otherSkillPlaces = name => [
  join(claudeHome, 'skills', name), join(codexHome, 'skills', name), join(openCodeHome, 'skills', name),
  join(openCodeHome, 'command', name + '.md'), join(openCodeHome, 'commands', name + '.md'),
  join(copilotHome, 'skills', name), join(home, '.gemini', 'config', 'skills', name), join(home, '.gemini', 'skills', name),
  join(grokHome, 'skills', name), join(clineHome, 'skills', name),
];

// Every file ends with the hash of the text above it, except LICENSE, which must match exactly.
// agents/openai.yaml stops Codex from running the skill unless the person types it.
// The Claude Code stats skill runs its script before the model answers. No other host can, so the
// copies ask the agent to run it. The host asks the person first, and the script only reads local files.
const statsSkill = folder => `---
name: simplysay-stats
description: Shows an estimate of how much less you read with SimplySay, from your local chat history. Use only when the person types /simplysay-stats or $simplysay-stats.
---

Run this command, then show its output to the person exactly as it is, as Markdown. Add nothing before or after it.

node "${join(folder, 'stats.mjs')}" --format md

The script reads only the chat history on this computer. It saves nothing and sends nothing. If node is not found, tell the person to run "npx -y github:Shilo/SimplySay stats" in a terminal.
`;
function skillFiles(name, target) {
  const folder = fileURLToPath(new URL(`./skills/${name}/`, import.meta.url));
  const sign = (text, open, close = '') => text + open + ' simplysay:' + hashOf(text) + close + '\n';
  const files = readdirSync(folder).sort().map(file => {
    let text = readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n');
    if (!text.endsWith('\n')) text += '\n';
    if (file === 'LICENSE') return [file, text];
    // Only Claude Code fills in $ARGUMENTS. Elsewhere the agent sees the typed words, so name them plainly.
    if (file === 'SKILL.md' && text.includes('$ARGUMENTS')) {
      text = text.replace('Focus: $ARGUMENTS (with no focus, give the bottom line).', 'Focus: the words the person typed after the command (with no words, give the bottom line).');
      if (text.includes('$ARGUMENTS')) throw new Error(`Unexpected $ARGUMENTS in skills/${name}/SKILL.md`);
    }
    if (file === 'SKILL.md' && name === 'simplysay-stats') text = statsSkill(target);
    if (file.endsWith('.md')) return [file, sign(text, '<!--', ' -->')];
    if (file.endsWith('.mjs')) return [file, sign(text, '//')];
    throw new Error(`No signature format for ${file}`);
  });
  files.push(['agents/openai.yaml', sign('policy:\n  allow_implicit_invocation: false\n', '#')]);
  return files;
}
function listFiles(folder, prefix = '') {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() && !entry.isSymbolicLink()
    ? listFiles(join(folder, entry.name), prefix + entry.name + '/') : [prefix + entry.name]);
}
const ours = (file, text, content) => text !== null &&
  (text.replace(/\r\n/g, '\n') === content || (file !== 'LICENSE' && signed(text)));

// Returns true when it changed something. Throws, and changes nothing, if any file in the
// folder was not written by SimplySay or was edited.
function changeSkill(root, name, action) {
  const folder = join(root, name);
  const files = skillFiles(name, folder);
  const stat = lstatSync(folder, { throwIfNoEntry: false });
  if (!stat && action === 'remove') return false;
  if (stat && (stat.isSymbolicLink() || !stat.isDirectory())) throw new Error(`${folder} is not a folder that setup wrote. Left it as it is.`);
  const present = stat ? listFiles(folder) : [];
  const license = files.find(([file]) => file === 'LICENSE')[1];
  for (const file of present) {
    const content = files.find(([own]) => own === file)?.[1] ?? (file === 'LICENSE' ? license : null);
    const text = snapshot(join(folder, file)).text;
    if (!(content === null ? file !== 'LICENSE' && signed(text) : ours(file, text, content))) {
      throw new Error(`${join(folder, file)} was not written by SimplySay, or was edited. Left ${folder} as it is.`);
    }
  }
  let changed = false;
  // Old signed files that this version no longer ships go first.
  for (const file of present.filter(file => !files.some(([own]) => own === file))) changed = editFile(join(folder, file), () => null) || changed;
  for (const [file, content] of files) {
    const path = join(folder, file);
    if (action === 'setup') mkdirSync(dirname(path), { recursive: true });
    else if (!exists(path)) continue;
    changed = editFile(path, () => action === 'setup' ? content : null) || changed;
  }
  if (action === 'remove') {
    // Empty folders that setup may have made go too. Host folders such as ~/.cursor stay.
    const made = [join(folder, 'agents'), folder, root, ...[join(home, '.agents'), join(home, '.config', 'agents')].filter(dir => root.startsWith(dir + sep))];
    removeEmpty(...made);
  }
  return changed;
}
function skillStatus(root, name) {
  const folder = join(root, name);
  if (!exists(folder)) return { ready: 'not set up. Run "setup".' };
  const files = skillFiles(name, folder);
  for (const [file, content] of files) {
    const text = snapshot(join(folder, file)).text;
    if (text === null) return `${join(folder, file)} is missing. Run "setup".`;
    if (!ours(file, text, content)) return `${join(folder, file)} was not written by SimplySay, or was edited. Setup leaves it as it is.`;
    if (text.replace(/\r\n/g, '\n') !== content) return `${folder} has a different version. Run "setup".`;
  }
  return null;
}

function runSkills(action, names, found) {
  for (const { folder, hosts: readers } of skillRoots) {
    const wanted = names.length ? readers.some(name => names.includes(name)) : true;
    if (!wanted) continue;
    // Setup and status cover folders of hosts found on this computer. Remove checks every folder.
    if (action !== 'remove' && !names.length && !readers.some(name => found[name]) && !(action === 'status' && exists(folder))) continue;
    const label = `Skills ${extraSkills.map(name => '/' + name).join(' and ')} in ${folder} (${readers.join(', ')})`;
    const results = extraSkills.map(name => {
      try {
        if (action === 'status') {
          const result = skillStatus(folder, name) ?? { ready: 'ready' };
          if (typeof result === 'string') process.exitCode = 1;
          return result.ready ?? `needs an action. ${result}`;
        }
        return changeSkill(folder, name, action) ? 'done' : action === 'setup' ? 'already up to date' : 'nothing to remove';
      } catch (error) {
        if (action !== 'status') process.exitCode = 1;
        return `skipped. ${error.message}`;
      }
    });
    console.log(`${label}: ${[...new Set(results)].join(' ')}`);
  }
  if (action === 'status') {
    for (const name of extraSkills) {
      const copies = otherSkillPlaces(name).filter(exists);
      if (copies.length) console.log(`Other "${name}" copies that setup did not write. Your agent may show "${name}" twice: ${copies.join(', ')}`);
    }
  }
  if (action === 'setup' && !names.length) console.log(skillsSkipped);
}

const pasteHelp = `
These have no local setup. Run "npx -y github:${repo} print" and paste the text once:
  Claude chat: Settings > Profile > instructions for Claude
  Claude Cowork: Settings > Cowork > Global instructions
  ChatGPT: Settings > Personalization > Custom instructions
  Gemini app: Settings > Personal Intelligence > Instructions for Gemini
  Grok app: custom instructions if offered, otherwise the start of each chat
Start a new session to use the change.`;

function runHosts(action, names) {
  const unknown = names.find(name => !Object.hasOwn(hosts, name));
  if (unknown) throw new Error(`Unknown host "${unknown}". Choose ${Object.keys(hosts).join(', ')}.`);
  for (const [name, host] of Object.entries(hosts)) {
    if (names.length && !names.includes(name)) continue;
    let status;
    try {
      // Removal and status also cover hosts that were uninstalled after setup.
      const absent = !names.length && !host.found();
      let result;
      if (action === 'status') {
        result = host.status();
        if (result === missing && absent) result = null;
      } else result = action === 'setup' && absent ? null : host.change(action);
      if (result === null) status = 'skipped, not found';
      else if (typeof result === 'string') {
        status = `needs an action. ${result}`;
        if (action === 'status') process.exitCode = 1;
      } else if (result.ready) status = result.ready;
      else if (result.note) status = `done. ${result.note}`;
      else if (!result) status = action === 'setup' ? 'done, already up to date' : 'done, nothing to remove';
      else status = host.note ? `done. ${host.note}` : 'done';
    } catch (error) {
      status = `needs an action. ${error.message}`;
      process.exitCode = 1;
    }
    console.log(`${name}: ${status}`);
  }
  const found = Object.fromEntries(Object.entries(hosts).map(([name, host]) => [name, names.length ? names.includes(name) : Boolean(host.found())]));
  runSkills(action, names, found);
  if (action === 'setup' && !names.length) console.log(pasteHelp);
  if (action === 'status') console.log('\nThis checks installed files, not open sessions. Start a new session after a change.');
}

const usage = `Usage: simplysay setup|status|remove [host...]
       simplysay stats [--days <number>] [--format text|md]
       node simplysay.mjs print
       node simplysay.mjs enable|disable <instruction-file>
       node simplysay.mjs install <skills-directory> [--replace <SHA-256>]
       node simplysay.mjs uninstall <skills-directory>
Instruction files: AGENTS.md, CLAUDE.md, GEMINI.md or .github/copilot-instructions.md
Hosts: ${Object.keys(hosts).join(', ')}. Without names, setup and status use every host found and remove covers them all.`;

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [action, path, ...extra] = process.argv.slice(2);
  try {
    if (action === '--help' && path === undefined) console.log(usage);
    else if (['setup', 'status', 'remove'].includes(action)) runHosts(action, process.argv.slice(3));
    else if (action === 'print' && path === undefined) console.log(instructions);
    else if (action === 'stats') console.log(await (await import('./skills/simplysay-stats/stats.mjs')).main(process.argv.slice(3)));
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
