import { createHash } from 'node:crypto';
import {
  closeSync, fchmodSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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
  if (stat?.isSymbolicLink()) throw new Error('Symbolic link. Run setup on the original instruction file instead.');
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

const usage = `Usage: node simplysay.mjs print
       node simplysay.mjs enable|disable <instruction-file>
       node simplysay.mjs install <skills-directory> [--replace <SHA-256>]
       node simplysay.mjs uninstall <skills-directory>
Instruction files: AGENTS.md, CLAUDE.md, GEMINI.md or .github/copilot-instructions.md`;

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [action, path, ...extra] = process.argv.slice(2);
  try {
    if (action === '--help' && path === undefined) console.log(usage);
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
