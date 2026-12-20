import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { render as renderStats, summarize, TIME_SCALE, timeComparison } from '../../skills/simplysay-stats/stats.mjs';
import { badgeData, badgeDuration, badgeRefreshReport, metricRowWidth, publishBadge, publishBase, renderBadge, updateBadgeAlt } from '../../tools/update-stats-badge.mjs';

const start = Date.UTC(2026, 11, 12, 12);
const day = 86_400_000;

function history(withWords, withoutWords) {
  const turns = [true, false].flatMap(on => Array.from({ length: 25 }, (_, index) => ({
    at: start + (on ? index % 5 * day : -day), host: 'Codex', model: 'model', tools: 0,
    session: `${on}-${index % 5}`, read: on ? withWords : withoutWords, on,
  })));
  return { turns };
}

test('badge reports matched dates, remaining time, and rounded savings', () => {
  const found = history(600, 1000);
  found.turns.push({ at: start + 30 * day, host: 'Codex', model: 'unmatched', read: 100, on: true });
  const data = badgeData(found);
  assert.equal(data.first, start);
  assert.equal(data.last, start + 4 * day);
  assert.equal(data.reading, '60% reading time');
  assert.equal(data.words, '10,000 fewer words');
  assert.equal(data.time, '42 min saved');
  assert.equal(data.count, 25);
  assert.equal(data.withoutCount, 25);
});

test('refresh output shows the badge values and groups agents that did not contribute', () => {
  const found = {
    ...history(600, 1000), read: ['Codex', 'Cursor', 'OpenCode'],
    skipped: [['Cursor', 1, 'chat'], ['Codex', 2, 'file']], walUnread: ['OpenCode'], notSplit: ['OpenCode'],
  };
  const data = badgeData(found);
  const report = badgeRefreshReport(found, data, start);
  assert.match(report, /Badge preview for December 12, 2026/);
  assert.match(report, /Dates with SimplySay: December 12, 2026 to December 16, 2026/);
  assert.match(report, /Agents counted: Codex/);
  assert.match(report, /Agents not counted in this update: Cursor, OpenCode/);
  assert.match(report, /25 with SimplySay and 25 without it/);
  assert.match(report, /Result: 60% reading time/);
  assert.match(report, /Time on badge: 42 min saved\n  Time in notes: 42 minutes saved/);
  assert.match(report, /Words: 10,000 fewer words/);
  assert.match(report, /Comparison on badge: Enough time to take a power nap/);
  assert.match(report, /Warning: Codex: 2 files could not be read. The estimate uses the rest./);
  assert.doesNotMatch(report, /Warning: (?:Cursor|OpenCode)|Unflushed|No comparison/);

  const blocked = { ...found, problems: [['Codex', 'database locked']] };
  assert.throws(() => badgeData(blocked), /No badge files were updated.\nCodex: Its chat history is busy/);
  assert.throws(() => badgeData({ ...found, walUnread: ['Codex'] }), /Codex: Its newest chats are not saved to disk yet/);
  assert.throws(() => badgeData({ turns: [] }), /Found 0 matched prompts.*Need at least 20 matched prompts across 5 chats/);
});

test('badge distinguishes time lost, no clear change, and no data', () => {
  const lost = badgeData(history(1000, 600));
  assert.equal(lost.reading, '167% reading time');
  assert.equal(lost.time, '42 min lost');
  assert.equal(lost.words, '10,000 more words');
  assert.equal(lost.fun, '');

  const mixed = history(1000, 1000);
  for (const turn of mixed.turns.filter(turn => turn.on)) turn.read = turn.session.endsWith('0') ? 200 : 1200;
  const unclear = badgeData(mixed);
  assert.equal(unclear.reading, 'No clear change');
  assert.equal(unclear.time, '');
  assert.equal(unclear.words, '');
  assert.throws(() => badgeData({ turns: [] }), /Not enough comparable chats/);
});

test('unbounded and equal rounded estimates use the stats command rules', () => {
  const zeroDraw = history(100, 1000);
  for (const turn of zeroDraw.turns) if (!turn.on && turn.session !== 'false-0') turn.read = 0;
  assert.equal(summarize(zeroDraw.turns).overall.low, -Infinity);
  assert.match(renderStats({ read: ['Codex'] }, summarize(zeroDraw.turns)), /No clear change/);
  const unclear = badgeData(zeroDraw);
  assert.deepEqual([unclear.reading, unclear.range, unclear.time, unclear.words], ['No clear change', '', '', '']);

  const near = history(600_000, 1_000_000);
  for (const turn of near.turns) if (turn.on && turn.session === 'true-0') turn.read += 10;
  const { low, high } = summarize(near.turns).overall;
  assert.ok(low < high);
  const estimated = badgeData(near);
  const rendered = renderBadge({ ...estimated, changing: true }, 'dark', start, '');
  assert.equal(estimated.range, '');
  assert.match(rendered, /<title[^>]*>[^<]+\(estimate\)[^<]+Replies were already changing before SimplySay\./);
  assert.match(rendered, />Reply length was already changing<\/text>/);
});

test('badge refuses partial reads for current or previous contributors', () => {
  for (const flag of ['late', 'walUnread', 'sqliteMissing', 'capped']) {
    assert.throws(() => badgeData({ ...history(600, 1000), [flag]: ['Codex'] }), /could not read the full history/);
  }
  assert.throws(() => badgeData({ ...history(600, 1000), problems: [['Codex', 'database locked']] }), /could not read the full history/);
  assert.throws(() => badgeData({ ...history(600, 1000), late: ['OpenCode'] }, ['OpenCode']), /could not read the full history/);
  assert.throws(() => badgeData({ ...history(600, 1000), windowCut: true }), /could not read the full history/);
  assert.throws(() => badgeData({ ...history(600, 1000), read: ['Codex'] }, ['Claude Code']), /could not read the full history/);
  assert.throws(() => badgeData({ ...history(600, 1000), partProblems: ['Cursor IDE'] }, ['Cursor']), /could not read the full history/);
  const allowed = badgeData({ ...history(600, 1000), skipped: [['Codex', 1, 'file']], walUnread: ['OpenCode'] });
  assert.deepEqual(allowed.agents, ['Codex']);
});

test('long comparisons shorten their intro to stay on one line at the same size', () => {
  const data = badgeData(history(600, 1000));
  const render = fun => renderBadge({ ...data, fun }, 'dark', start, '<path/>');
  const ordinary = render('Enough time to **watch a movie**.');
  assert.match(ordinary, /width="380" height="145"/);
  assert.match(ordinary, /font-family="Segoe UI, Arial, sans-serif" font-size="16"/);
  assert.match(ordinary, /<text x="365" y="26"[^>]+text-anchor="end">Dec 12<\/text>/);
  assert.match(ordinary, /font-size="23"[^>]+>60% reading time</);
  assert.match(ordinary, /<path d="M15 110H365"/);
  assert.match(ordinary, /x="15" y="132"[^>]+>Enough time/);
  assert.equal((ordinary.match(/y="66"/g) ?? []).length, 40);
  assert.equal((ordinary.match(/y="66"[^\n]+fill="#FFFFFF"/g) ?? []).length, 24);
  for (const fun of [
    'Enough time to **fly to the Moon and back 12 times**.',
    'Enough time for **12 full nights of sleep**.',
    'Enough time to **watch 4 episodes of a show**.',
  ]) {
    const long = render(fun);
    assert.match(long, /y="132"[^>]+>(?:Enough time|Time)/);
    assert.doesNotMatch(long, /textLength=|monospace|font-size="(?:9|10|11|12|13|14|15)"/);
  }
  const moon = render('Enough time to **fly to the Moon and back 12 times**.');
  assert.match(moon, /y="132"[^>]*>Time to .*12 times<\/tspan>/);
  assert.doesNotMatch(moon, /y="154"/);
  const extreme = render('Enough time to **fly to the Moon and back 999999999999 times**.');
  assert.match(extreme, /y="132"[^>]*>Time to .*fly to the Moon and back<\/tspan>/);
  assert.doesNotMatch(render('Enough time to ' + 'x'.repeat(80)), /Enough time/);
  assert.doesNotMatch(render(''), /M15 110H365/);
});

test('every comparison through two Moon round trips stays on one row', () => {
  const data = badgeData(history(600, 1000));
  const comparisons = new Set(Array.from({ length: TIME_SCALE.moonAndBack * 2 + 1 }, (_, minutes) =>
    timeComparison(minutes, text => `**${text}**`)).filter(Boolean));
  for (const trips of [12, 99, 999]) comparisons.add(timeComparison(trips * TIME_SCALE.moonAndBack, text => `**${text}**`));
  for (const fun of comparisons) {
    const svg = renderBadge({ ...data, fun }, 'light', start, '<path/>');
    const rows = [...svg.matchAll(/<text x="15" y="132"[^>]*>(.*?)<\/text>/g)];
    assert.equal(rows.length, 1, fun);
    const visible = rows.map(row => row[1].replace(/<[^>]+>/g, '').replaceAll('&apos;', "'")).join(' ');
    const expected = fun.replaceAll('**', '').replace(/\.$/, '');
    assert.ok([expected, expected.replace(/^Enough time /, 'Time ')].includes(visible), fun);
    assert.doesNotMatch(svg, /y="154"/);
  }
});

test('durations carry into days and long stats stay in the badge', () => {
  for (const [minutes, label] of [
    [0.5, '<1 min'], [59, '59 min'], [60, '1 h'], [1439, '23 h 50 min'], [1440, '1 d'],
    [1500, '1 d 1 h'], [99 * 60, '4 d 3 h'], [99 * 60 + 59, '4 d 3 h'],
  ]) assert.equal(badgeDuration(minutes), label);

  const limits = {
    ...badgeData(history(600, 1000)), reading: '100% reading time', remaining: 100,
    range: '100–100%', time: '99 h 50 min saved', words: '999,999 fewer words',
  };
  const svg = renderBadge({ ...limits, time: '' }, 'dark', start, '<path/>');
  assert.ok(svg.includes('100% reading time') && svg.includes('100–100% estimated'));
  assert.ok(svg.includes('999,999 fewer words'));
  assert.equal((svg.match(/<rect [^\n]*height="9"[^\n]*fill="#FFFFFF"/g) ?? []).length, 40);
});

test('reachable long durations share the metrics row when they fit', () => {
  const base = badgeData(history(600, 1000));
  for (const [reading, time] of [
    ['62% reading time', '2 h 50 min saved'], ['62% reading time', '4 d 3 h saved'],
    ['100.1% reading time', '4 d 3 h lost'],
  ]) {
    assert.ok(metricRowWidth(reading, time) <= 350);
    assert.match(renderBadge({ ...base, reading, time }, 'dark', start, ''), /<text x="365" y="56"/);
  }
  const reading = '100.1% reading time';
  const wide = renderBadge({ ...base, reading, range: '100–100.2%', time: '4 d 3 h lost' }, 'dark', start, '');
  assert.match(wide, />100–100\.2% estimated<\/text>/);
  assert.doesNotMatch(wide, /100%–100\.2%/);
  const time = '1,000 d 23 h lost';
  assert.ok(metricRowWidth(reading, time) > 350);
  const stacked = renderBadge({ ...base, reading, time }, 'dark', start, '');
  assert.match(stacked, /<text x="365" y="86"/);
  assert.match(stacked, /<rect [^>]*y="95"[^>]*height="9"/);
});

test('README alt text tracks the generated badge without changing other images', () => {
  const data = { ...badgeData(history(600, 1000)), range: '54–74%' };
  const header = '<img src="docs/brand/artwork/logo.svg" alt="SimplySay">';
  const input = `${header}\n<img src="docs/brand/shilo-stats-light.svg" width="380" alt="Old estimate">`;
  const updated = updateBadgeAlt(input, data, new Date(2026, 11, 20, 12));
  assert.ok(updated.startsWith(header));
  assert.match(updated, /alt="Shilo&apos;s SimplySay stats, Dec 20: 60% reading time \(54–74% estimated\), 42 minutes saved, 10,000 fewer words\."/);
  const long = badgeData(history(57_150, 114_300));
  const accessible = updateBadgeAlt(input, long, start);
  assert.match(long.time, /\bd\b/);
  assert.doesNotMatch(long.time, /min/);
  assert.ok(accessible.includes(long.exactTime));
  assert.match(long.exactTime, /minutes saved/);
  assert.throws(() => updateBadgeAlt(header, data, start), /missing from the README/);
});

test('publication leaves declined and changed work untouched and pushes only the reviewed commit', async t => {
  const temp = resolve(process.env.SIMPLYSAY_BADGE_TEST_TMP ?? tmpdir());
  const folder = mkdtempSync(join(temp, 'simplysay-badge-git-'));
  t.after(() => {
    assert.equal(dirname(folder), temp);
    rmSync(folder, { recursive: true, force: true });
  });
  const checkout = join(folder, 'checkout');
  const remote = join(folder, 'origin.git');
  const hooks = join(folder, 'hooks');
  mkdirSync(checkout);
  mkdirSync(hooks);
  const directory = pathToFileURL(checkout + sep);
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: checkout, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '--bare', '--initial-branch=main', remote);
  git('init', '--initial-branch=main');
  git('config', 'core.hooksPath', hooks);
  git('config', 'core.autocrlf', 'true');
  git('config', 'user.name', 'Badge test');
  git('config', 'user.email', 'badge-test@example.invalid');
  git('remote', 'add', 'origin', remote);
  const file = join(checkout, 'README.md');
  const original = 'Old badge\r\n';
  const updated = 'New badge\r\n';
  writeFileSync(file, original);
  git('add', 'README.md');
  git('commit', '-m', 'Baseline');
  git('push', 'origin', 'main');

  const head = publishBase(directory);
  const options = { directory, head, before: new Map([['README.md', original]]), changes: new Map([['README.md', updated]]) };
  assert.equal(await publishBadge({ ...options, confirm: diff => {
    assert.match(diff, /\+New badge/);
    assert.equal(readFileSync(file, 'utf8'), original);
    return false;
  } }), null);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(readFileSync(file, 'utf8'), original);

  await assert.rejects(publishBadge({ ...options, confirm: () => {
    writeFileSync(file, 'Concurrent edit\r\n');
    return true;
  } }), /clean main/);
  assert.equal(readFileSync(file, 'utf8'), 'Concurrent edit\r\n');
  writeFileSync(file, original);

  const commit = await publishBadge({ ...options, confirm: () => true });
  assert.equal(git('rev-parse', 'HEAD'), commit);
  assert.equal(git('show', `${commit}:README.md`), 'New badge');
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], commit);
  git('commit', '--allow-empty', '-m', 'Unrelated local work');
  assert.throws(() => publishBase(directory), /must match origin\/main/);
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0], commit);
});
