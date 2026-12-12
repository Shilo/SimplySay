import { createHash } from 'node:crypto';
import {
  closeSync, fchmodSync, linkSync, lstatSync, openSync, readFileSync,
  realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const skill = readFileSync(new URL('./skills/simplysay/SKILL.md', import.meta.url), 'utf8');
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

function update(path, action) {
  if (!['AGENTS.md', 'CLAUDE.md'].includes(basename(path))) {
    throw new Error('Choose a project AGENTS.md or CLAUDE.md file');
  }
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
      next = configure(original.text, action);
      if (next === original.text) return 'Unchanged';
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
        throw new Error('The instruction file changed during setup. Review it and retry.');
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
  return action === 'enable' ? 'Enabled' : 'Disabled';
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [action, path, ...extra] = process.argv.slice(2);
  try {
    if (action === 'print' && path === undefined) console.log(instructions);
    else if (['enable', 'disable'].includes(action) && path && !extra.length) {
      console.log(`${update(resolve(path), action)} in ${path}`);
    } else throw new Error('Usage: node simplysay.mjs print | <enable|disable> <path/to/AGENTS.md|CLAUDE.md>');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
