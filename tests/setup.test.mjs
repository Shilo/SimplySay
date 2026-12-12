import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { configure, instructions } from '../simplysay.mjs';

const tool = fileURLToPath(new URL('../simplysay.mjs', import.meta.url));
const run = (...args) => execFileSync(process.execPath, [tool, ...args], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
});

test('the portable package has one file and both delivery modes use its full body', () => {
  const folder = new URL('../skills/simplysay/', import.meta.url);
  assert.deepEqual(readdirSync(folder), ['SKILL.md']);
  const file = readFileSync(new URL('SKILL.md', folder), 'utf8').replace(/\r\n/g, '\n');
  assert.match(file, /^---\nname: simplysay\ndescription: [^\n]+\n---\n/);
  const body = file.slice(file.indexOf('\n---\n') + 5).trim();
  assert.ok(body.length > 0);
  assert.equal(run('print').trim(), body);
  assert.ok(configure(null, 'enable').includes(body));
});

test('when the project default is enabled, it matches the portable skill', () => {
  const path = new URL('../AGENTS.md', import.meta.url);
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  if (text.includes('<!-- simplysay:')) assert.equal(text, configure(text, 'enable'));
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
  const folder = mkdtempSync(join(tmpdir(), 'simplysay-'));
  const agents = join(folder, 'AGENTS.md');
  const claude = join(folder, 'CLAUDE.md');
  t.after(() => {
    for (const path of [agents, claude]) {
      try { unlinkSync(path); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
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
  assert.throws(() => run('enable', agents, claude));
  for (const path of [agents, claude]) {
    run('enable', path);
    assert.match(run('enable', path), /Unchanged/);
    run('disable', path);
  }
  assert.deepEqual(readdirSync(folder), ['AGENTS.md']);
  assert.deepEqual(readFileSync(agents), existing);
  const bad = Buffer.from([0xff, 0xfe, 0x41, 0x00]);
  writeFileSync(agents, bad);
  assert.throws(() => run('enable', agents), /UTF-8/);
  assert.deepEqual(readFileSync(agents), bad);
});

test('setup leaves linked instructions alone and preserves existing permissions', t => {
  const folder = mkdtempSync(join(tmpdir(), 'simplysay-'));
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
