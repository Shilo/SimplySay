import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { configure, instructions } from '../simplysay.mjs';

const tool = fileURLToPath(new URL('../simplysay.mjs', import.meta.url));
const stage = dirname(tool);
for (let dir = stage; ; dir = dirname(dir)) {
  for (const name of ['.git', 'AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md', 'GEMINI.md']) {
    if (existsSync(join(dir, name))) throw new Error('Use tools/stage-checks.py outside projects and instruction trees.');
  }
  if (dir === dirname(dir)) break;
}
const run = (...args) => execFileSync(process.execPath, [tool, ...args], {
  cwd: stage, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
});

test('the package, manual instructions, printed text and project default use the same body', () => {
  const folder = new URL('../skills/simplysay/', import.meta.url);
  assert.deepEqual(readdirSync(folder).sort(), ['LICENSE', 'SKILL.md']);
  assert.deepEqual(readFileSync(new URL('LICENSE', folder)), readFileSync(join(stage, 'LICENSE')));
  const file = readFileSync(new URL('SKILL.md', folder), 'utf8').replace(/\r\n/g, '\n');
  assert.match(file, /^---\nname: simplysay\ndescription: \S[^\n]{0,1023}\n---\n/);
  const body = file.slice(file.indexOf('\n---\n') + 5).trim();
  assert.ok(body.length > 0);
  const readme = readFileSync(join(stage, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
  const manual = readme.match(/^```text\n(# SimplySay\n[\s\S]*?)\n```$/m);
  assert.equal(manual?.[1], body, 'The manual injection block must match SKILL.md');
  assert.equal(run('print').trim(), body);
  assert.ok(configure(null, 'enable').includes(body));
});

test('repeating enable and disable restores missing, empty, LF, CRLF and Unicode files', () => {
  for (const original of [null, '', 'one', 'one\n', 'one\n\n', '\uFEFF世界\r\n# Tasks\r\n']) {
    const enabled = configure(original, 'enable');
    assert.equal(configure(enabled, 'enable'), enabled);
    if (original?.includes('\r\n')) assert.doesNotMatch(enabled, /(?<!\r)\n/);
    assert.equal(configure(enabled, 'disable'), original);
    assert.equal(configure(original, 'disable'), original);
  }
});

test('upgrade replaces a managed version while retaining adjacent instructions', () => {
  const withBom = '\uFEFF' + configure(null, 'enable') + 'Keep me';
  assert.equal(configure(withBom, 'enable'), withBom);
  assert.equal(configure(withBom, 'disable'), '\uFEFFKeep me');
  const hash = text => createHash('sha256').update('append\n' + text).digest('hex');
  const old = configure('Before', 'enable').replace(instructions, 'Old').replace(hash(instructions), hash('Old'));
  const updated = configure(old + 'After', 'enable');
  assert.equal(updated, configure('Before', 'enable') + 'After');
  assert.equal(configure(updated, 'disable'), 'Before\n\nAfter');
  assert.equal(configure(configure(null, 'enable') + 'Keep me', 'disable'), 'Keep me');
});

test('abort on partial, duplicated or hand-edited blocks', () => {
  const block = configure(null, 'enable');
  for (const broken of [block + block, block.slice(0, -10), block.replace(instructions, 'My edits'),
    configure('', 'enable').replace('begin append', 'begin new')]) {
    for (const action of ['enable', 'disable']) assert.throws(() => configure(broken, action), /review/i);
  }
});

test('CLI edits only the selected instruction file and removes its own newly created file', t => {
  const folder = mkdtempSync(join(stage, 'simplysay-'));
  const agents = join(folder, 'AGENTS.md');
  const claude = join(folder, 'CLAUDE.md');
  const gemini = join(folder, 'GEMINI.md');
  const copilot = join(folder, '.github', 'copilot-instructions.md');
  t.after(() => {
    for (const path of [agents, claude, gemini, copilot]) {
      try { unlinkSync(path); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    if (existsSync(dirname(copilot))) rmdirSync(dirname(copilot));
    rmdirSync(folder);
  });
  const existing = Buffer.from('Keep these project settings.\r\n');
  writeFileSync(agents, existing);
  const lock = agents + '.simplysay.tmp';
  writeFileSync(lock, 'busy');
  try {
    assert.throws(() => run('enable', agents), /inspect .*simplysay\.tmp/);
    assert.equal(readFileSync(lock, 'utf8'), 'busy');
    assert.deepEqual(readFileSync(agents), existing);
  } finally {
    unlinkSync(lock);
  }
  assert.throws(() => run('enable', join(folder, 'other.md')));
  assert.throws(() => run('enable', join(folder, 'copilot-instructions.md')));
  assert.throws(() => run('enable', agents, claude));
  assert.match(run('disable', copilot), /Unchanged/);
  assert.equal(existsSync(dirname(copilot)), false);
  for (const path of [agents, claude, gemini, copilot]) {
    run('enable', path);
    assert.ok(readFileSync(path, 'utf8').replace(/\r\n/g, '\n').includes(instructions));
    assert.match(run('enable', path), /Unchanged/);
    run('disable', path);
  }
  assert.deepEqual(readdirSync(folder).sort(), ['.github', 'AGENTS.md']);
  assert.deepEqual(readdirSync(dirname(copilot)), []);
  assert.deepEqual(readFileSync(agents), existing);
  const bad = Buffer.from([0xff, 0xfe, 0x41, 0x00]);
  writeFileSync(agents, bad);
  assert.throws(() => run('enable', agents), /UTF-8/);
  assert.deepEqual(readFileSync(agents), bad);
});

test('setup leaves linked instructions alone and preserves existing permissions', t => {
  const folder = mkdtempSync(join(stage, 'simplysay-'));
  const target = join(folder, 'AGENTS.md');
  const alias = join(folder, 'CLAUDE.md');
  t.after(() => {
    for (const file of [alias, target]) {
      try { unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    rmdirSync(folder);
  });
  writeFileSync(target, 'Keep', {mode: 0o640});
  const mode = statSync(target).mode;
  run('enable', target);
  assert.equal(statSync(target).mode, mode);
  run('disable', target);
  linkSync(target, alias);
  assert.throws(() => run('enable', alias), /hard links/);
  unlinkSync(alias);
  try { symlinkSync(target, alias); } catch (e) {
    if (e.code !== 'EPERM') throw e;
    t.diagnostic('Symlink creation unavailable');
    return;
  }
  assert.throws(() => run('enable', alias), /original instruction file/);
  assert.equal(readFileSync(target, 'utf8'), 'Keep');
});

test('portable install and removal use exact files and preserve local changes', t => {
  const project = mkdtempSync(join(stage, 'project with spaces-'));
  const root = join(project, '.agents', 'skills');
  const folder = join(root, 'simplysay');
  const file = join(folder, 'SKILL.md');
  const license = join(folder, 'LICENSE');
  const extra = join(folder, 'other.md');
  const source = readFileSync(join(stage, 'skills', 'simplysay', 'SKILL.md'));
  const licenseText = readFileSync(join(stage, 'LICENSE'));
  t.after(() => {
    for (const name of [extra, file, license]) if (existsSync(name)) unlinkSync(name);
    for (const dir of [folder, root, dirname(root), project]) if (existsSync(dir)) rmdirSync(dir);
  });
  assert.match(run('uninstall', root), /Unchanged/);
  assert.throws(() => run('install', root, '--replace', 'invalid'), /Usage/);
  assert.throws(() => run('install', root, '--replace', 'a'.repeat(64)), /No existing/);
  assert.equal(existsSync(root), false);
  assert.match(run('install', root), /Installed/);
  assert.match(run('install', root), /Unchanged/);
  assert.deepEqual(readdirSync(root), ['simplysay']);
  assert.deepEqual(readdirSync(folder).sort(), ['LICENSE', 'SKILL.md']);
  assert.deepEqual(readFileSync(file), source);
  assert.deepEqual(readFileSync(license), licenseText);
  // Copies installed before the license was added still upgrade and uninstall.
  unlinkSync(license);
  assert.match(run('install', root), /Installed/);
  assert.deepEqual(readFileSync(license), licenseText);
  unlinkSync(license);
  assert.match(run('uninstall', root), /Uninstalled/);
  run('install', root);
  writeFileSync(license, 'Edited');
  for (const action of ['install', 'uninstall']) assert.throws(() => run(action, root), /License file differs/);
  assert.equal(readFileSync(license, 'utf8'), 'Edited');
  assert.deepEqual(readFileSync(file), source);
  writeFileSync(license, licenseText);
  writeFileSync(extra, 'Private');
  assert.throws(() => run('uninstall', root), /unexpected files/);
  assert.equal(readFileSync(extra, 'utf8'), 'Private');
  unlinkSync(extra);
  const previous = 'An older or locally edited skill\r\n';
  const hash = createHash('sha256').update(previous).digest('hex');
  writeFileSync(file, previous);
  assert.throws(() => run('install', root), new RegExp('--replace ' + hash));
  assert.throws(() => run('uninstall', root), /differs/);
  assert.equal(readFileSync(file, 'utf8'), previous);
  writeFileSync(file, previous + 'Concurrent edit');
  assert.throws(() => run('install', root, '--replace', hash), /differs/);
  assert.equal(readFileSync(file, 'utf8'), previous + 'Concurrent edit');
  writeFileSync(file, previous);
  run('install', root, '--replace', hash);
  assert.deepEqual(readFileSync(file), source);
  assert.match(run('uninstall', root), /Uninstalled/);
  assert.deepEqual(readdirSync(root), []);
});

test('the installer refuses its own source and linked skill directories', t => {
  const root = join(stage, 'skills');
  for (const action of ['install', 'uninstall']) {
    assert.throws(() => run(action, root), /source skill/);
    assert.throws(() => run(action, join(root, 'simplysay')), /source skill/);
  }
  const target = mkdtempSync(join(stage, 'skills-'));
  const alias = join(target, 'simplysay');
  t.after(() => rmdirSync(target));
  try {
    symlinkSync(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    t.diagnostic('Symlink creation unavailable');
    return;
  }
  try {
    assert.throws(() => run('install', target), /real directory/);
    assert.throws(() => run('uninstall', target), /real directory/);
  } finally {
    unlinkSync(alias);
  }
});
