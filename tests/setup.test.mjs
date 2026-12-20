import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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
  for (const broken of [block + block, block.slice(0, -10)]) assert.throws(() => configure(broken, 'discard'), /review/i);
  assert.equal(configure('Before\n\n' + block.replace(instructions, 'My edits') + 'After', 'discard'), 'Before\n\nAfter');
  assert.equal(configure('Before\n\n' + block.replace(instructions + '\n', '') + 'After', 'discard'), 'Before\n\nAfter');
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
    assert.throws(() => run('enable', agents), /simplysay\.tmp exists\)\. Retry in a minute/);
    assert.equal(readFileSync(lock, 'utf8'), 'busy');
    assert.deepEqual(readFileSync(agents), existing);
    // A staging file older than a minute was left by a run that stopped, so enable removes it.
    const old = new Date(Date.now() - 5 * 60 * 1000);
    utimesSync(lock, old, old);
    run('enable', agents);
    assert.equal(existsSync(lock), false);
    run('disable', agents);
  } finally {
    if (existsSync(lock)) unlinkSync(lock);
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
    // Node 18.17 skips deeper folders if withFileTypes is also set.
    files: () => readdirSync(home, { recursive: true }).filter(name => statSync(join(home, name)).isFile())
      .map(name => name.replaceAll('\\', '/')).sort(),
    run: (...args) => spawnSync(process.execPath, [tool, ...args], { cwd: home, encoding: 'utf8', env }),
  };
}
const ownFiles = {
  grok: ['.grok/rules/simplysay.md'],
  cursor: ['.cursor/plugins/local/simplysay/.cursor-plugin/plugin.json', '.cursor/plugins/local/simplysay/rules/simplysay.mdc'],
  opencode: ['.config/opencode/opencode.json', '.config/opencode/simplysay.md'],
  copilot: ['.copilot/instructions/simplysay.instructions.md'],
  devin: ['.devin/rules/simplysay.md'],
  kiro: ['.kiro/steering/simplysay.md'],
  cline: ['.cline/rules/simplysay.md'],
};
const skillsAt = root => [...['LICENSE', 'SKILL.md', 'agents/openai.yaml'].map(file => `${root}/expand/${file}`),
  ...['LICENSE', 'SKILL.md', 'agents/openai.yaml'].map(file => `${root}/shorter/${file}`),
  ...['LICENSE', 'SKILL.md', 'agents/openai.yaml', 'stats.mjs'].map(file => `${root}/simplysay-stats/${file}`)];
const skillRoots = { shared: '.agents/skills', cline: '.cline/skills' };
const receiptFile = '.config/simplysay/setup.json';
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
  assert.deepEqual(box.files(), [...skillsAt(skillRoots.shared), '.codex/AGENTS.md', receiptFile, '.gemini/GEMINI.md']);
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
  const expected = [...Object.values(ownFiles).flat(), ...Object.values(sharedFiles), ...Object.values(skillRoots).flatMap(skillsAt), receiptFile].sort();
  assert.deepEqual(box.files(), expected);
  const fresh = expected.map(file => box.read(file));
  const again = box.run('setup', ...fileHosts);
  assert.equal(again.stdout.match(/: done, already up to date$/gm).length, fileHosts.length);
  assert.deepEqual(expected.map(file => box.read(file)), fresh);

  for (const [index, file] of expected.entries()) {
    if (/\.(md|mdc)$/.test(file) && !file.includes("skills/")) assert.ok(fresh[index].includes(instructions), file);
  }
  assert.ok(box.read(ownFiles.cursor[1]).startsWith('---\ndescription: Short, plain replies to people.\nalwaysApply: true\n---\n\n'));
  assert.ok(box.read(ownFiles.copilot[0]).startsWith('---\napplyTo: "**"\n---\n\n'));
  assert.ok(box.read(ownFiles.devin[0]).startsWith('---\ntrigger: always_on\n---\n\n'));
  assert.ok(box.read(ownFiles.kiro[0]).startsWith('---\ninclusion: always\n---\n\n'));
  assert.deepEqual(JSON.parse(box.read(ownFiles.opencode[0])).instructions, [box.path(ownFiles.opencode[1]).replaceAll('\\', '/')]);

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
  // Setup listed every folder it made, so remove leaves no empty folders behind.
  assert.deepEqual(readdirSync(box.home), []);
  assert.match(box.run('remove', 'grok').stdout, /nothing to remove/);
});

test('on-demand skills are signed, upgrade, skip edited or foreign copies, and remove cleanly', t => {
  const box = isolatedHome(t);
  // One text for every host: the copy is the package file plus its signature.
  const shorter = readFileSync(join(stage, 'skills', 'shorter', 'SKILL.md'), 'utf8').replace(/\r\n/g, "\n");
  assert.ok(!shorter.includes('$ARGUMENTS'));
  box.write('# Another skill\n', '.agents/skills/other/SKILL.md');
  box.write('mine\n', '.claude/skills/shorter/SKILL.md');
  box.write('mine\n', '.config/opencode/command/shorter.md');
  assert.equal(box.run('setup', 'codex', 'cline').status, 0);
  const [, expand, policy, license, skillFile, yaml] = skillsAt(skillRoots.shared);
  const source = readFileSync(join(stage, 'skills', 'expand', 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(box.read(expand).startsWith(source));
  assert.equal(box.read(expand), box.read('.cline/skills/expand/SKILL.md'));
  assert.match(box.read(expand), /name: expand\ndescription: .*\ndisable-model-invocation: true/);
  assert.match(box.read(policy), /allow_implicit_invocation: false/);
  assert.ok(box.read(skillFile).startsWith(shorter));
  assert.match(box.read(skillFile), /\n<!-- simplysay:[a-f0-9]{64} -->\n$/);
  assert.match(box.read(yaml), /^policy:\n  allow_implicit_invocation: false\n# simplysay:[a-f0-9]{64}\n$/);
  assert.equal(box.read(license).replace(/\r\n/g, '\n'), readFileSync(join(stage, 'skills', 'shorter', 'LICENSE'), 'utf8').replace(/\r\n/g, '\n'));
  // The stats copy names its own script by absolute path, which runs from there, also with spaces in the path.
  const stats = box.read('.agents/skills/simplysay-stats/SKILL.md');
  const script = stats.match(/^node ["'](.+)["'] --format md$/m)[1];
  assert.equal(script, box.path('.agents', 'skills', 'simplysay-stats', 'stats.mjs'));
  assert.ok(!/!`|CLAUDE_SKILL_DIR|allowed-tools/.test(stats));
  if (process.platform !== 'win32') assert.match(stats, /^node '.+' --format md$/m);
  const ran = spawnSync(process.execPath, [script, '--format', 'md'], { cwd: box.home, encoding: 'utf8', env: box.env });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /No chat history found/);
  // Setup never writes Claude Code's skills folder; the plugin carries the skill there.
  assert.equal(box.read('.claude/skills/shorter/SKILL.md'), 'mine\n');
  const status = box.run('status', 'codex', 'cline');
  assert.match(status.stdout, /Skills \/shorter, \/expand, \/simplysay-stats in .*\.agents.skills .*: ready/);
  assert.match(status.stdout, /Other "shorter" copies.*\.claude.skills.shorter.*opencode.command.shorter\.md/);
  // An older signed version, and a signed file it no longer ships, are replaced.
  box.write(resign(box.read(skillFile).replace('much shorter', 'shorter')), skillFile);
  box.write(resign('old helper\n// simplysay:' + '0'.repeat(64) + '\n'), '.agents/skills/shorter/old.mjs');
  assert.match(box.run('status', 'codex').stdout, /different version/);
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.ok(box.read(skillFile).startsWith(shorter));
  assert.equal(existsSync(box.path('.agents/skills/shorter/old.mjs')), false);
  // An edited copy stops only that folder. The other folder still updates and removes.
  const edited = box.read(skillFile) + 'My note\n';
  box.write(edited, skillFile);
  const blocked = box.run('setup', 'codex', 'cline');
  assert.equal(blocked.status, 1);
  assert.match(blocked.stdout, /\.agents.skills .*skipped\. .*SKILL\.md was not written by SimplySay, or was edited/);
  assert.match(blocked.stdout, /\.cline.skills .*: already up to date/);
  assert.match(box.run('status', 'codex').stdout, /needs an action\. .*was edited/);
  const removed = box.run('remove');
  assert.equal(removed.status, 1);
  assert.equal(box.read(skillFile), edited);
  assert.equal(existsSync(box.path('.cline')), false);
  // After the person deletes the edited file, remove takes the rest and the empty folders.
  unlinkSync(box.path(skillFile));
  assert.equal(box.run('remove').status, 0);
  assert.deepEqual(box.files(), ['.agents/skills/other/SKILL.md', '.claude/skills/shorter/SKILL.md', '.config/opencode/command/shorter.md']);
  // A same-name skill the person wrote is never claimed or removed.
  const other = isolatedHome(t);
  other.write('# My shorter\n', '.agents/skills/shorter/SKILL.md');
  assert.equal(other.run('setup', 'codex').status, 1);
  other.run('remove');
  assert.deepEqual(other.files(), ['.agents/skills/shorter/SKILL.md']);
  assert.equal(other.read('.agents/skills/shorter/SKILL.md'), '# My shorter\n');
});

test('remove takes only what the receipt lists and leaves folders and files the person had', t => {
  const box = isolatedHome(t);
  mkdirSync(box.path('.agents'));
  mkdirSync(box.path('.codex'));
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.ok(existsSync(box.path(receiptFile)));
  assert.equal(box.run('remove').status, 0);
  assert.deepEqual(box.files(), []);
  assert.deepEqual(readdirSync(box.home).sort(), ['.agents', '.codex']);
  assert.deepEqual(readdirSync(box.path('.agents')), []);
  // A LICENSE with the same bytes, in a folder setup did not write, belongs to the person.
  const license = readFileSync(join(stage, 'skills', 'shorter', 'LICENSE'));
  box.write(license, '.agents/skills/shorter/LICENSE');
  const setup = box.run('setup', 'codex');
  assert.equal(setup.status, 1);
  assert.match(setup.stdout, /LICENSE was not written by SimplySay/);
  box.run('remove');
  assert.deepEqual(box.files(), ['.agents/skills/shorter/LICENSE']);
  assert.deepEqual(readFileSync(box.path('.agents/skills/shorter/LICENSE')), license);
  rmSync(box.path('.agents/skills'), { recursive: true });
  // A receipt that is not valid is saved aside. It proves nothing, so the run goes on with a new one.
  for (const bad of ['{', '{"version":2,"files":[],"dirs":[],"users":null,"claude":{}}', '']) {
    box.write(bad, receiptFile);
    assert.match(box.run('status', 'codex').stdout, /not a valid SimplySay receipt\. The next setup or remove saves it aside/);
    const fixed = box.run('setup', 'codex');
    assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
    assert.match(fixed.stdout, /not a valid SimplySay receipt\. Saved it as .*setup\.json\.simplysay-backup/);
    assert.ok(box.read('.codex', 'AGENTS.md').includes(instructions));
    assert.equal(box.run('remove').status, 0);
    rmSync(box.path('.config'), { recursive: true });
  }
  // One setup or remove at a time. A lock from a run that is still going stops the next run.
  box.write(JSON.stringify({ pid: process.pid, started: Date.now() }), '.config/simplysay/setup.lock');
  const busy = box.run('setup', 'codex');
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /Another setup or remove is running/);
  // A lock from a process that is gone, or one too old to be a real run, is taken over.
  for (const stale of [{ pid: 2 ** 22 + 7, started: Date.now() }, { pid: process.pid, started: Date.now() - 60 * 60 * 1000 }, 'not json']) {
    box.write(typeof stale === 'string' ? stale : JSON.stringify(stale), '.config/simplysay/setup.lock');
    if (typeof stale === 'string') utimesSync(box.path('.config/simplysay/setup.lock'), new Date(0), new Date(0));
    const taken = box.run('setup', 'codex');
    assert.equal(taken.status, 0, taken.stderr);
    assert.match(taken.stdout, /Removed the lock left by a setup or remove that stopped/);
    assert.equal(existsSync(box.path('.config/simplysay/setup.lock')), false);
    box.run('remove');
  }
  // A file setup wrote under an earlier CODEX_HOME is still removed.
  box.env.CODEX_HOME = box.path('codex one');
  mkdirSync(box.env.CODEX_HOME);
  assert.equal(box.run('setup', 'codex').status, 0);
  box.env.CODEX_HOME = box.path('codex two');
  const moved = box.run('remove', 'codex');
  assert.equal(moved.status, 0, moved.stdout + moved.stderr);
  assert.match(moved.stdout, /codex: also removed .*codex one.AGENTS\.md, from an earlier folder setting/);
  assert.deepEqual(readdirSync(box.path('codex one')), []);
  delete box.env.CODEX_HOME;
});

test('OpenCode gets an "instructions" entry, edited as text, and falls back to the plugin when the config is unclear', async t => {
  const box = isolatedHome(t);
  const config = '.config/opencode/opencode.jsonc';
  const entry = JSON.stringify(box.path('.config/opencode/simplysay.md').replaceAll('\\', '/'));
  // Comments, trailing commas, CRLF and a byte order mark all stay exactly as they were.
  const fixtures = [
    '// My config\n{\n    "$schema": "https://opencode.ai/config.json", // schema\n    /* "instructions": ["no"] */\n    "mcp": {\n        "x": { "type": "remote", "url": "https://a/b", }, // trailing\n    },\n}\n',
    '{ "instructions": ["a.md", /* mine */ "b.md",], }',
    '{\r\n\t"instructions": [],\r\n}\r\n',
    '\uFEFF{}',
    '{"theme":"dark"}',
  ];
  for (const fixture of fixtures) {
    box.write(fixture, config);
    const setup = box.run('setup', 'opencode');
    assert.equal(setup.status, 0, setup.stdout);
    assert.match(setup.stdout, /^opencode: done\. Restart OpenCode to load it\.$/m);
    assert.ok(box.read(config).includes(entry), box.read(config));
    assert.match(box.run('status', 'opencode').stdout, /^opencode: active in .*simplysay\.md/m);
    assert.match(box.run('setup', 'opencode').stdout, /already up to date/);
    assert.equal(box.run('remove', 'opencode').status, 0);
    assert.equal(box.read(config), fixture);
    assert.deepEqual(box.files(), [config]);
  }
  assert.ok(box.read(config).length);
  // A new entry goes first in an existing list, and a new member goes first in the object.
  box.write('{\n  "theme": "dark",\n  "instructions": ["a.md"]\n}\n', config);
  box.run('setup', 'opencode');
  assert.equal(box.read(config), `{\n  "theme": "dark",\n  "instructions": [${entry}, "a.md"]\n}\n`);
  box.run('remove', 'opencode');
  rmSync(box.path('.config'), { recursive: true });
  // With no config, setup makes opencode.json, and remove deletes it again.
  box.run('setup', 'opencode');
  assert.equal(box.read('.config/opencode/opencode.json'), `{\n  "instructions": [${entry}]\n}\n`);
  box.run('remove', 'opencode');
  assert.deepEqual(readdirSync(box.home), []);
  // Both files, or a layout setup cannot read: the plugin stays, and the configs are not touched.
  for (const files of [{ 'opencode.json': '{}', 'opencode.jsonc': '{}' }, { 'opencode.json': '["not an object"]' }, { 'opencode.json': '{"instructions": "one.md"}' }]) {
    for (const [name, text] of Object.entries(files)) box.write(text, '.config/opencode', name);
    const setup = box.run('setup', 'opencode');
    assert.equal(setup.status, 0, setup.stdout);
    assert.match(setup.stdout, /so SimplySay stays an OpenCode plugin/);
    for (const [name, text] of Object.entries(files)) assert.equal(box.read('.config/opencode', name), text);
    assert.match(box.run('status', 'opencode').stdout, /^opencode: active in .*plugins.simplysay\.js/m);
    const plugin = (await import(pathToFileURL(box.path('.config/opencode/plugins/simplysay.js')) + '?' + Math.random())).default;
    const event = { system: [] };
    await plugin.setup({ session: { hook: async (_name, add) => add(event) } });
    assert.deepEqual(event.system, [{ type: 'text', text: instructions }]);
    const output = { system: [] };
    await (await plugin.server())['experimental.chat.system.transform']({}, output);
    assert.deepEqual(output.system, [instructions]);
    // Once the config is clear, setup moves from the plugin to "instructions".
    if (files['opencode.jsonc']) {
      unlinkSync(box.path('.config/opencode/opencode.jsonc'));
      box.run('setup', 'opencode');
      assert.equal(existsSync(box.path('.config/opencode/plugins/simplysay.js')), false);
      assert.ok(box.read('.config/opencode/opencode.json').includes(entry));
    }
    assert.equal(box.run('remove', 'opencode').status, 0);
    rmSync(box.path('.config'), { recursive: true });
    assert.deepEqual(readdirSync(box.home), []);
  }
});

test('the receipt keeps when setup turned SimplySay on and off for each host', t => {
  const box = isolatedHome(t);
  const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/;
  const installs = () => JSON.parse(box.read(receiptFile)).installs;
  assert.equal(box.run('setup', 'codex', 'copilot').status, 0);
  const [first] = installs().codex;
  assert.match(first.enabled, iso);
  assert.equal(first.removed, null);
  // A later setup keeps the first time.
  box.run('setup', 'codex');
  assert.deepEqual(installs().codex, [first]);
  box.run('remove', 'codex');
  assert.equal(installs().codex[0].enabled, first.enabled);
  assert.match(installs().codex[0].removed, iso);
  assert.equal(installs().copilot[0].removed, null);
  box.run('setup', 'codex');
  assert.equal(installs().codex.length, 2);
  assert.equal(installs().codex[1].removed, null);
  // The first setup found nothing for these hosts, so their first period is fresh. A second period never is.
  assert.equal(first.fresh, true);
  assert.equal(installs().codex[1].fresh, undefined);
  // Hosts that setup skipped or could not set up get no time.
  assert.equal(installs().grok, undefined);
  // When nothing is left, remove deletes the receipt with its history.
  box.run('remove');
  assert.deepEqual(readdirSync(box.home), []);
});

test('a first install period is fresh only if setup found no SimplySay for that host', t => {
  const box = isolatedHome(t);
  const installs = () => JSON.parse(box.read(receiptFile)).installs;
  // Upgrade: SimplySay was there from a version before 0.2.11, which kept no receipt.
  box.run('setup', 'codex', 'grok');
  rmSync(box.path(receiptFile));
  box.run('setup', 'codex', 'grok');
  assert.equal(installs().codex[0].fresh, undefined);
  assert.equal(installs().grok[0].fresh, undefined);
  box.run('remove');
  // A block the person added by hand.
  box.write(configure(null, 'enable'), '.codex/AGENTS.md');
  box.run('setup', 'codex', 'copilot');
  assert.equal(installs().codex[0].fresh, undefined);
  assert.equal(installs().copilot[0].fresh, true);
  box.run('remove');
  // Gemini CLI writes the shared GEMINI.md first. Antigravity had no SimplySay at the start of the run, so it is fresh too.
  box.write('', '.gemini/GEMINI.md');
  box.run('setup', 'gemini', 'antigravity');
  assert.equal(installs().gemini[0].fresh, true);
  assert.equal(installs().antigravity[0].fresh, true);
});

test('the shared skills folder stays until the last host that uses it is removed', t => {
  const box = isolatedHome(t);
  assert.equal(box.run('setup', 'codex', 'copilot').status, 0);
  const kept = box.run('remove', 'codex');
  assert.equal(kept.status, 0);
  assert.match(kept.stdout, /\.agents.skills .*: kept, because these hosts still use it: copilot\./);
  assert.ok(existsSync(box.path('.agents/skills/shorter/SKILL.md')));
  assert.equal(existsSync(box.path('.codex', 'AGENTS.md')), false);
  assert.equal(box.run('remove', 'copilot').status, 0);
  assert.deepEqual(readdirSync(box.home), []);
});

test('Gemini CLI and Antigravity share one file, which stays until both are removed', t => {
  const box = isolatedHome(t);
  assert.equal(box.run('setup', 'gemini', 'antigravity').status, 0);
  const kept = box.run('remove', 'gemini');
  assert.match(kept.stdout, /^gemini: done\. Kept .*GEMINI\.md, because these hosts still use it: antigravity\. gemini still loads SimplySay from it until they are removed too\.$/m);
  assert.match(box.run('status', 'antigravity').stdout, /^antigravity: active/m);
  // Gemini CLI still reads the kept file, so its install period stays open until the file goes.
  const installs = () => JSON.parse(box.read(receiptFile)).installs;
  assert.equal(installs().gemini[0].removed, null);
  // Setting Gemini up again while the file is kept keeps the same period.
  box.run('setup', 'gemini');
  box.run('remove', 'gemini');
  assert.equal(installs().gemini.length, 1);
  assert.equal(installs().gemini[0].removed, null);
  // Copilot keeps the receipt after the shared file goes, so both closed periods can be read.
  box.run('setup', 'copilot');
  assert.equal(box.run('remove', 'antigravity').status, 0);
  assert.match(installs().gemini[0].removed, /^\d{4}-/);
  assert.match(installs().antigravity[0].removed, /^\d{4}-/);
  box.run('remove');
  // Gemini CLI moves to a new home and is set up there. Removing Antigravity then keeps Gemini's period open.
  assert.equal(box.run('setup', 'gemini', 'antigravity', 'copilot').status, 0);
  box.run('remove', 'gemini');
  box.env.GEMINI_CLI_HOME = box.path('gemini two');
  box.run('setup', 'gemini');
  delete box.env.GEMINI_CLI_HOME;
  box.run('remove', 'antigravity');
  assert.equal(installs().gemini.at(-1).removed, null);
  assert.ok(box.read('gemini two/.gemini/GEMINI.md').includes(instructions));
  box.env.GEMINI_CLI_HOME = box.path('gemini two');
  box.run('remove');
  delete box.env.GEMINI_CLI_HOME;
  assert.deepEqual(readdirSync(box.home), []);
  assert.deepEqual(readdirSync(box.home), []);
});

test('legacy cleanup keeps a LICENSE it cannot prove it wrote, and removes the folders it empties', t => {
  const box = isolatedHome(t);
  // A copy from version 0.2.3, with no receipt: signed files and an exact LICENSE.
  assert.equal(box.run('setup', 'codex').status, 0);
  rmSync(box.path('.agents/skills/expand'), { recursive: true }); // Added after 0.2.3.
  mkdirSync(box.path('.cursor/skills'), { recursive: true });
  for (const name of ['shorter', 'simplysay-stats']) {
    renameSync(box.path('.agents/skills', name), box.path('.cursor/skills', name));
  }
  rmSync(box.path(receiptFile));
  const removed = box.run('remove');
  assert.equal(removed.status, 0, removed.stdout);
  assert.match(removed.stdout, /Kept .*shorter.LICENSE, because setup cannot tell whether it wrote it/);
  assert.deepEqual(box.files(), ['.cursor/skills/shorter/LICENSE', '.cursor/skills/simplysay-stats/LICENSE']);
  assert.deepEqual(readdirSync(box.path('.cursor/skills/shorter')), ['LICENSE']);
});

test('ownership needs evidence: same-text files stay, and setup records each change before it makes it', t => {
  const box = isolatedHome(t);
  // A plugin.json with the same text, which setup did not write, stays.
  const json = '{ "name": "simplysay", "description": "Short, plain replies to people." }\n';
  box.write(json, '.cursor/plugins/local/simplysay/.cursor-plugin/plugin.json');
  const removed = box.run('remove', 'cursor');
  assert.equal(removed.status, 0);
  assert.match(removed.stdout, /Kept .*plugin\.json, because setup cannot tell whether it wrote it/);
  assert.equal(box.read('.cursor/plugins/local/simplysay/.cursor-plugin/plugin.json'), json);
  box.run('setup', 'cursor');
  box.run('remove', 'cursor');
  assert.equal(box.read('.cursor/plugins/local/simplysay/.cursor-plugin/plugin.json'), json);
  rmSync(box.path('.cursor'), { recursive: true });
  // A staging file left by a run that stopped is cleaned up inside the lock.
  box.write('busy', '.codex/AGENTS.md.simplysay.tmp');
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.equal(existsSync(box.path('.codex/AGENTS.md.simplysay.tmp')), false);
  box.run('remove');
  rmSync(box.path('.codex'), { recursive: true });
  // If the receipt cannot be written, setup changes nothing.
  for (const name of ['setup.json.simplysay.tmp', 'setup.json.simplysay-2.tmp']) box.write('mine', '.config/simplysay', name, 'file');
  mkdirSync(box.path('.codex'));
  assert.equal(box.run('setup', 'codex').status, 1);
  assert.deepEqual(box.files(), ['.config/simplysay/setup.json.simplysay-2.tmp/file', '.config/simplysay/setup.json.simplysay.tmp/file']);
  assert.deepEqual(readdirSync(box.path('.codex')), []);
  rmSync(box.path('.config'), { recursive: true });
  // Status names a stale lock and files that are not on setup's list.
  assert.equal(box.run('setup', 'codex').status, 0);
  rmSync(box.path(receiptFile));
  box.write(JSON.stringify({ pid: 2 ** 22 + 7 }), '.config/simplysay/setup.lock');
  const status = box.run('status', 'codex');
  assert.match(status.stdout, /stopped and left .*setup\.lock\. The next setup or remove removes it/);
  assert.match(status.stdout, /Not on setup's list, maybe from an older version: .*\.agents.skills.shorter.SKILL\.md.*\.codex.AGENTS\.md/);
  // The next setup takes over the lock and adds those files to its list.
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.doesNotMatch(box.run('status', 'codex').stdout, /Not on setup's list|setup\.lock/);
});

test('a folder in the way of a staging file is removed if empty, and kept and named if not', t => {
  const box = isolatedHome(t);
  mkdirSync(box.path('.codex/AGENTS.md.simplysay.tmp'), { recursive: true });
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.equal(existsSync(box.path('.codex/AGENTS.md.simplysay.tmp')), false);
  box.write('mine', '.codex', 'AGENTS.md.simplysay.tmp', 'file');
  const kept = box.run('remove', 'codex');
  assert.equal(kept.status, 0, kept.stdout);
  assert.match(kept.stdout, /Kept the folder .*AGENTS\.md\.simplysay\.tmp, because it has files in it/);
  assert.equal(existsSync(box.path('.codex/AGENTS.md')), false);
  assert.equal(box.read('.codex/AGENTS.md.simplysay.tmp/file'), 'mine');
});

test('a run that stopped leaves staging files and second links, which the next run cleans up', t => {
  const box = isolatedHome(t);
  mkdirSync(box.path('.codex'));
  assert.equal(box.run('setup', 'codex').status, 0);
  // A staging file in a skills folder, and a second link to the receipt and to AGENTS.md.
  box.write('partial', '.agents/skills/shorter/SKILL.md.simplysay.tmp');
  for (const file of [receiptFile, '.codex/AGENTS.md']) linkSync(box.path(file), box.path(file + '.simplysay.tmp'));
  assert.match(box.run('status', 'codex').stderr, /without hard links: .*setup\.json/);
  assert.equal(box.run('setup', 'codex').status, 0);
  assert.equal(box.run('status', 'codex').status, 0);
  assert.equal(box.run('remove').status, 0);
  assert.deepEqual(readdirSync(box.home), ['.codex']);
});

test('receipts from versions 0.2.5 and 0.2.6 still work', t => {
  const box = isolatedHome(t);
  // 0.2.6 wrote no "done" mark. Those files were all written by setup.
  assert.equal(box.run('setup', 'codex', 'cline').status, 0);
  const current = JSON.parse(box.read(receiptFile));
  box.write(JSON.stringify({ ...current, files: current.files.map(({ path, hosts }) => ({ path, hosts })) }), receiptFile);
  assert.equal(box.run('status', 'codex', 'cline').status, 0);
  const removed = box.run('remove');
  assert.equal(removed.status, 0, removed.stdout);
  assert.deepEqual(readdirSync(box.home), []);
  // 0.2.5 listed plain paths. Its Cline LICENSE goes with its skill, and its folders stay and are named.
  assert.equal(box.run('setup', 'cline').status, 0);
  const next = JSON.parse(box.read(receiptFile));
  box.write(JSON.stringify({ files: next.files.map(item => item.path), dirs: next.dirs.map(item => item.path), users: next.users, claude: false }), receiptFile);
  assert.match(box.run('status', 'cline').stdout, /Setup cannot prove it made these folders/);
  const old = box.run('remove');
  assert.equal(old.status, 0, old.stdout);
  assert.doesNotMatch(old.stdout, /edited/);
  assert.match(old.stdout, /Kept \d+ folders, because setup cannot prove it made them\. .*: .*\.cline$/m);
  assert.deepEqual(box.files(), []);
  // A Claude Code profile that CLAUDE_CONFIG_DIR no longer points to is named, not forgotten.
  box.write(JSON.stringify({ version: 2, files: [], dirs: [], users: {}, claude: { [box.path('old profile')]: { marketplace: true, plugin: true } } }), receiptFile);
  assert.match(box.run('status', 'codex').stdout, /Setup added the SimplySay plugin in the Claude Code profile .*old profile/);
  assert.match(box.run('remove', 'codex').stdout, /set CLAUDE_CONFIG_DIR to that folder and run "remove claude"/);
  assert.ok(existsSync(box.path(receiptFile)));
});

test('remove uses the paths setup recorded, also after a folder setting changes', t => {
  const box = isolatedHome(t);
  // Gemini CLI moves to another home. Antigravity still uses the old file, so it keeps its block.
  assert.equal(box.run('setup', 'gemini', 'antigravity').status, 0);
  box.env.GEMINI_CLI_HOME = box.path('gemini two');
  const gemini = box.run('remove', 'gemini');
  assert.match(gemini.stdout, /gemini: kept .*GEMINI\.md, because these hosts still use it: antigravity\./);
  delete box.env.GEMINI_CLI_HOME;
  assert.match(box.run('status', 'antigravity').stdout, /^antigravity: active/m);
  box.run('remove');
  assert.deepEqual(readdirSync(box.home), []);
  // Cline moves. Its rule and its skills copy in the old folder still go.
  assert.equal(box.run('setup', 'cline').status, 0);
  box.env.CLINE_DIR = box.path('cline two');
  assert.equal(box.run('remove', 'cline').status, 0);
  delete box.env.CLINE_DIR;
  assert.deepEqual(readdirSync(box.home), []);
  // A 0.2.5 receipt after a CODEX_HOME change: the block goes, and the folders it cannot prove are listed.
  box.env.CODEX_HOME = box.path('codex one');
  mkdirSync(box.env.CODEX_HOME);
  assert.equal(box.run('setup', 'codex').status, 0);
  const current = JSON.parse(box.read(receiptFile));
  box.write(JSON.stringify({ files: current.files.map(item => item.path), dirs: current.dirs.map(item => item.path),
    users: current.users, claude: false }), receiptFile);
  box.env.CODEX_HOME = box.path('codex two');
  const old = box.run('remove');
  assert.equal(old.status, 0, old.stdout);
  assert.match(old.stdout, /Kept \d+ folders, because setup cannot prove it made them\. .*\.agents/);
  assert.deepEqual(box.files(), []);
  delete box.env.CODEX_HOME;
});

test('setup refuses to write through a link or junction', t => {
  const box = isolatedHome(t);
  mkdirSync(box.path('real'));
  mkdirSync(box.path('.codex'));
  try {
    symlinkSync(box.path('real'), box.path('.agents'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    t.diagnostic('Symlink creation unavailable');
    return;
  }
  const setup = box.run('setup', 'codex');
  assert.equal(setup.status, 1);
  assert.match(setup.stdout, /\.agents is a link or junction/);
  assert.deepEqual(readdirSync(box.path('real')), []);
  assert.equal(box.run('remove').status, 0);
  unlinkSync(box.path('.agents'));
  assert.deepEqual(readdirSync(box.home).sort(), ['.codex', 'real']);
  // A host folder set by its own setting may not be a link either.
  symlinkSync(box.path('real'), box.path('linked codex'), process.platform === 'win32' ? 'junction' : 'dir');
  box.env.CODEX_HOME = box.path('linked codex');
  const linked = box.run('setup', 'codex');
  assert.equal(linked.status, 1);
  assert.match(linked.stdout, /linked codex is a link or junction/);
  assert.deepEqual(readdirSync(box.path('real')), []);
  delete box.env.CODEX_HOME;
  unlinkSync(box.path('linked codex'));
  // A folder setup made, then replaced by a link, or deleted and made again by the person, is not removed.
  rmSync(box.path('.codex'), { recursive: true });
  assert.equal(box.run('setup', 'codex', 'cline').status, 0);
  rmSync(box.path('.codex'), { recursive: true });
  mkdirSync(box.path('.codex'));
  rmSync(box.path('.cline'), { recursive: true });
  mkdirSync(box.path('real', 'rules'));
  symlinkSync(box.path('real'), box.path('.cline'), process.platform === 'win32' ? 'junction' : 'dir');
  box.run('remove');
  assert.ok(existsSync(box.path('.codex')));
  assert.deepEqual(readdirSync(box.path('real')), ['rules']);
  unlinkSync(box.path('.cline'));
});

test('a remove that stopped halfway shows in status and finishes when run again', t => {
  const box = isolatedHome(t);
  assert.equal(box.run('setup', 'codex').status, 0);
  // Remove deletes SKILL.md first. If Windows then stops it, the LICENSE stays without its SKILL.md.
  unlinkSync(box.path('.agents/skills/shorter/SKILL.md'));
  const status = box.run('status', 'codex');
  assert.equal(status.status, 1);
  assert.match(status.stdout, /shorter is incomplete, maybe from a setup or remove that stopped/);
  assert.equal(box.run('remove').status, 0);
  assert.deepEqual(readdirSync(box.home), []);
});

test('on Windows, the stats copy refuses a folder name that a shell would change', t => {
  if (process.platform !== 'win32') return;
  const box = isolatedHome(t);
  const odd = box.path('100% done');
  mkdirSync(odd);
  Object.assign(box.env, { HOME: odd, USERPROFILE: odd });
  const setup = box.run('setup', 'codex');
  assert.equal(setup.status, 1);
  assert.match(setup.stdout, /has \$, \`, %, ! or ", which Windows shells change/);
  assert.ok(existsSync(join(odd, '.agents/skills/shorter/SKILL.md')));
  assert.equal(existsSync(join(odd, '.agents/skills/simplysay-stats')), false);
  box.run('remove');
  assert.deepEqual(readdirSync(odd), []);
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
  box.run('remove', ...fileHosts, 'antigravity');
  assert.deepEqual(box.files(), before);
  for (const file of Object.values(sharedFiles)) assert.equal(box.read(file), original);
});

test('host setup refuses hand-edited text, removal refuses edited files, and other hosts carry on', t => {
  const box = isolatedHome(t);
  box.run('setup', ...fileHosts);
  const edited = new Map();
  for (const file of [...Object.values(ownFiles).map(files => files.at(-1)), ...Object.values(sharedFiles)]) {
    if (file === sharedFiles.amp) continue;
    edited.set(file, box.read(file).replace('SimplySay', 'MySay'));
    box.write(edited.get(file), file);
  }
  const shared = Object.values(sharedFiles);
  for (const [action, kept] of [['setup', edited.size], ['status', edited.size], ['remove', edited.size - shared.length + 1]]) {
    const result = box.run(action, ...fileHosts);
    assert.equal(result.status, 1);
    assert.equal(result.stdout.match(/: needs an action\. .*edited/gm).length, kept, action);
    assert.match(result.stdout, action === 'status' ? /^amp: active/m : /^amp: done/m);
    for (const [file, text] of edited) {
      if (action !== 'remove' || !shared.includes(file)) assert.equal(box.read(file), text);
    }
  }
  // A user's own file at the same path is never claimed.
  const other = isolatedHome(t);
  other.write('My own rule\n', ownFiles.grok[0]);
  assert.match(other.run('setup', 'grok').stdout, /needs an action/);
  assert.match(other.run('remove', 'grok').stdout, /needs an action/);
  assert.equal(other.read(ownFiles.grok[0]), 'My own rule\n');
});

test('removing an edited block backs up the whole file and keeps the text around it', t => {
  const box = isolatedHome(t);
  const file = sharedFiles.codex;
  for (const [count, newline] of ['\n', '\r\n'].entries()) {
    box.write(`Mine${newline}`, file);
    box.run('setup', 'codex');
    const edited = box.read(file).replace('# SimplySay', '# My own rules') + `Added later${newline}`;
    box.write(edited, file);
    const result = box.run('remove', 'codex');
    const backup = `${file}.simplysay-backup${count ? '-2' : ''}`;
    assert.equal(result.status, 0, result.stdout);
    assert.ok(result.stdout.includes(box.path(...backup.split('/'))), result.stdout);
    assert.equal(box.read(backup), edited);
    assert.equal(box.read(file), `Mine${newline.repeat(3)}Added later${newline}`);
  }
  // With a marker missing, nobody can tell where the block ends.
  const before = box.files();
  box.write('Mine\n\n' + configure('', 'enable').replace('<!-- simplysay:end -->\n', ''), file);
  const damaged = box.read(file);
  for (const action of ['setup', 'status', 'remove']) {
    const result = box.run(action, 'codex');
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes(`${box.path('.codex', 'AGENTS.md')} are incomplete, repeated or not on their own lines (begin marker: line 3, end marker: none)`), result.stdout);
  }
  assert.equal(box.read(file), damaged);
  // Other line separators don't put a marker on its own line.
  const inline = configure('', 'enable').replace('\n<!-- simplysay:end', '\u2028<!-- simplysay:end');
  box.write(inline, file);
  assert.equal(box.run('remove', 'codex').status, 1);
  assert.equal(box.read(file), inline);
  assert.deepEqual(box.files(), before);
});

test('status reports active, missing, older, hidden and edited text without changing files', t => {
  const box = isolatedHome(t);
  const check = (host, pattern, code = 0) => {
    const before = box.files().map(file => [file, box.read(file)]);
    const result = box.run('status', host);
    assert.match(result.stdout, pattern);
    assert.equal(result.status, code, result.stdout);
    assert.deepEqual(box.files().map(file => [file, box.read(file)]), before);
  };
  assert.equal(box.run('status').stdout.match(/: skipped, not found$/gm).length, 12);
  for (const host of fileHosts) check(host, /: not set up/);
  box.run('setup', ...fileHosts);
  for (const host of [...fileHosts, 'antigravity']) check(host, /: active in /);
  const hash = text => createHash('sha256').update('new\n' + text).digest('hex');
  const current = box.read(sharedFiles.codex);
  box.write(current.replace(instructions, 'Old').replace(hash(instructions), hash('Old')), sharedFiles.codex);
  check('codex', /needs an action.*different version/, 1);
  box.write(resign(box.read(ownFiles.grok[0]).replace('SimplySay', 'OlderSay')), ownFiles.grok[0]);
  check('grok', /needs an action.*different version/, 1);
  box.write(current, sharedFiles.codex);
  box.write(' \n', '.codex/AGENTS.override.md');
  check('codex', /: active in .*AGENTS\.md/);
  box.write('Override', '.codex/AGENTS.override.md');
  check('codex', /needs an action.*hidden/, 1);
  box.write(current.replace('# SimplySay', '# Mine'), sharedFiles.codex);
  check('codex', /needs an action.*AGENTS\.md was edited/, 1);
  assert.equal(box.run('setup', 'codex').status, 1);
  box.write(current, sharedFiles.codex);
  box.run('setup', 'codex');
  check('codex', /: active in .*AGENTS\.override\.md/);
  box.write(current.replace('# SimplySay', '# Mine'), sharedFiles.codex);
  check('codex', /needs an action.*AGENTS\.md was edited/, 1);
  box.write(current, sharedFiles.codex);
  const manifest = ownFiles.cursor[0];
  box.write(box.read(manifest).replace('\n', '\r\n'), manifest);
  check('cursor', /: active in /);
  assert.equal(box.run('setup', 'cursor').status, 0);
  unlinkSync(box.path(...manifest.split('/')));
  check('cursor', /needs an action.*plugin\.json is missing/, 1);
  box.write('{ "contextFileName": "NOTES.md" }', '.gemini/settings.json');
  check('gemini', /needs an action.*Your settings replace GEMINI\.md/, 1);
  check('antigravity', /: active in /);
  unlinkSync(box.path('.gemini', 'GEMINI.md'));
  mkdirSync(box.path('.gemini', 'extensions', 'simplysay'), { recursive: true });
  check('gemini', /: not set up/);
  const extension = '.gemini/extensions/simplysay';
  box.write('{}', `${extension}/gemini-extension.json`);
  check('gemini', /: not set up/);
  box.write(JSON.stringify({ type: 'link', source: stage }), `${extension}/.gemini-extension-install.json`);
  check('gemini', /: installed as a Gemini extension/);
  unlinkSync(box.path(...extension.split('/'), '.gemini-extension-install.json'));
  box.write(readFileSync(join(stage, 'gemini-extension.json')), `${extension}/gemini-extension.json`);
  check('gemini', /: not set up/);
  box.write('text', `${extension}/skills/simplysay/SKILL.md`);
  check('gemini', /: installed as a Gemini extension/);
  check('antigravity', /: not set up/);
  // Without names, status also finds text left for a host that is no longer installed.
  const bare = isolatedHome(t);
  bare.run('setup', 'gemini');
  assert.match(bare.run('status').stdout, /^gemini: active in /m);
  assert.match(bare.run('status', 'claude').stdout, /^claude: not set up/m);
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

test('Codex removal names a saved backup even if the second file fails', t => {
  const box = isolatedHome(t);
  const edited = configure('', 'enable').replace('# SimplySay', '# Mine');
  for (const name of ['AGENTS.override.md', 'AGENTS.md']) box.write(edited, `.codex/${name}`);
  // Folders with files in them, in the way of both staging names, stop the second file.
  for (const name of ['AGENTS.md.simplysay.tmp', 'AGENTS.md.simplysay-2.tmp']) box.write('mine', '.codex', name, 'file');
  const result = box.run('remove', 'codex');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /cannot stage .*AGENTS\.md.*AGENTS\.override\.md\.simplysay-backup/);
  assert.equal(box.read('.codex/AGENTS.override.md.simplysay-backup'), edited);
  assert.equal(box.read('.codex/AGENTS.md'), edited);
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
  for (const file of ['gemini-extension.json', 'skills/simplysay/SKILL.md']) {
    box.write(readFileSync(join(stage, file)), '.gemini/extensions/simplysay', file);
  }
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
    ...skillsAt(skillRoots.shared), 'custom/cline/rules/simplysay.md', 'custom/codex/AGENTS.md', 'custom/copilot/instructions/simplysay.instructions.md',
    ...skillsAt('custom/cline/skills'), 'custom/gemini/.gemini/GEMINI.md', 'custom/grok/rules/simplysay.md',
    'custom/xdg/opencode/opencode.json', 'custom/xdg/opencode/simplysay.md', 'custom/xdg/simplysay/setup.json',
  ].sort());
  box.run('remove');
  assert.deepEqual(box.files(), []);
});

test('Claude Code setup and removal use only its plugin commands', t => {
  const box = isolatedHome(t);
  const windows = process.platform === 'win32';
  // failOn makes only that subcommand fail, such as "update" in "claude plugin update".
  const fake = (list, code = 0, failOn = 'none') => {
    const script = windows
      ? `@echo off\r\necho %*>>"%USERPROFILE%\\calls"\r\nif "%2"=="${failOn}" exit /b 1\r\nif "%3"=="list" echo ${list}\r\nif "%2"=="list" echo ${list}\r\nif not ${code}==0 echo Offline 1>&2\r\nexit /b ${code}\r\n`
      : `#!/bin/sh\necho "$@" >>"$HOME/calls"\n[ "$2" = ${failOn} ] && exit 1\n{ [ "$2" = list ] || [ "$3" = list ]; } && echo '${list}'\n[ ${code} = 0 ] || echo Offline >&2\nexit ${code}\n`;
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
  assert.equal(JSON.parse(box.read(receiptFile)).installs.claude[0].fresh, true);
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
  // The person added the marketplace, but setup installed the plugin. Remove takes only the plugin.
  fake(official);
  assert.match(box.run('setup', 'claude').stdout, /^claude: done$/m);
  assert.deepEqual(calls(), ['plugin marketplace list --json', 'plugin list --json', 'plugin marketplace update simplysay',
    'plugin install simplysay@simplysay --scope user', 'plugin update simplysay@simplysay --scope user']);
  const theirs = '[{"name":"simplysay","source":"github","repo":"Shilo/SimplySay"},{"id":"simplysay@simplysay","scope":"user"}]';
  fake(theirs);
  assert.match(box.run('remove', 'claude').stdout, /^claude: done$/m);
  assert.deepEqual(calls(), ['plugin marketplace list --json', 'plugin list --json', 'plugin uninstall simplysay@simplysay --scope user']);
  // Setup records the plugin before it runs the commands, so a failed update still counts as setup's.
  fake(official, 0, 'update');
  assert.equal(box.run('setup', 'claude').status, 1);
  fake(theirs);
  assert.match(box.run('remove', 'claude').stdout, /^claude: done$/m);
  assert.equal(calls().at(-1), 'plugin uninstall simplysay@simplysay --scope user');
  // A 0.2.5 receipt names no profile, so remove keeps the plugin and says so.
  box.write('{"files":[],"dirs":[],"users":{},"claude":true}', receiptFile);
  fake(official);
  assert.match(box.run('remove', 'claude').stdout, /Setup has no record that it added the SimplySay plugin/);
  assert.deepEqual(calls(), ['plugin marketplace list --json']);
  rmSync(box.path(receiptFile), { force: true });
  // The person added both, so remove leaves both.
  fake(theirs);
  box.run('setup', 'claude');
  fake(theirs);
  assert.match(box.run('remove', 'claude').stdout, /^claude: needs an action\. Setup has no record that it added the SimplySay plugin/m);
  assert.deepEqual(calls(), ['plugin marketplace list --json']);
  // A marketplace that setup added is removed, but only from the profile where setup added it.
  fake('[]');
  box.run('setup', 'claude');
  box.env.CLAUDE_CONFIG_DIR = box.path('other profile');
  fake(official);
  assert.match(box.run('remove', 'claude').stdout, /Setup has no record that it added the SimplySay plugin/);
  assert.deepEqual(calls(), ['plugin marketplace list --json']);
  delete box.env.CLAUDE_CONFIG_DIR;
  fake(official);
  assert.match(box.run('remove', 'claude').stdout, /^claude: done$/m);
  assert.equal(calls()[1], 'plugin marketplace remove simplysay --scope user');
  assert.equal(existsSync(box.path(receiptFile)), false);
  // Forward slashes keep the path valid in JSON and in both shells.
  const listed = fields => `[{"id":"simplysay@simplysay","version":"1.2.3","installPath":"${box.path('plugin').replaceAll('\\', '/')}",${fields}}]`;
  const enabled = listed('"scope":"user","enabled":true');
  fake(enabled);
  // Status reads the plugin files and never runs them.
  assert.match(box.run('status', 'claude').stdout, /needs an action.*is missing files/);
  for (const file of ['.claude-plugin/plugin.json', 'skills/shorter/SKILL.md', 'skills/expand/SKILL.md', 'skills/simplysay-stats/SKILL.md', 'skills/simplysay-stats/stats.mjs']) {
    box.write(readFileSync(join(stage, file)), 'plugin', file);
  }
  box.write('---\nname: simplysay\n---\nOld\n', 'plugin', 'skills', 'simplysay', 'SKILL.md');
  // A broken entry point is reported, and never run.
  box.write('#!/usr/bin/env node\nthrow new Error("ran")\n', 'plugin', 'simplysay.mjs');
  assert.match(box.run('status', 'claude').stdout, /needs an action.*has a broken file/);
  box.write(readFileSync(tool), 'plugin', 'simplysay.mjs');
  assert.match(box.run('status', 'claude').stdout, /needs an action.*different version/);
  // A plugin without its hook is reported.
  const manifest = JSON.parse(readFileSync(join(stage, '.claude-plugin/plugin.json'), 'utf8'));
  box.write(JSON.stringify({ ...manifest, hooks: {} }), 'plugin', '.claude-plugin', 'plugin.json');
  assert.match(box.run('status', 'claude').stdout, /needs an action.*has a broken file/);
  box.write(readFileSync(join(stage, '.claude-plugin/plugin.json')), 'plugin', '.claude-plugin', 'plugin.json');
  box.write(readFileSync(join(stage, 'skills', 'simplysay', 'SKILL.md')), 'plugin', 'skills', 'simplysay', 'SKILL.md');
  for (const [list, pattern, code] of [
    ['[]', /not set up/, 0],
    [listed('"scope":"project","enabled":true'), /not set up/, 0],
    [listed('"scope":"user","enabled":false'), /needs an action.*turned off/, 1],
    [enabled, /active as plugin version 1\.2\.3/, 0],
  ]) {
    fake(list);
    const status = box.run('status', 'claude');
    assert.match(status.stdout, pattern);
    assert.equal(status.status, code);
    assert.deepEqual(calls(), ['plugin list --json']);
  }
  fake(enabled);
  box.write('{ "disableAllHooks": true }', '.claude/settings.json');
  assert.match(box.run('status', 'claude').stdout, /needs an action.*Hooks are turned off/);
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
