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
  if (stat && (!stat.isFile() || stat.nlink > 1)) throw new Error(`Expected a regular file without hard links: ${path}.`);
  const bytes = stat ? readFileSync(path) : null;
  const text = bytes?.toString('utf8') ?? null;
  if (bytes && (!Buffer.from(text).equals(bytes) || text.includes('\0'))) {
    throw new Error('Expected a UTF-8 text file');
  }
  return { stat, text };
}

// Windows briefly locks files that a virus scanner or indexer has open (EBUSY, EPERM). Wait and try again,
// so remove does not stop halfway.
function retry(change) {
  for (let attempt = 1; ; attempt++) {
    try {
      return change();
    } catch (error) {
      if (!windows || !['EBUSY', 'EPERM'].includes(error.code) || attempt === 20) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * attempt);
    }
  }
}

function editFile(path, transform) {
  if (hostMode) checkLinks(path);
  // The staging file also excludes concurrent setup commands for this target.
  let temp = path + '.simplysay.tmp';
  let fd;
  // Host setup holds setup.lock, so anything at the staging path was left by a run that stopped.
  if (hostMode) temp = clearStaging(path);
  else {
    // enable and disable take no lock. A staging file older than a minute was left by a run that stopped.
    const stat = lstatSync(temp, { throwIfNoEntry: false });
    if (stat?.isFile() && Date.now() - stat.mtimeMs > 60 * 1000) unlinkSync(temp);
  }
  try {
    fd = openSync(temp, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Another SimplySay command is writing ${path} now (${temp} exists). Retry in a minute.`);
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
    if (hostMode) checkLinks(path);
    if (!original.stat) {
      // Publish the complete file only if the destination is still absent.
      linkSync(temp, path);
    } else {
      const current = snapshot(path);
      if (!current.stat || current.text !== original.text || current.stat.ino !== original.stat.ino ||
          current.stat.dev !== original.stat.dev || current.stat.ctimeMs !== original.stat.ctimeMs) {
        throw new Error('The file changed during setup. Review it and retry.');
      }
      if (next === null) retry(() => unlinkSync(path));
      else {
        retry(() => renameSync(temp, path));
        renamed = true;
      }
    }
  } finally {
    if (!renamed) retry(() => unlinkSync(temp));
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

// The receipt lists what setup created or changed: files with the hosts that use them, folders with their
// identity, the hosts that use each skills folder, and the Claude Code plugin and marketplace for each
// profile. Remove takes away only what it lists, so a person's own files, folders and plugins stay.
const receiptPath = join(dir('XDG_CONFIG_HOME', '.config'), 'simplysay', 'setup.json');
const lockPath = join(dirname(receiptPath), 'setup.lock');
// installs: for each host, when setup turned SimplySay on and when remove took it off, as local ISO times with
// the time zone. The stats command uses them to split chats for hosts that do not record their instructions.
const emptyReceipt = () => ({ version: 2, files: [], dirs: [], users: {}, claude: {}, installs: {} });
function localTime(date = new Date()) {
  const pad = (value, size = 2) => String(value).padStart(size, '0');
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}${zone}`;
}
// Setup opens a period once and keeps it on later runs. Remove closes it. "fresh" marks a first period where
// setup found no SimplySay for that host before, so chats before it were without SimplySay. Without it, the
// time before is unknown, for example after a hand install or a version before 0.2.11.
function markInstall(host, action, fresh) {
  const periods = receipt.installs[host] ??= [];
  const open = periods.at(-1)?.removed === null ? periods.at(-1) : null;
  if (action === 'setup' && !open) periods.push({ enabled: localTime(), removed: null, ...(fresh && !periods.length ? { fresh: true } : {}) });
  if (action === 'remove' && open) open.removed = localTime();
  if (!periods.length) delete receipt.installs[host];
}
let receipt = emptyReceipt();
let currentHost = null;
let claudeFresh = false;
let keptShared = false;
let setupFresh = false;
let hostMode = false;
const strings = list => Array.isArray(list) && list.every(item => typeof item === 'string');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
// Older receipts become the current shape. Version 0.2.4 and earlier kept none. Version 0.2.5 listed the files
// it wrote as plain paths, with no folder identity and no Claude Code profile. Version 0.2.6 had no "done"
// mark, but listed only files it had written. Folders without identity, and a plugin without a profile, stay.
function migrate(data) {
  if (object(data) && data.version === undefined && strings(data.files) && strings(data.dirs)) {
    return { version: 2, files: data.files.map(path => ({ path, hosts: [], done: true })),
      dirs: data.dirs.map(path => ({ path, id: null })), users: data.users ?? {}, claude: {} };
  }
  if (object(data) && data.version === 2 && Array.isArray(data.files)) {
    data.files = data.files.map(item => object(item) && item.done === undefined ? { ...item, done: true } : item);
  }
  return data;
}
function loadReceipt() {
  const text = snapshot(receiptPath).text;
  receipt = emptyReceipt();
  if (text === null) return;
  const bad = () => Object.assign(new Error(`${receiptPath} is not a valid SimplySay receipt.`), { invalid: true });
  let data;
  try {
    data = migrate(JSON.parse(text));
  } catch {
    throw bad();
  }
  if (!object(data) || data.version !== 2 || !Array.isArray(data.files) || !Array.isArray(data.dirs) ||
      !object(data.users) || !object(data.claude) ||
      !data.files.every(item => object(item) && typeof item.path === 'string' && strings(item.hosts) && typeof item.done === 'boolean') ||
      !data.dirs.every(item => object(item) && typeof item.path === 'string' && (typeof item.id === 'string' || item.id === null)) ||
      !Object.values(data.users).every(strings) ||
      !Object.values(data.claude).every(item => object(item) && typeof item.marketplace === 'boolean' && typeof item.plugin === 'boolean') ||
      !object(data.installs ?? {}) || !Object.values(data.installs ?? {}).every(periods => Array.isArray(periods) && periods.every(period =>
        object(period) && typeof period.enabled === 'string' && (typeof period.removed === 'string' || period.removed === null) &&
        (period.fresh === undefined || typeof period.fresh === 'boolean')))) {
    throw bad();
  }
  receipt = { version: 2, files: data.files, dirs: data.dirs, users: data.users, claude: data.claude, installs: data.installs ?? {} };
}
const fileEntry = path => receipt.files.find(item => item.path === path);
// Setup records each file before it writes it (done: false) and marks it done after. A file still marked
// not done may be the person's, so remove keeps it unless the file itself is signed or holds a block.
function remember(path, owner = currentHost) {
  const item = fileEntry(path) ?? receipt.files[receipt.files.push({ path, hosts: [], done: false }) - 1];
  if (owner && !item.hosts.includes(owner)) item.hosts.push(owner);
  if (item.kept) item.kept = item.kept.filter(name => name !== owner);
  return item;
}
function flush() {
  const text = JSON.stringify(receipt, null, 1) + '\n';
  editFile(receiptPath, () => text);
}
const notes = [];
const unsure = path => `Kept ${path}, because setup cannot tell whether it wrote it. Delete it if you do not need it.`;
const forget = path => { receipt.files = receipt.files.filter(item => item.path !== path); };

// Below the home folder, and from each folder named by a host setting such as CODEX_HOME down, setup
// never writes or deletes through a link or junction. Every write and delete checks this again.
const linkRoots = () => ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GEMINI_CLI_HOME', 'GROK_HOME', 'XDG_CONFIG_HOME', 'COPILOT_HOME', 'CLINE_DIR']
  .filter(name => process.env[name]).map(name => dirname(resolve(process.env[name])));
const inside = (path, base) => path.startsWith(base.endsWith(sep) ? base : base + sep);
function checkLinks(path) {
  const base = inside(path, home) ? home : linkRoots().filter(root => inside(path, root)).sort((a, b) => b.length - a.length)[0];
  if (!base) return;
  for (let folder = path; folder !== base && folder !== dirname(folder); folder = dirname(folder)) {
    if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`${folder} is a link or junction. Setup does not write through links. Use the real folder instead.`);
    }
  }
}
const folderId = path => {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return stat?.isDirectory() ? `${stat.dev}:${stat.ino}` : null;
};
function makeDir(path, made = receipt.dirs) {
  checkLinks(path);
  const missing = [];
  for (let folder = path; !exists(folder); folder = dirname(folder)) missing.unshift(folder);
  for (const folder of missing) {
    // Recorded before it exists. Without its identity, remove keeps it.
    const item = { path: folder, id: null };
    made.push(item);
    if (made === receipt.dirs) flush();
    mkdirSync(folder);
    item.id = folderId(folder);
  }
}
// Delete a folder setup made only if it is empty, is not reached through a link, and is still the same folder.
const unproven = [];
function removeDir(item) {
  try {
    checkLinks(item.path);
    if (item.id === null && exists(item.path)) {
      unproven.push(item.path);
      return true;
    }
    if (folderId(item.path) !== item.id) return true;
    if (readdirSync(item.path).length) return false;
    retry(() => rmdirSync(item.path));
  } catch {
    // A folder behind a new link, or one that changed, belongs to the person now.
  }
  return true;
}

// A lock is stale if its process is gone, or if it is older than any real run (its process id may be reused).
const lockLimit = 10 * 60 * 1000;
function lockState() {
  const stat = lstatSync(lockPath, { throwIfNoEntry: false });
  if (!stat) return null;
  let pid, started;
  try {
    ({ pid, started } = JSON.parse(readFileSync(lockPath, 'utf8')));
  } catch {}
  const age = Date.now() - (Number.isFinite(started) ? started : stat.mtimeMs);
  // A lock with no process id yet is a run that just started, unless it is old.
  if (!Number.isInteger(pid)) return { pid, running: age < 10 * 1000 };
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch (failure) {
    alive = failure.code === 'EPERM';
  }
  return { pid, running: alive && age < lockLimit };
}
const lockMessage = pid => `Another setup or remove is running (process ${pid}). Wait for it to finish, then retry.`;
// A run that stopped can leave a staging file next to a file, which may also be a second link to it.
// Inside the lock, no other run uses it, so it goes.
// A file there goes. An empty folder goes. A folder with files in it may be the person's, so it stays and
// setup stages under a second name instead.
function clearStaging(path) {
  for (const temp of [path + '.simplysay.tmp', path + '.simplysay-2.tmp']) {
    const stat = lstatSync(temp, { throwIfNoEntry: false });
    if (!stat) return temp;
    checkLinks(temp);
    if (stat.isFile()) {
      retry(() => unlinkSync(temp));
      return temp;
    }
    if (stat.isDirectory() && !readdirSync(temp).length) {
      retry(() => rmdirSync(temp));
      return temp;
    }
    if (!notes.some(note => note.includes(temp))) notes.push(`Kept the folder ${temp}, because it has files in it. Setup used another name for its staging file.`);
  }
  throw new Error(`${path}.simplysay.tmp and ${path}.simplysay-2.tmp are folders with files in them, so setup cannot stage ${path}. Move one of them away, then retry.`);
}
const cleanStaging = path => { clearStaging(path); };
// One setup or remove at a time. A second one stops before it reads the receipt.
function lock() {
  const made = [];
  makeDir(dirname(lockPath), made);
  let fd;
  for (let attempt = 1; ; attempt++) {
    try {
      fd = openSync(lockPath, 'wx', 0o600);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const state = lockState();
      if (state?.running || attempt > 1) throw new Error(lockMessage(state?.pid));
      // A run that stopped left this lock. Take it over.
      checkLinks(lockPath);
      if (state) retry(() => unlinkSync(lockPath));
      console.log(`Removed the lock left by a setup or remove that stopped (${lockPath}).`);
    }
  }
  writeFileSync(fd, JSON.stringify({ pid: process.pid, started: Date.now() }) + '\n');
  closeSync(fd);
  return made;
}
function unlock(made) {
  retry(() => unlinkSync(lockPath));
  const own = [dirname(receiptPath), dirname(dirname(receiptPath))];
  // Folders this run made for the lock are kept only while the receipt is there.
  for (const item of [...receipt.dirs.filter(item => own.includes(item.path)), ...made].sort((a, b) => b.path.length - a.path.length)) {
    if (!exists(receiptPath)) removeDir(item);
  }
}
// Write the receipt, or delete it when it lists nothing. Folders setup made go once they are empty.
function saveReceipt(made) {
  const own = [dirname(receiptPath), dirname(dirname(receiptPath))];
  for (const item of [...receipt.dirs].sort((a, b) => b.path.length - a.path.length)) {
    if (own.includes(item.path)) continue;
    if (removeDir(item)) receipt.dirs = receipt.dirs.filter(other => other !== item);
  }
  // One line for all kept folders, naming only the outermost ones.
  const tops = unproven.filter(path => !unproven.some(other => other !== path && inside(path, other)));
  if (unproven.length) console.log(`Kept ${unproven.length} folders, because setup cannot prove it made them. Delete them if they are empty and you do not need them: ${tops.join(', ')}`);
  unproven.length = 0;
  const empty = !receipt.files.length && !Object.keys(receipt.claude).length && !Object.keys(receipt.users).length &&
    receipt.dirs.every(item => own.includes(item.path));
  if (empty) {
    if (exists(receiptPath)) editFile(receiptPath, () => null);
    return;
  }
  flush();
}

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

// True if another file setup wrote for this host still holds SimplySay, for example after Gemini CLI was set up
// again under a new GEMINI_CLI_HOME. Then its install period stays open.
function stillServed(host, except) {
  return receipt.files.some(item => item.path !== except && item.done && item.hosts.includes(host) && (() => {
    const text = snapshot(item.path).text;
    return text !== null && (signed(text) || findBlock(text).state !== 'missing');
  })());
}
// Gemini CLI and Antigravity can share one file. Remove keeps it while another host that setup covered uses it.
const visited = new Set();
function changeHostFile(path, action, transform) {
  visited.add(path);
  const others = action === 'remove' ? fileEntry(path)?.hosts.filter(name => name !== currentHost) ?? [] : [];
  if (others.length) {
    // The removed host still loads SimplySay from this file, so its install period stays open until the file goes.
    const item = fileEntry(path);
    item.hosts = others;
    if (currentHost) item.kept = [...new Set([...(item.kept ?? []), currentHost])];
    keptShared = true;
    return { note: `Kept ${path}, because these hosts still use it: ${others.join(', ')}. ${currentHost ?? 'It'} still loads SimplySay from it until they are removed too.` };
  }
  if (action === 'remove') {
    const changed = exists(path) && editFile(path, transform);
    for (const name of fileEntry(path)?.kept ?? []) if (!stillServed(name, path)) markInstall(name, 'remove');
    forget(path);
    return changed;
  }
  makeDir(dirname(path));
  const fresh = !fileEntry(path);
  remember(path);
  flush();
  const changed = editFile(path, transform);
  // A signed file or a block proves itself. A same-text file that was already there stays the person's.
  const text = snapshot(path).text ?? '';
  if (changed || signed(text) || findBlock(text).state !== 'missing') fileEntry(path).done = true;
  else if (fresh) forget(path);
  return changed;
}
// A file setup wrote for a host whose folder setting, such as CODEX_HOME, changed since. Remove still finds it
// in the receipt, and takes out only an intact block or a signed file.
function removeLeftover(item) {
  item.hosts = [];
  const text = snapshot(item.path).text;
  if (text === null) return forget(item.path);
  // A signed file ends with a SimplySay comment too, so check the signature first.
  if (signed(text)) return changeHostFile(item.path, 'remove', current => {
    if (current !== null && !signed(current)) throw new Error(`${item.path} was edited. Left it as it is.`);
    return null;
  });
  if (findBlock(text).state !== 'missing') return sharedFile(item.path, 'remove');
  forget(item.path);
  return { note: unsure(item.path) };
}
const ownContent = (path, content, action) => current => {
  if (current !== null && current.replace(/\r\n/g, '\n') !== content && !signed(current)) {
    throw new Error(`${path} was edited. Save your changes, delete that file and retry.`);
  }
  // An unsigned file with the same text may be the person's. Remove takes it only if the receipt proves setup wrote it.
  if (action === 'remove' && current !== null && !signed(current) && !fileEntry(path)?.done) {
    notes.push(unsure(path));
    return current;
  }
  return action === 'setup' ? content : null;
};
const ownFile = (path, content, action) => changeHostFile(path, action, ownContent(path, content, action));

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
  path,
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
// OpenCode loads SimplySay from a signed file named in the "instructions" list of its global config. OpenCode
// then records the text in each chat. Setup edits the config as text: it adds one entry and later removes exactly
// that entry, so comments, trailing commas and layout stay. If the layout is unclear, it keeps the plugin instead.
const openCodeRule = join(openCodeHome, 'simplysay.md');
const openCodePluginPath = join(openCodeHome, 'plugins', 'simplysay.js');
const openCodeConfigs = ['opencode.json', 'opencode.jsonc'].map(name => join(openCodeHome, name));
// Forward slashes, because OpenCode reads the entry as a glob, where a backslash escapes.
const openCodeEntry = JSON.stringify(openCodeRule.replaceAll('\\', '/'));
// Finds the top-level object and its "instructions" array in JSON or JSONC. Returns null if the layout is unclear.
function scanJsonc(text) {
  const result = { open: -1, members: 0, instructions: null };
  let depth = 0, key = null, expectValue = false, closed = false, inList = false;
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i); continue; }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) return null;
      i = end + 2;
      continue;
    }
    if (closed) return null;
    if (depth === 0 && c !== '{') return null;
    if (expectValue) {
      expectValue = false;
      if (key === 'instructions') {
        if (c !== '[' || result.instructions) return null;
        result.instructions = { open: i, items: [] };
        inList = true;
      }
    }
    if (c === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      if (end >= text.length) return null;
      let value;
      try {
        value = JSON.parse(text.slice(i, end + 1));
      } catch {
        return null;
      }
      if (depth === 1) key = value;
      if (depth === 2 && inList) result.instructions.items.push({ start: i, end: end + 1, value });
      i = end + 1;
      continue;
    }
    if (c === ':' && depth === 1) {
      result.members++;
      expectValue = true;
    } else if (c === '{' || c === '[') {
      if (depth === 0) result.open = i;
      depth++;
    } else if (c === '}' || c === ']') {
      depth--;
      if (depth === 1 && inList) {
        result.instructions.close = i;
        inList = false;
      }
      if (depth === 0) closed = true;
    }
    i++;
  }
  return closed ? result : null;
}
// How setup added the entry: as a new "instructions" member, or as an item in an existing list. The receipt keeps
// it, because an existing empty list and a new member can look the same afterwards.
let entryAdded = null;
const unclearConfig = path => `${path} has a layout setup cannot edit safely`;
function addInstruction(path, text) {
  if (text === null) entryAdded = 'member';
  if (text === null) return `{\n  "instructions": [${openCodeEntry}]\n}\n`;
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = text.slice(bom.length);
  const scan = scanJsonc(body);
  if (!scan) throw new Error(unclearConfig(path));
  const insert = (at, piece) => bom + body.slice(0, at) + piece + body.slice(at);
  const list = scan.instructions;
  if (list) {
    if (list.items.some(item => item.value === JSON.parse(openCodeEntry))) return text;
    entryAdded = 'item';
    return insert(list.open + 1, list.items.length ? `${openCodeEntry}, ` : openCodeEntry);
  }
  entryAdded = 'member';
  if (!scan.members) return insert(scan.open + 1, `\n  "instructions": [${openCodeEntry}]\n`);
  const indent = body.slice(scan.open + 1).match(/^[ \t]*\r?\n([ \t]*)/)?.[1] ?? '  ';
  const newline = body.includes('\r\n') ? '\r\n' : '\n';
  return insert(scan.open + 1, `${newline}${indent}"instructions": [${openCodeEntry}],`);
}
// Takes out exactly what addInstruction put in. Anything else is the person's, so it stays and is reported.
function removeInstruction(path, text, created, added) {
  if (!text.includes(openCodeEntry)) return text;
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = text.slice(bom.length);
  const scan = scanJsonc(body);
  if (!scan) throw new Error(unclearConfig(path));
  const list = scan.instructions;
  if (!list?.items.some(item => item.value === JSON.parse(openCodeEntry))) return text;
  const after = body.slice(scan.open + 1);
  const escaped = openCodeEntry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let next = null;
  const member = () => {
    const found = after.match(new RegExp(`^\\r?\\n[ \\t]*"instructions": \\[${escaped}\\],`)) ?? after.match(new RegExp(`^\\n  "instructions": \\[${escaped}\\]\\n(?=\\})`));
    if (found) next = body.slice(0, scan.open + 1) + after.slice(found[0].length);
  };
  const item = () => {
    if (body.startsWith(`${openCodeEntry}, `, list.open + 1)) next = body.slice(0, list.open + 1) + body.slice(list.open + 1 + openCodeEntry.length + 2);
    else if (body.startsWith(`${openCodeEntry}]`, list.open + 1)) next = body.slice(0, list.open + 1) + body.slice(list.open + 1 + openCodeEntry.length);
  };
  // Without a record, take out only the item: that never removes a key the person wrote.
  for (const take of added === 'member' ? [member, item] : [item, member]) if (next === null) take();
  if (next === null) throw new Error(`The SimplySay entry in ${path} was moved or edited. Take ${openCodeEntry} out of "instructions", then run "remove" again.`);
  if (created && !bom && next === '{}\n') return null;
  return bom + next;
}
const openCode = {
  found: () => onPath('opencode') || exists(openCodeHome),
  note: 'Restart OpenCode to load it.',
  change(action) {
    if (action === 'remove') {
      let changed = false;
      for (const config of openCodeConfigs.filter(exists)) {
        const { created, added } = fileEntry(config) ?? {};
        changed = changeHostFile(config, 'remove', text => text === null ? null : removeInstruction(config, text, created, added)) || changed;
      }
      changed = ownFile(openCodeRule, rule(), 'remove') || changed;
      return ownFile(openCodePluginPath, openCodePlugin(), 'remove') || changed;
    }
    const present = openCodeConfigs.filter(exists);
    const config = present[0] ?? openCodeConfigs[0];
    const text = snapshot(config).text;
    const reason = present.length > 1 ? `Both ${openCodeConfigs.join(' and ')} exist`
      : text !== null && !scanJsonc(text.replace(/^\uFEFF/, '')) ? unclearConfig(config) : null;
    if (reason) {
      notes.push(`${reason}, so SimplySay stays an OpenCode plugin. OpenCode does not record the plugin text in its chats.`);
      return ownFile(openCodePluginPath, openCodePlugin(), 'setup');
    }
    // The file first, then the entry that names it, then the old plugin goes.
    let changed = ownFile(openCodeRule, rule(), 'setup');
    entryAdded = null;
    changed = changeHostFile(config, 'setup', current => addInstruction(config, current)) || changed;
    if (entryAdded) fileEntry(config).added = entryAdded;
    if (text === null) fileEntry(config).created = true;
    return ownFile(openCodePluginPath, openCodePlugin(), 'remove') || changed;
  },
  status() {
    const listed = openCodeConfigs.some(config => {
      const scan = scanJsonc((snapshot(config).text ?? '').replace(/^\uFEFF/, ''));
      return scan?.instructions?.items.some(item => item.value === JSON.parse(openCodeEntry));
    });
    if (listed) return snapshot(openCodeRule).text === null ? `${openCodeRule} is missing. Run "setup".` : ownStatus([[openCodeRule, rule()]]);
    if (exists(openCodePluginPath)) return ownStatus([[openCodePluginPath, openCodePlugin()]]);
    return exists(openCodeRule) ? `${openCodeRule} is not listed in the OpenCode config. Run "setup".` : missing;
  },
};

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
      // Each profile (CLAUDE_CONFIG_DIR) records what setup added there: the marketplace, the plugin or both.
      const own = receipt.claude[claudeHome] ?? { marketplace: false, plugin: false };
      const installed = () => JSON.parse(runClaude(command, 'list', '--json'))
        .some(({ id, scope }) => id === 'simplysay@simplysay' && scope === 'user');
      const save = () => {
        if (own.marketplace || own.plugin) receipt.claude[claudeHome] = own;
        else delete receipt.claude[claudeHome];
      };
      if (action === 'setup') {
        // Recorded before the command runs, so a command that fails halfway still counts as setup's.
        if (!market) {
          claudeFresh = true;
          Object.assign(own, { marketplace: true, plugin: true });
          save();
          flush();
          runClaude(command, 'install', 'simplysay', '--marketplace', repo, '--scope', 'user');
          return true;
        }
        if (!installed()) {
          claudeFresh = true;
          own.plugin = true;
          save();
          flush();
        }
        runClaude(command, 'marketplace', 'update', 'simplysay');
        runClaude(command, 'install', 'simplysay@simplysay', '--scope', 'user');
        runClaude(command, 'update', 'simplysay@simplysay', '--scope', 'user');
        return true;
      }
      if (!market) {
        Object.assign(own, { marketplace: false, plugin: false });
        save();
        return false;
      }
      // Remove takes away only what setup added. A marketplace or plugin the person added stays theirs.
      if (own.marketplace) runClaude(command, 'marketplace', 'remove', 'simplysay', '--scope', 'user');
      else if (own.plugin) {
        if (installed()) runClaude(command, 'uninstall', 'simplysay@simplysay', '--scope', 'user');
      } else return 'Setup has no record that it added the SimplySay plugin in this profile, so remove leaves it. To remove it, run "claude plugin marketplace remove simplysay".';
      Object.assign(own, { marketplace: false, plugin: false });
      save();
      return true;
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
      // Read the plugin's files instead of running them. The hook runs simplysay.mjs, which prints this SKILL.md.
      let text;
      try {
        const read = (...parts) => readFileSync(join(plugin.installPath, ...parts), 'utf8').replace(/\r\n/g, '\n');
        const [hook] = JSON.parse(read('.claude-plugin', 'plugin.json')).hooks.SessionStart[0].hooks;
        if (hook.command !== 'node' || hook.args.join(' ') !== '${CLAUDE_PLUGIN_ROOT}/simplysay.mjs print') throw new Error();
        const entry = read('simplysay.mjs');
        if (!entry.startsWith('#!/usr/bin/env node\n') || !entry.includes('export const instructions')) throw new Error();
        for (const name of extraSkills) read('skills', name, 'SKILL.md');
        read('skills', 'simplysay-stats', 'stats.mjs');
        text = read('skills', 'simplysay', 'SKILL.md');
      } catch {
        return `The plugin in ${plugin.installPath} is missing files or has a broken file. Run "claude plugin uninstall simplysay@simplysay" and then "setup".`;
      }
      if (text.match(/^---\n[\s\S]*?\n---\n([\s\S]+)$/)?.[1].trim() !== instructions) return outdated(plugin.installPath);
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
      for (const [path, content] of cursorFiles) ownContent(path, content, 'setup')(snapshot(path).text);
      const changed = cursorFiles.map(([path, content]) => ownFile(path, content, action)).includes(true);
      return changed;
    },
    status: () => ownStatus(cursorFiles),
  },
  // A global AGENTS.md could hide the person's ~/.claude/CLAUDE.md from OpenCode, so setup uses "instructions".
  opencode: openCode,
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

// On-demand skills (/shorter, /expand and /simplysay-stats). Claude Code gets them from its plugin. Every other host
// reads one signed copy in ~/.agents/skills, except Cline, which reads only its own folder.
const extraSkills = ['shorter', 'expand', 'simplysay-stats'];
const skillRoots = [
  { folder: join(home, '.agents', 'skills'), hosts: ['codex', 'gemini', 'antigravity', 'grok', 'cursor', 'opencode', 'copilot', 'devin', 'kiro', 'amp'] },
  { folder: join(clineHome, 'skills'), hosts: ['cline'] },
];
// Version 0.2.3 wrote copies here too. Remove still takes signed copies out of them.
const oldSkillRoots = [join(home, '.cursor', 'skills'), join(home, '.kiro', 'skills'), join(home, '.config', 'agents', 'skills')];
// Places where a same-name skill that setup did not write would also show up.
const otherSkillPlaces = name => [
  ...[claudeHome, codexHome, openCodeHome, copilotHome, geminiHome, join(geminiHome, 'config'), grokHome].map(root => join(root, 'skills', name)),
  join(openCodeHome, 'command', name + '.md'), join(openCodeHome, 'commands', name + '.md'),
  ...oldSkillRoots.map(root => join(root, name)),
];

// Quote a path for the shell the agent uses. POSIX shells get single quotes, so $ and ` stay literal.
// Windows shells (cmd.exe and PowerShell) get double quotes, so a path with $, `, %, ! or " is refused.
const quote = path => {
  if (!windows) return `'${path.replaceAll("'", `'\\''`)}'`;
  if (/[$`%"!]/.test(path)) throw new Error(`${path} has $, \`, %, ! or ", which Windows shells change. The stats skill cannot name this folder. Run "npx -y --allow-git=root github:${repo} stats" instead.`);
  return `"${path}"`;
};
// The Claude Code stats skill runs its script before the model answers. No other host can, so the
// copies ask the agent to run it. The script only reads local files.
const statsSkill = folder => `---
name: simplysay-stats
description: Shows an estimate of how much less you read with SimplySay, from the chat history your agents keep on this computer. Use only when the person types /simplysay-stats or $simplysay-stats.
disable-model-invocation: true
---

Run this command, then show its output to the person exactly as it is, as Markdown. Add nothing before or after it.

node ${quote(join(folder, 'stats.mjs'))} --format md

The script reads only the chat history that your agents keep on this computer. It saves nothing and sends nothing. If node is not found, tell the person to run "npx -y --allow-git=root github:Shilo/SimplySay stats" in a terminal.
`;
// Every file ends with the hash of the text above it, except LICENSE, which must match exactly.
// agents/openai.yaml stops Codex from running the skill unless the person types it.
function skillFiles(name, target) {
  const folder = fileURLToPath(new URL(`./skills/${name}/`, import.meta.url));
  const sign = (text, open, close = '') => text + open + ' simplysay:' + hashOf(text) + close + '\n';
  const files = readdirSync(folder).sort().map(file => {
    let text = readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n');
    if (!text.endsWith('\n')) text += '\n';
    if (file === 'LICENSE') return [file, text];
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
// A file is ours if setup wrote it: a valid signature, or for LICENSE the exact text and a receipt entry.
// An exact LICENSE without a receipt entry, next to our signed SKILL.md, may come from version 0.2.4 or
// from the person. Setup leaves it, remove keeps it and says so. Any other file stops the folder.
function ownsSkillFile(folder, file, text, action) {
  if (text === null) return false;
  if (file !== 'LICENSE') return signed(text) && 'own';
  const license = readFileSync(new URL('./skills/shorter/LICENSE', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  if (text.replace(/\r\n/g, '\n').trimEnd() !== license.trimEnd()) return false;
  if (fileEntry(join(folder, file))?.done) return 'own';
  return (action === 'remove' || signed(snapshot(join(folder, 'SKILL.md')).text ?? '')) && 'unsure';
}

// Returns true when it changed something. Throws, and changes nothing, if any file in the folder was not
// written by SimplySay or was edited. Each write and delete checks the file again right before it happens.
// SKILL.md goes last on setup and first on remove, so a half-done copy never looks like a working skill.
function changeSkill(root, name, action) {
  const folder = join(root, name);
  if (action === 'remove' && !exists(folder)) return false;
  checkLinks(folder);
  const files = skillFiles(name, folder);
  const stat = lstatSync(folder, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw new Error(`${folder} is not a folder that setup wrote. Left it as it is.`);
  const present = stat ? listFiles(folder) : [];
  const before = new Map(present.map(file => [file, snapshot(join(folder, file)).text]));
  const owner = new Map();
  for (const [file, text] of before) {
    owner.set(file, ownsSkillFile(folder, file, text, action));
    if (!owner.get(file)) throw new Error(`${join(folder, file)} was not written by SimplySay, or was edited. Left ${folder} as it is.`);
  }
  // A copy with no file in the receipt was written before setup kept one. Remove also takes the folders it empties.
  const legacy = present.length && !present.some(file => fileEntry(join(folder, file)));
  // Right before each write or delete, the file must still be absent, signed, or the LICENSE checked above.
  const guard = (path, file, next) => current => {
    const same = current === before.get(file) || (current !== null && file !== 'LICENSE' && signed(current));
    if (current !== null && !same) throw new Error(`${path} changed during setup. Left it as it is.`);
    return next;
  };
  let changed = false;
  const order = action === 'setup' ? [...files.filter(([file]) => file !== 'SKILL.md'), ...files.filter(([file]) => file === 'SKILL.md')]
    : [...files.filter(([file]) => file === 'SKILL.md'), ...files.filter(([file]) => file !== 'SKILL.md')];
  // Old signed files that this version no longer ships go first.
  for (const file of present.filter(file => !files.some(([own]) => own === file))) {
    changed = editFile(join(folder, file), guard(join(folder, file), file, null)) || changed;
    forget(join(folder, file));
  }
  for (const [file, content] of order) {
    const path = join(folder, file);
    if (owner.get(file) === 'unsure') {
      if (action === 'remove') {
        notes.push(unsure(path));
        forget(path);
      }
      continue;
    }
    if (action === 'setup') makeDir(dirname(path));
    else if (!exists(path)) {
      forget(path);
      continue;
    }
    if (action === 'remove') {
      changed = editFile(path, guard(path, file, null)) || changed;
      forget(path);
      continue;
    }
    const item = remember(path, 'skills');
    flush();
    const wrote = editFile(path, guard(path, file, content));
    if (wrote || file !== 'LICENSE') item.done = true;
    changed = wrote || changed;
  }
  if (action === 'remove' && legacy) {
    for (const path of [join(folder, 'agents'), folder]) {
      checkLinks(path);
      if (folderId(path) && !readdirSync(path).length) retry(() => rmdirSync(path));
    }
  }
  return changed;
}
function skillStatus(root, name) {
  const folder = join(root, name);
  if (!exists(folder)) return { ready: 'not set up. Run "setup".' };
  const files = skillFiles(name, folder);
  const texts = files.map(([file]) => snapshot(join(folder, file)).text);
  if (texts.some(text => text === null)) {
    return `${folder} is incomplete, maybe from a setup or remove that stopped. Run "setup" or "remove" again.`;
  }
  for (const [index, [file, content]] of files.entries()) {
    if (!ownsSkillFile(folder, file, texts[index])) return `${join(folder, file)} was not written by SimplySay, or was edited. Setup leaves it as it is.`;
    if (texts[index].replace(/\r\n/g, '\n') !== content) return `${folder} has a different version. Run "setup".`;
  }
  return null;
}

function runSkills(action, names, found) {
  for (const { folder, hosts: readers } of skillRoots) {
    const named = readers.filter(name => names.includes(name));
    if (names.length && !named.length) continue;
    const users = new Set(receipt.users[folder] ?? []);
    const label = `Skills ${extraSkills.map(name => '/' + name).join(', ')} in ${folder} (${readers.join(', ')})`;
    if (action === 'setup') {
      const adding = names.length ? named : readers.filter(name => found[name]);
      if (!adding.length) continue;
      adding.forEach(name => users.add(name));
    } else if (action === 'status') {
      if (!names.length && !readers.some(name => found[name]) && !exists(folder)) continue;
    } else {
      // A shared copy stays while another host that setup covered still uses it.
      const before = receipt.users[folder] ? [...users] : readers.filter(name => found[name]);
      const left = names.length ? before.filter(name => !names.includes(name)) : [];
      if (left.length) {
        receipt.users[folder] = left;
        console.log(`${label}: kept, because these hosts still use it: ${left.join(', ')}.`);
        continue;
      }
      users.clear();
    }
    const results = extraSkills.map(name => {
      try {
        if (action === 'status') {
          const result = skillStatus(folder, name) ?? { ready: 'ready' };
          if (typeof result === 'string') process.exitCode = 1;
          return result.ready ?? `needs an action. ${result}`;
        }
        return changeSkill(folder, name, action) ? 'done' : action === 'setup' ? 'already up to date' : 'nothing to remove';
      } catch (error) {
        process.exitCode = 1;
        return `skipped. ${error.message}`;
      }
    });
    if (action !== 'status') {
      if (users.size) receipt.users[folder] = [...users]; else delete receipt.users[folder];
    }
    console.log(`${label}: ${[...new Set(results)].join(' ')}`);
    notes.splice(0).forEach(note => console.log(note));
  }
  if (action === 'remove' && !names.length) {
    for (const root of oldSkillRoots) for (const name of extraSkills) {
      try {
        if (changeSkill(root, name, 'remove')) console.log(`Old copy of /${name} in ${root}: removed`);
        notes.splice(0).forEach(note => console.log(note));
      } catch (error) {
        process.exitCode = 1;
        console.log(`Old copy of /${name} in ${root}: skipped. ${error.message}`);
      }
    }
  }
  if (action === 'status') {
    for (const name of extraSkills) {
      const copies = otherSkillPlaces(name).filter(exists);
      if (copies.length) console.log(`Other "${name}" copies, in folders setup no longer writes. Your agent may show "${name}" twice: ${copies.join(', ')}`);
    }
  }
}

const pasteHelp = `
These have no local setup. Run "npx -y --allow-git=root github:${repo} print" and paste the text once:
  Claude chat: Settings > Profile > instructions for Claude
  Claude Cowork: Settings > Cowork > Global instructions
  ChatGPT: Settings > Personalization > Custom instructions
  Gemini app: Settings > Personal Intelligence > Instructions for Gemini
  Grok app: custom instructions if offered, otherwise the start of each chat
Start a new session to use the change.`;

function runHosts(action, names) {
  const unknown = names.find(name => !Object.hasOwn(hosts, name));
  if (unknown) throw new Error(`Unknown host "${unknown}". Choose ${Object.keys(hosts).join(', ')}.`);
  hostMode = true;
  const made = action === 'status' ? null : lock();
  try {
    if (made) cleanStaging(receiptPath);
    try {
      loadReceipt();
    } catch (error) {
      if (!error.invalid) throw error;
      // An empty receipt proves nothing, so this is safe: remove then keeps what it cannot prove.
      receipt = emptyReceipt();
      if (!made) console.log(`${error.message} The next setup or remove saves it aside and starts a new one.`);
      else {
        const aside = saveBackup(receiptPath, readFileSync(receiptPath, 'utf8'));
        retry(() => unlinkSync(receiptPath));
        console.log(`${error.message} Saved it as ${aside} and started a new one.`);
      }
    }
    if (made) {
      receipt.files.forEach(item => cleanStaging(item.path));
      for (const folder of [...skillRoots.map(root => root.folder), ...oldSkillRoots, ...Object.keys(receipt.users)]) {
        for (const name of extraSkills) {
          const skillFolder = join(folder, name);
          if (!folderId(skillFolder)) continue;
          checkLinks(skillFolder);
          listFiles(skillFolder).filter(file => /\.simplysay(-2)?\.tmp$/.test(file)).forEach(file => cleanStaging(join(skillFolder, file.replace(/\.simplysay(-2)?\.tmp$/, ''))));
        }
      }
    }
    if (made) receipt.dirs.push(...made.filter(item => !receipt.dirs.some(other => other.path === item.path)));
    runAll(action, names);
    if (made) saveReceipt(made);
  } finally {
    if (made) unlock(made);
  }
  if (action === 'status') {
    const unproven = receipt.dirs.filter(item => item.id === null && exists(item.path)).map(item => item.path);
    if (unproven.length) console.log(`Setup cannot prove it made these folders, so remove will keep them: ${unproven.join(', ')}`);
    const state = lockState();
    if (state?.running) console.log(lockMessage(state.pid));
    else if (state) console.log(`A setup or remove stopped and left ${lockPath}. The next setup or remove removes it.`);
    const untracked = untrackedFiles();
    if (untracked.length) console.log(`Not on setup's list, maybe from an older version: ${untracked.join(', ')}. Run "setup" to add them, or "remove" to take them away.`);
  }
  if (action === 'setup' && !names.length) console.log(pasteHelp);
  if (action === 'status') console.log('\nThis checks installed files, not open sessions. Start a new session after a change.');
}
// SimplySay files that exist but are not in the receipt, such as files from version 0.2.4 or earlier.
function untrackedFiles() {
  const own = [...[hosts.grok, hosts.copilot, hosts.devin, hosts.kiro, hosts.cline].map(host => host.path), openCodeRule, openCodePluginPath];
  const shared = [...codexFiles, join(geminiHome, 'GEMINI.md'), join(home, '.gemini', 'GEMINI.md'), join(ampHome, 'AGENTS.md')];
  const skills = skillRoots.flatMap(({ folder }) => extraSkills.map(name => join(folder, name, 'SKILL.md')));
  return [...new Set([...own, ...cursorFiles.map(([path]) => path), ...skills, ...shared])].filter(path => {
    if (fileEntry(path)?.done) return false;
    const text = snapshot(path).text;
    return text !== null && (signed(text) || findBlock(text).state !== 'missing' || cursorFiles.some(([own]) => own === path));
  });
}
// Fresh only if nothing of SimplySay was there for the host at the START of this run. Checked for all hosts
// first, because hosts can share a file: Gemini CLI may write ~/.gemini/GEMINI.md before Antigravity's turn.
function freshAtStart(action, names) {
  const fresh = {};
  if (action !== 'setup') return fresh;
  for (const [name, host] of Object.entries(hosts)) {
    if (names.length && !names.includes(name)) continue;
    if (receipt.installs[name] || receipt.files.some(item => item.hosts.includes(name))) continue;
    try {
      fresh[name] = name === 'claude' || host.status() === missing;
    } catch {}
  }
  return fresh;
}
function runAll(action, names) {
  const failed = new Set();
  const startFresh = freshAtStart(action, names);
  for (const [name, host] of Object.entries(hosts)) {
    if (names.length && !names.includes(name)) continue;
    currentHost = name;
    let status;
    try {
      // Removal and status also cover hosts that were uninstalled after setup.
      const absent = !names.length && !host.found();
      let result;
      if (action === 'status') {
        result = host.status();
        if (result === missing && absent) result = null;
      } else if (action === 'setup' && absent) result = null;
      else {
        claudeFresh = false;
        keptShared = false;
        let fresh = Boolean(startFresh[name]);
        result = host.change(action);
        if (name === 'claude') fresh &&= claudeFresh;
        setupFresh = fresh;
      }
      if (result === null) status = 'skipped, not found';
      else if (typeof result === 'string') {
        status = `needs an action. ${result}`;
        if (action === 'status') process.exitCode = 1;
      } else if (result.ready) status = result.ready;
      else if (result.note) status = `done. ${result.note}`;
      else if (!result) status = action === 'setup' ? 'done, already up to date' : 'done, nothing to remove';
      else status = host.note ? `done. ${host.note}` : 'done';
      if (action !== 'status' && result !== null && typeof result !== 'string' && !(action === 'remove' && keptShared)) markInstall(name, action, setupFresh);
    } catch (error) {
      status = `needs an action. ${error.message}`;
      process.exitCode = 1;
      failed.add(name);
    }
    console.log(`${name}: ${status}`);
    notes.splice(0).forEach(note => console.log(note));
  }
  currentHost = null;
  const found = Object.fromEntries(Object.entries(hosts).map(([name, host]) => [name, Boolean(host.found())]));
  runSkills(action, names, found);
  if (action === 'remove') removeListed(names, failed);
  if (action !== 'setup') reportOldProfiles();
}
// Remove also takes what the receipt lists in places setup no longer uses, for example after CODEX_HOME,
// GEMINI_CLI_HOME or CLINE_DIR changed. Files and skills folders that another host still uses stay.
function removeListed(names, failed) {
  const removed = (names.length ? names : Object.keys(hosts)).filter(name => !failed.has(name));
  const ours = list => list.some(name => removed.includes(name)) || (!names.length && !list.length);
  for (const item of receipt.files.filter(item => !visited.has(item.path) && ours(item.hosts))) {
    const owners = item.hosts.filter(name => removed.includes(name)).join(', ') || 'setup';
    const others = item.hosts.filter(name => !removed.includes(name));
    if (others.length) {
      item.hosts = others;
      console.log(`${owners}: kept ${item.path}, because these hosts still use it: ${others.join(', ')}.`);
      continue;
    }
    if (!exists(item.path)) {
      forget(item.path);
      continue;
    }
    try {
      const result = removeLeftover(item);
      console.log(result?.note ? `${owners}: ${result.note}` : `${owners}: also removed ${item.path}, from an earlier folder setting`);
    } catch (error) {
      process.exitCode = 1;
      console.log(`${owners}: needs an action. ${error.message}`);
    }
  }
  const current = skillRoots.map(root => root.folder);
  for (const folder of Object.keys(receipt.users).filter(folder => !current.includes(folder))) {
    const others = receipt.users[folder].filter(name => !removed.includes(name));
    if (others.length) {
      receipt.users[folder] = others;
      continue;
    }
    delete receipt.users[folder];
    for (const name of extraSkills) {
      try {
        if (changeSkill(folder, name, 'remove')) console.log(`Skill /${name} in ${folder}, from an earlier folder setting: removed`);
      } catch (error) {
        process.exitCode = 1;
        console.log(`Skill /${name} in ${folder}: skipped. ${error.message}`);
      }
      notes.splice(0).forEach(note => console.log(note));
    }
  }
}
// A Claude Code profile in the receipt that CLAUDE_CONFIG_DIR no longer points to.
function reportOldProfiles() {
  for (const profile of Object.keys(receipt.claude).filter(profile => profile !== claudeHome)) {
    console.log(`Setup added the SimplySay plugin in the Claude Code profile ${profile}. To remove it, set CLAUDE_CONFIG_DIR to that folder and run "remove claude".`);
  }
}

const usage = `Usage: simplysay setup|status|remove [host...]
       simplysay stats [--days <number>] [--format text|md] [--debug]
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
