import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

// Run host setup in a temporary home, with no real host program or profile in reach.
function isolatedHome(t) {
  const home = mkdtempSync(join(stage, 'home with spaces-'));
  t.after(() => rmSync(home, { recursive: true }));
  const env = { HOME: home, USERPROFILE: home, PATH: join(home, 'bin') };
  for (const name of ['SystemRoot', 'ComSpec', 'PATHEXT']) if (process.env[name]) env[name] = process.env[name];
  return {
    home,
    env,
    path: (...parts) => join(home, ...parts),
    read: (...parts) => readFileSync(join(home, ...parts), 'utf8'),
    write(text, ...parts) {
      mkdirSync(dirname(join(home, ...parts)), { recursive: true });
      writeFileSync(join(home, ...parts), text);
    },
    files: () => readdirSync(home, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile()).map(entry => relative(home, join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort(),
    run: (...args) => spawnSync(process.execPath, [tool, ...args], { cwd: home, encoding: 'utf8', env }),
  };
}
const ownFiles = {
  grok: ['.grok/rules/simplysay.md'],
  cursor: ['.cursor/plugins/local/simplysay/.cursor-plugin/plugin.json', '.cursor/plugins/local/simplysay/rules/simplysay.mdc'],
  opencode: ['.config/opencode/plugins/simplysay.js'],
  copilot: ['.copilot/instructions/simplysay.instructions.md'],
  devin: ['.devin/rules/simplysay.md'],
  kiro: ['.kiro/steering/simplysay.md'],
  cline: ['.cline/rules/simplysay.md'],
};
const sharedFiles = { codex: '.codex/AGENTS.md', gemini: '.gemini/GEMINI.md', amp: '.config/amp/AGENTS.md' };
const fileHosts = [...Object.keys(ownFiles), ...Object.keys(sharedFiles)];
const resign = text => {
  const body = text.slice(0, text.lastIndexOf('\n', text.length - 2) + 1);
  return body + text.slice(body.length).replace(/[a-f0-9]{64}/, createHash('sha256').update(body).digest('hex'));
};

test('setup without names handles only the hosts it finds and lists where to paste', t => {
  const box = isolatedHome(t);
  const nothing = box.run('setup');
  assert.equal(nothing.status, 0, nothing.stderr);
  assert.equal(nothing.stdout.match(/^\w+: skipped, not found$/gm).length, 12);
  assert.match(nothing.stdout, /print" and paste[\s\S]*ChatGPT: /);
  assert.deepEqual(box.files(), []);
  mkdirSync(box.path('.codex'));
  mkdirSync(box.path('.gemini', 'antigravity'), { recursive: true });
  const found = box.run('setup');
  assert.match(found.stdout, /^codex: done$/m);
  assert.match(found.stdout, /^antigravity: done$/m);
  assert.match(found.stdout, /^grok: skipped/m);
  assert.deepEqual(box.files(), ['.codex/AGENTS.md', '.gemini/GEMINI.md']);
  // Without its command line program, Claude Code needs the user to add the plugin.
  mkdirSync(box.path('.claude'));
  assert.match(box.run('setup').stdout, /^claude: needs an action.*\/plugin install simplysay --marketplace Shilo\/SimplySay/m);
  assert.equal(box.run('remove').status, 0);
  assert.deepEqual(box.files(), []);
  const unknown = box.run('setup', 'grok', 'constructor');
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown host "constructor"/);
  assert.deepEqual(box.files(), []);
});

test('setup, repeated setup, update and removal work for every file route', async t => {
  const box = isolatedHome(t);
  assert.equal(box.run('setup', ...fileHosts).status, 0);
  const expected = [...Object.values(ownFiles).flat(), ...Object.values(sharedFiles)].sort();
  assert.deepEqual(box.files(), expected);
  const fresh = expected.map(file => box.read(file));
  const again = box.run('setup', ...fileHosts);
  assert.equal(again.stdout.match(/: done, already up to date$/gm).length, fileHosts.length);
  assert.deepEqual(expected.map(file => box.read(file)), fresh);

  for (const [index, file] of expected.entries()) {
    if (/\.(md|mdc)$/.test(file)) assert.ok(fresh[index].includes(instructions), file);
  }
  assert.ok(box.read(ownFiles.cursor[1]).startsWith('---\ndescription: Short, plain replies to people.\nalwaysApply: true\n---\n\n'));
  assert.ok(box.read(ownFiles.copilot[0]).startsWith('---\napplyTo: "**"\n---\n\n'));
  assert.ok(box.read(ownFiles.devin[0]).startsWith('---\ntrigger: always_on\n---\n\n'));
  assert.ok(box.read(ownFiles.kiro[0]).startsWith('---\ninclusion: always\n---\n\n'));
  const plugin = (await import(pathToFileURL(box.path(ownFiles.opencode[0])))).default;
  const event = { system: [] };
  await plugin.setup({ session: { hook: async (_name, add) => add(event) } });
  assert.deepEqual(event.system, [{ type: 'text', text: instructions }]);
  const output = { system: [] };
  await (await plugin.server())['experimental.chat.system.transform']({}, output);
  assert.deepEqual(output.system, [instructions]);

  // An older signed version, also with CRLF endings, is replaced.
  for (const [file] of Object.values(ownFiles).filter(files => files.length === 1)) {
    const older = resign(box.read(file).replace('SimplySay', 'OlderSay'));
    box.write(file.includes('kiro') ? older.replaceAll('\n', '\r\n') : older, file);
  }
  const updated = box.run('setup', ...fileHosts);
  assert.equal(updated.status, 0, updated.stdout);
  assert.deepEqual(expected.map(file => box.read(file)), fresh);
  assert.equal(box.run('remove', ...fileHosts).status, 0);
  assert.deepEqual(box.files(), []);
  assert.equal(existsSync(box.path('.cursor', 'plugins', 'local', 'simplysay')), false);
  assert.match(box.run('remove', 'grok').stdout, /nothing to remove/);
});

test('host setup keeps existing user text byte for byte', t => {
  const box = isolatedHome(t);
  const original = '﻿# 世界\r\nKeep me, no final newline';
  for (const file of Object.values(sharedFiles)) box.write(original, file);
  box.write('mine', '.grok/rules/mine.md');
  const before = box.files();
  box.run('setup', ...fileHosts);
  for (const file of Object.values(sharedFiles)) assert.ok(box.read(file).startsWith(original));
  // Gemini CLI and Antigravity share one file and must not get two copies.
  assert.match(box.run('setup', 'antigravity').stdout, /already up to date/);
  assert.equal(box.read('.gemini/GEMINI.md').match(/simplysay:begin/g).length, 1);
  box.run('remove', ...fileHosts);
  assert.deepEqual(box.files(), before);
  for (const file of Object.values(sharedFiles)) assert.equal(box.read(file), original);
});

test('host setup and removal refuse hand-edited text and carry on with other hosts', t => {
  const box = isolatedHome(t);
  box.run('setup', ...fileHosts);
  const edited = new Map();
  for (const file of [...Object.values(ownFiles).map(files => files.at(-1)), ...Object.values(sharedFiles)]) {
    if (file === sharedFiles.amp) continue;
    edited.set(file, box.read(file).replace('SimplySay', 'MySay'));
    box.write(edited.get(file), file);
  }
  for (const action of ['setup', 'remove']) {
    const result = box.run(action, ...fileHosts);
    assert.equal(result.status, 1);
    assert.equal(result.stdout.match(/: needs an action\. .*edited/gm).length, edited.size);
    assert.match(result.stdout, /^amp: done/m);
    for (const [file, text] of edited) assert.equal(box.read(file), text);
  }
  // A user's own file at the same path is never claimed.
  const other = isolatedHome(t);
  other.write('My own rule\n', ownFiles.grok[0]);
  assert.match(other.run('setup', 'grok').stdout, /needs an action/);
  assert.match(other.run('remove', 'grok').stdout, /needs an action/);
  assert.equal(other.read(ownFiles.grok[0]), 'My own rule\n');
});

test('Codex setup follows the active instruction file', t => {
  const box = isolatedHome(t);
  box.write('Base', '.codex/AGENTS.md');
  box.run('setup', 'codex');
  box.write('Override', '.codex/AGENTS.override.md');
  box.run('setup', 'codex');
  assert.equal(box.read('.codex/AGENTS.md'), 'Base');
  assert.ok(box.read('.codex/AGENTS.override.md').includes(instructions));
  // If only the SimplySay block is left, the override would hide the user's AGENTS.md.
  box.write(box.read('.codex/AGENTS.override.md').replace('Override', ''), '.codex/AGENTS.override.md');
  box.run('setup', 'codex');
  assert.ok(box.read('.codex/AGENTS.md').includes(instructions));
  assert.ok(!box.read('.codex/AGENTS.override.md').includes(instructions));
  box.write('Override', '.codex/AGENTS.override.md');
  box.run('setup', 'codex');
  box.run('remove', 'codex');
  assert.equal(box.read('.codex/AGENTS.md'), 'Base');
  assert.equal(box.read('.codex/AGENTS.override.md'), 'Override');
});

test('Codex checks both files before moving or removing a block', t => {
  const box = isolatedHome(t);
  const override = '.codex/AGENTS.override.md';
  box.write('Override', override);
  assert.equal(box.run('setup', 'codex').status, 0);
  const before = box.read(override);
  box.write('<!-- simplysay:begin broken -->', '.codex/AGENTS.md');
  for (const action of ['setup', 'remove']) {
    assert.equal(box.run(action, 'codex').status, 1);
    assert.equal(box.read(override), before);
  }
});

test('Cursor checks both plugin files before changing either', t => {
  const box = isolatedHome(t);
  const [manifest, rule] = ownFiles.cursor;
  box.write('My manifest', manifest);
  assert.equal(box.run('setup', 'cursor').status, 1);
  assert.equal(existsSync(box.path(rule)), false);
  unlinkSync(box.path(manifest));
  assert.equal(box.run('setup', 'cursor').status, 0);
  const before = box.read(rule);
  box.write('My edited manifest', manifest);
  assert.equal(box.run('remove', 'cursor').status, 1);
  assert.equal(box.read(rule), before);
  assert.equal(box.read(manifest), 'My edited manifest');
});

test('setup reports Gemini settings and extensions that need a choice', t => {
  const box = isolatedHome(t);
  box.write('{ "context": { "fileName": "NOTES.md" }, "unrelated": "GEMINI.md" }', '.gemini/settings.json');
  assert.match(box.run('setup', 'gemini').stdout, /needs an action\. Your settings replace GEMINI\.md/);
  box.write('{ "context": { "fileName": ["NOTES.md", "GEMINI.md"] } }', '.gemini/settings.json');
  assert.match(box.run('setup', 'gemini').stdout, /^gemini: done$/m);
  box.run('remove', 'gemini');
  mkdirSync(box.path('.gemini', 'extensions', 'simplysay'), { recursive: true });
  for (const host of ['gemini', 'antigravity']) {
    assert.match(box.run('setup', host).stdout, /SimplySay extension is installed/);
  }
  assert.equal(existsSync(box.path('.gemini', 'GEMINI.md')), false);
});

test('setup respects custom configuration folders', t => {
  const box = isolatedHome(t);
  const custom = { CODEX_HOME: 'codex', GEMINI_CLI_HOME: 'gemini', GROK_HOME: 'grok', XDG_CONFIG_HOME: 'xdg',
    COPILOT_HOME: 'copilot', CLINE_DIR: 'cline', CLAUDE_CONFIG_DIR: 'claude' };
  for (const [name, folder] of Object.entries(custom)) box.env[name] = box.path('custom', folder);
  mkdirSync(box.path('custom', 'claude'), { recursive: true });
  const result = box.run('setup');
  assert.match(result.stdout, /^claude: needs an action/m);
  assert.equal(box.run('setup', 'codex', 'gemini', 'grok', 'opencode', 'copilot', 'cline').status, 0);
  assert.deepEqual(box.files(), [
    'custom/cline/rules/simplysay.md', 'custom/codex/AGENTS.md', 'custom/copilot/instructions/simplysay.instructions.md',
    'custom/gemini/.gemini/GEMINI.md', 'custom/grok/rules/simplysay.md', 'custom/xdg/opencode/plugins/simplysay.js',
  ]);
  box.run('remove');
  assert.deepEqual(box.files(), []);
});

test('Claude Code setup and removal use only its plugin commands', t => {
  const box = isolatedHome(t);
  const windows = process.platform === 'win32';
  const fake = (list, code = 0) => {
    const script = windows
      ? `@echo off\r\necho %*>>"%USERPROFILE%\\calls"\r\nif "%3"=="list" echo ${list}\r\nif not ${code}==0 echo Offline 1>&2\r\nexit /b ${code}\r\n`
      : `#!/bin/sh\necho "$@" >>"$HOME/calls"\n[ "$3" = list ] && echo '${list}'\n[ ${code} = 0 ] || echo Offline >&2\nexit ${code}\n`;
    box.write(script, 'bin', windows ? 'claude.cmd' : 'claude');
    if (!windows) chmodSync(box.path('bin', 'claude'), 0o755);
    box.write('', 'calls');
  };
  const calls = () => box.read('calls').trim().split(/\s*\r?\n/);
  if (windows) {
    box.write('@echo off\r\nexit /b 42\r\n', 'claude.cmd');
    box.env.PATH = `"${box.env.PATH}"`;
  }
  fake('[]');
  assert.match(box.run('setup').stdout, /^claude: done$/m);
  assert.deepEqual(calls(), ['plugin marketplace list --json',
    'plugin install simplysay --marketplace Shilo/SimplySay --scope user']);
  fake('[{"name":"other"}]');
  assert.match(box.run('remove', 'claude').stdout, /nothing to remove/);
  assert.deepEqual(calls(), ['plugin marketplace list --json']);
  fake('[{"name":"simplysay","source":"directory"}]');
  for (const action of ['setup', 'remove']) {
    const conflict = box.run(action, 'claude');
    assert.equal(conflict.status, 1);
    assert.match(conflict.stdout, /different marketplace/);
  }
  assert.deepEqual(calls(), ['plugin marketplace list --json', 'plugin marketplace list --json']);
  const official = '[{"name":"simplysay","source":"github","repo":"Shilo/SimplySay"}]';
  fake(official);
  assert.match(box.run('setup', 'claude').stdout, /^claude: done$/m);
  assert.deepEqual(calls(), ['plugin marketplace list --json', 'plugin marketplace update simplysay',
    'plugin install simplysay@simplysay --scope user', 'plugin update simplysay@simplysay --scope user']);
  fake(official);
  assert.match(box.run('remove', 'claude').stdout, /^claude: done$/m);
  assert.equal(calls()[1], 'plugin marketplace remove simplysay --scope user');
  fake('[]', 1);
  const failed = box.run('setup', 'claude', 'grok');
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /^claude: needs an action.*failed\. Offline/m);
  assert.match(failed.stdout, /^grok: done$/m);
});

test('package, plugin and extension agree and load the skill file itself', t => {
  const json = file => JSON.parse(readFileSync(join(stage, file), 'utf8'));
  const [npm, plugin, extension] = ['package.json', '.claude-plugin/plugin.json', 'gemini-extension.json'].map(json);
  const [market] = json('.claude-plugin/marketplace.json').plugins;
  for (const item of [npm, plugin, extension, market]) assert.equal(item.name, 'simplysay');
  assert.match(npm.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual([plugin.version, extension.version], [npm.version, npm.version]);
  assert.equal(market.version, undefined, 'plugin.json holds the version');
  assert.deepEqual([npm.bin, npm.files, npm.dependencies], ['simplysay.mjs', ['skills'], undefined]);
  assert.ok(readFileSync(tool, 'utf8').startsWith('#!/usr/bin/env node\n'));
  assert.equal(extension.contextFileName, 'skills/simplysay/SKILL.md');
  const [{ matcher, hooks }] = plugin.hooks.SessionStart;
  assert.equal(matcher, 'startup|clear|compact');
  assert.equal(hooks[0].command, 'node');
  const box = isolatedHome(t);
  box.write(readFileSync(tool), 'simplysay.mjs');
  for (const file of ['SKILL.md', 'LICENSE']) {
    box.write(readFileSync(join(stage, 'skills', 'simplysay', file)), 'skills', 'simplysay', file);
  }
  const args = hooks[0].args.map(arg => arg.replace('${CLAUDE_PLUGIN_ROOT}', box.home));
  assert.deepEqual(args, [box.home + '/simplysay.mjs', 'print']);
  assert.equal(execFileSync(process.execPath, args, { encoding: 'utf8', env: box.env }).trim(), instructions);
});
