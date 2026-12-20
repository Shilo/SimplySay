import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  collect, duration, matchGroups, MIN_SESSIONS, MIN_WITH, percentText, READING_RATE,
  shownMinutes, shownWords, summarize, render, timeComparison,
} from '../skills/simplysay-stats/stats.mjs';

const root = new URL('../', import.meta.url);
const replayPath = 'site/stats.md';
const notesPath = 'docs/real-use-results.md';
const badgePath = theme => `docs/brand/shilo-stats-${theme}.svg`;
const mainRef = 'refs/heads/main';
const themes = {
  light: { background: '#FFFFFF', edge: '#A7B9B5', ink: '#122E2B', muted: '#3E5A55', empty: '#DCE5E3', mark: 'symbol.svg' },
  dark: { background: '#122E2B', edge: '#64817A', ink: '#FFFFFF', muted: '#C4D7D1', empty: '#46645E', mark: 'symbol-dark.svg' },
};
const local = path => new URL(path, root);
const number = value => value.toLocaleString('en-US');
const date = (at, options) => new Intl.DateTimeFormat('en-US', options).format(at);
const shortDate = at => date(at, { month: 'short', day: 'numeric' });
const longDate = at => date(at, { month: 'long', day: 'numeric', year: 'numeric' });
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const textArea = 350;

// Upper bounds on 16 px glyph advances measured in Segoe UI, Arial and the browser's sans-serif fallback.
const alphabets = ['abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', "0123456789 %.,!’'–<>-:"];
const advances = [
  [
    [8.9, 9.5, 8, 9.5, 8.9, 5.1, 9.5, 9.1, 3.9, 3.9, 8, 3.9, 13.8, 9.1, 9.4, 9.5, 9.5, 5.6, 8, 5.5, 9.1, 8, 11.6, 8, 8, 8],
    [10.7, 10.7, 11.6, 11.6, 10.7, 9.8, 12.5, 11.6, 4.5, 8, 10.7, 8.9, 14.4, 12, 12.5, 10.7, 12.5, 11.6, 10.7, 9.8, 11.6, 10.7, 15.2, 10.7, 10.7, 9.8],
    [8.9, 8.9, 8.9, 8.9, 8.9, 8.9, 8.9, 8.9, 8.9, 8.9, 4.5, 14.3, 4.5, 4.5, 4.6, 3.7, 3.7, 8.9, 11, 11, 6.4, 4.5],
  ],
  [
    [8.9, 10, 8.9, 10, 8.9, 6.2, 10, 9.8, 4.6, 4.6, 9, 4.6, 14.7, 9.8, 9.8, 10, 10, 6.4, 8.9, 6.3, 9.8, 8.9, 12.8, 8.9, 8.9, 8],
    [11.6, 11.6, 11.6, 11.8, 10.7, 9.8, 12.5, 12.3, 5.1, 8.9, 11.6, 9.8, 15.4, 12.7, 12.5, 10.7, 12.5, 11.6, 10.7, 9.8, 11.6, 10.7, 16.1, 10.7, 10.7, 9.8],
    [9.3, 9.3, 9.3, 9.3, 9.3, 9.3, 9.3, 9.3, 9.3, 9.3, 4.5, 14.3, 4.5, 4.5, 5.4, 4.7, 4.7, 8.9, 11.4, 11.4, 6.5, 5.4],
  ],
].map(groups => new Map(alphabets.flatMap((chars, group) => Array.from(chars, (char, index) => [char, groups[group][index]]))));

function textWidth(text, size = 16, bold = false) {
  return Array.from(text).reduce((sum, char) => sum + (advances[Number(bold)].get(char) ?? 16), 0) * size / 16;
}

export function metricRowWidth(reading, time) {
  return textWidth(reading, 23, true) + (time ? 8 + textWidth(time, 18, true) : 0);
}

export function badgeDuration(minutes) {
  const shown = shownMinutes(minutes);
  if (shown < 1) return '<1 min';
  const days = Math.floor(shown / 1440);
  const hours = Math.floor(shown / 60) % 24;
  const rest = days ? 0 : shown % 60;
  return [days && `${number(days)} d`, hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

function readIssues(found) {
  return [
    ...(found.skipped ?? []).map(([agent, count, unit]) => ({ agent, skipped: true, message: `${number(count)} ${unit}${count === 1 ? '' : 's'} could not be read. The estimate uses the rest.` })),
    ...(found.problems ?? []).map(([agent, reason]) => ({ agent, message: reason === 'database locked' ? 'Its chat history is busy. Try again after the agent finishes.' : 'Its chat history could not be read.' })),
    ...(found.late ?? []).map(agent => ({ agent, message: 'Reading its chat history took too long.' })),
    ...(found.partProblems ?? []).map(agent => ({ agent, message: 'Part of its chat history could not be read.' })),
    ...(found.sqliteMissing ?? []).map(agent => ({ agent, message: 'Reading its chat history requires Node.js 22.15 or later.' })),
    ...(found.walUnread ?? []).map(agent => ({ agent, message: 'Its newest chats are not saved to disk yet.' })),
    ...(found.receiptHosts ?? []).map(agent => ({ agent, message: 'Its SimplySay setup record could not be read.' })),
    ...(found.zstSkipped ? [{ agent: 'Codex', message: 'Reading its older chats requires a newer Node.js version.' }] : []),
  ];
}

function concernsAgent(issue, agents) {
  return agents.some(agent => issue.agent === agent || issue.agent.startsWith(`${agent} `));
}

export function badgeData(found, previousAgents = [], summary = summarize(found.turns)) {
  const agents = summary.hosts.filter(host => host.count > 0).map(host => host.host);
  const included = [...new Set([...agents, ...previousAgents])];
  const blockers = readIssues(found).filter(issue => !issue.skipped && concernsAgent(issue, included));
  const missing = previousAgents.filter(agent => found.read && !found.read.includes(agent) && !agents.includes(agent));
  const incomplete = [
    ...blockers.map(issue => `${issue.agent}: ${issue.message}`),
    ...(missing.length ? [`Chat history used by the previous badge was not found for ${missing.join(', ')}.`] : []),
    ...(found.capped?.length ? [`The scan stopped early for ${found.capped.join(', ')}.`] : []),
    ...(found.windowCut || found.days ? ['The scan covered only part of the available date range.'] : []),
    ...(found.receiptDamaged ? ['The SimplySay setup record could not be read.'] : []),
  ];
  if (incomplete.length) {
    throw new Error(['Stats could not read the full history for the badge. No badge files were updated.', ...incomplete].join('\n'));
  }
  if (!summary.overall || summary.overall.count < MIN_WITH || summary.overall.sessions < MIN_SESSIONS) {
    const matched = summary.overall?.count ?? 0;
    const sessions = summary.overall?.sessions ?? 0;
    throw new Error(`Not enough comparable chats. Found ${number(matched)} matched prompts with SimplySay across ${number(sessions)} chats. Need at least ${MIN_WITH} matched prompts across ${MIN_SESSIONS} chats. No badge files were updated.`);
  }
  const { count, withoutCount, withoutWords, withWords, low, high, percent } = summary.overall;
  const matched = matchGroups(found.turns);
  const first = Math.min(...matched.map(group => group.first));
  let last = first;
  for (const group of matched) for (const turn of group.on) last = Math.max(last, turn.at);
  const ranged = low != null && high != null && low !== high;
  const clear = !ranged || low > 0 || high < 0;
  const remaining = 100 - percent;
  const reading = !clear ? 'No clear change' : Number.isFinite(remaining) ? `${percentText(remaining)}% reading time` : 'More reading time';
  const bounds = [high, low].every(Number.isFinite) ? [percentText(100 - high), percentText(100 - low)] : [];
  const range = bounds[0] !== bounds[1] ? `${bounds.join('–')}%` : '';
  const difference = (withoutWords - withWords) * count;
  const words = shownWords(Math.abs(difference));
  const minutes = words / READING_RATE;
  let time = '';
  let exactTime = '';
  let fun = '';
  if (clear && difference !== 0 && summary.cjkShare < 0.5) {
    const direction = difference > 0 ? 'saved' : 'lost';
    time = `${badgeDuration(minutes)} ${direction}`;
    exactTime = `${duration(minutes)} ${direction}`;
    if (difference > 0) fun = timeComparison(shownMinutes(minutes), text => `**${text}**`) ?? '';
  }
  return {
    first, last, agents, count, withoutCount, reading, range, remaining, time, exactTime, fun,
    words: clear && words ? `${number(words)} ${difference > 0 ? 'fewer' : 'more'} words` : '',
    changing: summary.changing,
  };
}

function badgeAlt(data, now) {
  const title = `Shilo's SimplySay stats${now == null ? '' : `, ${shortDate(now)}`}`;
  const reading = data.reading + (data.range ? ` (${data.range} estimated)` : ' (estimate)');
  const warning = data.changing ? ' Replies were already changing before SimplySay.' : '';
  return `${title}: ${[reading, data.exactTime ?? data.time, data.words].filter(Boolean).join(', ')}.${warning}`;
}

export function updateBadgeAlt(readme, data, now) {
  const badge = /(<img src="docs\/brand\/shilo-stats-light\.svg"[^>]*\balt=")[^"]*(")/;
  if (!badge.test(readme)) throw new Error('The badge image is missing from the README.');
  return readme.replace(badge, (_match, start, end) => start + escape(badgeAlt(data, now)) + end);
}

function comparisonParts(fun) {
  const [lead, activity = '', tail = ''] = fun.replace(/\.$/, '').split('**');
  const shorterLead = lead.replace(/^Enough time /, 'Time ');
  const withoutTripCount = activity.replace(/ [\d.,e+]+ times$/, '');
  for (const [prefix, subject] of [[lead, activity], [shorterLead, activity], [shorterLead, withoutTripCount]]) {
    if (textWidth(prefix + tail) + textWidth(subject, 16, true) <= textArea) {
      return [prefix, subject, tail];
    }
  }
  return [];
}

export function badgeRefreshReport(found, data, now) {
  const counted = data.agents.map(agent => agent === 'Claude' ? 'Claude Code' : agent);
  const included = [...counted, ...data.agents];
  const sources = [...(found.read ?? []), ...(found.unsupported ?? []), ...(found.notSplit ?? [])];
  const issues = readIssues(found);
  const notCounted = [...new Set([...sources, ...issues.map(issue => sources.find(agent => concernsAgent(issue, [agent])) ?? issue.agent)])]
    .filter(agent => !concernsAgent({ agent }, included));
  const warnings = issues.filter(issue => concernsAgent(issue, included))
    .map(({ agent, message }) => `Warning: ${agent}: ${message}`);
  if (found.badTimes) warnings.push(`Warning: ${number(found.badTimes)} prompts with missing or invalid dates were left out.`);
  if (data.changing) warnings.push('Warning: Reply length was already changing before SimplySay. Treat the estimate with care.');
  const fun = comparisonParts(data.fun).join('');
  return [
    '',
    `Badge preview for ${longDate(now)}`,
    `  Dates with SimplySay: ${longDate(data.first)} to ${longDate(data.last)}`,
    `  Agents counted: ${counted.join(', ')}`,
    ...(notCounted.length ? [`  Agents not counted in this update: ${notCounted.join(', ')}`] : []),
    `  Prompts compared: ${number(data.count)} with SimplySay and ${number(data.withoutCount)} without it`,
    `  Result: ${data.reading}${data.range ? ` (${data.range} estimated range)` : ' (estimate)'}`,
    ...(data.time ? [`  Time on badge: ${data.time}`, `  Time in notes: ${data.exactTime}`] : ['  Time on badge: no estimate shown']),
    ...(data.words ? [`  Words: ${data.words}`] : []),
    ...(fun ? [`  Comparison on badge: ${fun}`] : []),
    ...warnings,
    '',
  ].join('\n');
}

export function renderBadge(data, theme, now, mark) {
  const { background, edge, ink, muted, empty } = themes[theme];
  const [prefix = '', subject = '', tail = ''] = comparisonParts(data.fun);
  const bold = subject ? `<tspan fill="${ink}" font-weight="700">${escape(subject)}</tspan>` : '';
  const comparison = escape(prefix) + bold + escape(tail);
  const separateTime = data.time && metricRowWidth(data.reading, data.time) > textArea;
  const offset = separateTime ? 29 : 0;
  const warningHeight = data.changing ? 23 : 0;
  const height = 108 + offset + warningHeight + (comparison ? 37 : 0);
  const warning = data.changing ? `    <text x="15" y="${117 + offset}" fill="${muted}">Reply length was already changing</text>` : '';
  const fun = comparison ? `    <path d="M15 ${110 + offset + warningHeight}H365" fill="none" stroke="${empty}"/>
    <text x="15" y="${132 + offset + warningHeight}" fill="${muted}">${comparison}</text>` : '';
  const filled = Math.max(0, Math.min(40, Math.round(data.remaining / 2.5)));
  const cells = Number.isNaN(data.remaining) ? '' : Array.from({ length: 40 }, (_, index) => `    <rect x="${(15 + 8.8 * index).toFixed(2)}" y="${66 + offset}" width="6.8" height="9" rx="1.25" fill="${index < filled ? ink : empty}"/>`).join('\n');
  const range = data.range ? `${data.range} estimated` : cells ? 'Estimate' : '';
  const alt = badgeAlt(data, now);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="${height}" viewBox="0 0 380 ${height}" role="img" aria-labelledby="title">
  <title id="title">${escape(alt)}</title>
  <rect x="1" y="1" width="378" height="${height - 2}" rx="12" fill="${background}" stroke="${edge}"/>
  <g transform="translate(15 12) scale(.07421875)">${mark}</g>
  <g font-family="Segoe UI, Arial, sans-serif" font-size="16">
    <text x="42" y="26" fill="${ink}" font-weight="700">Shilo's SimplySay stats</text>
    ${now == null ? '' : `<text x="365" y="26" fill="${muted}" text-anchor="end">${shortDate(now)}</text>`}
    <text x="15" y="57" fill="${ink}" font-size="23" font-weight="700">${escape(data.reading)}</text>
    <text x="365" y="${separateTime ? 86 : 56}" fill="${ink}" font-size="18" font-weight="700" text-anchor="end">${escape(data.time)}</text>
    <text x="15" y="${94 + offset}" fill="${muted}">${escape(range)}</text>
    <text x="365" y="${94 + offset}" fill="${muted}" text-anchor="end">${escape(data.words)}</text>
${warning}
${fun}
  </g>
  <g>
${cells}
  </g>
</svg>
`;
}

function git(args, { directory = root, input, statuses = [0] } = {}) {
  const result = spawnSync('git', args, { cwd: directory, input, encoding: 'utf8' });
  if (result.error || !statuses.includes(result.status)) {
    const diagnostic = result.stderr ?? '';
    // Report the likely cause without echoing paths, remote URLs, or credential prompts.
    let detail = result.status == null ? 'Git could not start.' : `Git exited with code ${result.status}.`;
    if (result.error?.code === 'ENOENT') detail = 'Git was not found. Install Git or add it to your PATH.';
    else if (/non-fast-forward|fetch first/i.test(diagnostic)) detail = 'The remote branch moved. Check origin/main before retrying.';
    else if (/authentication failed|could not read username|permission denied \(publickey\)|write access .*not granted|could not read password|requested URL returned error: (401|403)/i.test(diagnostic)) detail = 'Git could not sign in or does not have permission to write to origin.';
    else if (/could not resolve host|failed to connect|connection timed out/i.test(diagnostic)) detail = 'Git could not connect to origin.';
    else if (/author identity unknown|unable to auto-detect email/i.test(diagnostic)) detail = 'Set your Git user name and email before committing.';
    throw new Error(`Git ${args[0]} failed. ${detail}`);
  }
  return result.stdout;
}

export function publishBase(directory = root) {
  const options = { directory };
  if (git(['branch', '--show-current'], options).trim() !== 'main' || git(['status', '--porcelain', '--untracked-files=normal'], options).trim()) {
    throw new Error('Publish from a clean main branch.');
  }
  const head = git(['rev-parse', 'HEAD'], options).trim();
  const remote = git(['ls-remote', '--exit-code', 'origin', mainRef], options).trim().split(/\s+/)[0];
  if (head !== remote) throw new Error('Local main must match origin/main before refreshing the badge.');
  return head;
}

function applyChanges(directory, before, changes) {
  const staged = new Map();
  const replaced = [];
  try {
    for (const [path, content] of changes) {
      const temp = new URL(`${path}.${randomUUID()}.tmp`, directory);
      const fd = openSync(temp, 'wx');
      staged.set(path, temp);
      try { writeFileSync(fd, content); } finally { closeSync(fd); }
    }
    for (const [path, content] of before) {
      if (readFileSync(new URL(path, directory), 'utf8') !== content) throw new Error('A badge file changed during refresh. Run the updater again.');
    }
    for (const [path, temp] of staged) {
      renameSync(temp, new URL(path, directory));
      staged.delete(path);
      replaced.push(path);
    }
  } catch (error) {
    for (const path of replaced.reverse()) {
      const target = new URL(path, directory);
      if (readFileSync(target, 'utf8') === changes.get(path)) writeFileSync(target, before.get(path));
    }
    throw error;
  } finally {
    for (const temp of staged.values()) {
      try { unlinkSync(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
}

function reviewDiff(before, changes) {
  const folder = mkdtempSync(join(tmpdir(), 'simplysay-badge-diff-'));
  const oldFile = join(folder, 'before');
  const newFile = join(folder, 'after');
  try {
    return Array.from(changes, ([path, content]) => {
      writeFileSync(oldFile, before.get(path));
      writeFileSync(newFile, content);
      const diff = git(['diff', '--no-index', '--no-ext-diff', '--no-color', '--text', '--', oldFile, newFile], { statuses: [0, 1] });
      return `--- a/${path}\n+++ b/${path}\n${diff.slice(diff.indexOf('@@'))}`;
    }).join('\n');
  } finally {
    for (const file of [oldFile, newFile]) {
      try { unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    rmdirSync(folder);
  }
}

export async function publishBadge({ directory = root, head, before, changes, confirm }) {
  if (publishBase(directory) !== head) throw new Error('Main changed during refresh. Run the updater again.');
  if (!await confirm(reviewDiff(before, changes))) return null;
  if (publishBase(directory) !== head) throw new Error('Main changed during review. Run the updater again.');

  const options = { directory };
  const expected = new Map(Array.from(changes, ([path, content]) => [
    path, git(['hash-object', `--path=${path}`, '--stdin'], { ...options, input: content }).trim(),
  ]));
  const paths = [...expected.keys()];
  applyChanges(directory, before, changes);
  git(['commit', '--only', '-m', 'docs: refresh Shilo’s reading stats badge', '--', ...paths], options);
  const commit = git(['rev-parse', 'HEAD'], options).trim();
  const files = git(['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', head, commit], options).split('\0').filter(Boolean);
  if (git(['rev-list', '--parents', '-n', '1', commit], options).trim() !== `${commit} ${head}` ||
      files.length !== paths.length || files.some(path => !expected.has(path) ||
      git(['rev-parse', `${commit}:${path}`], options).trim() !== expected.get(path))) {
    throw new Error(`Commit ${commit} differs from the reviewed badge update. It was not pushed.`);
  }
  try {
    git(['push', '--no-follow-tags', 'origin', `${commit}:${mainRef}`], options);
  } catch (error) {
    throw new Error(`Badge committed locally as ${commit}. ${error.message}\nIf main has not moved, retry with: git push --no-follow-tags origin ${commit}:${mainRef}`);
  }
  return commit;
}

export async function main(args = process.argv.slice(2)) {
  const publish = args.length === 1 && args[0] === '--publish';
  if (args.length && !publish) throw new Error('Usage: node tools/update-stats-badge.mjs [--publish]');
  if (publish && !process.stdin.isTTY) throw new Error('Publish from an interactive terminal so you can review the diff.');
  if (publish) process.stdout.write('Checking that local main matches origin/main.\n');
  const head = publish ? publishBase() : null;

  const now = Date.now();
  const before = new Map(['README.md', notesPath, replayPath, ...Object.keys(themes).map(badgePath)].map(path => [path, readFileSync(local(path), 'utf8')]));
  const oldNotes = before.get(notesPath);
  const snapshot = /<!-- stats-badge:begin -->[\s\S]*?<!-- stats-badge:end -->/;
  const previous = oldNotes.match(snapshot)?.[0];
  if (!previous) throw new Error('The badge section is missing from the results docs.');
  const previousAgents = previous.match(/Agents counted: ([^.]+)\./)?.[1].split(', ') ?? ['Claude Code', 'Codex'];
  process.stdout.write('Reading local chat history and matching comparable prompts.\n');
  const found = await collect({ now });
  const summary = summarize(found.turns);
  const data = badgeData(found, previousAgents, summary);
  process.stdout.write(badgeRefreshReport(found, data, now));
  const output = new Map(Object.entries(themes).map(([theme, colors]) => {
    const symbol = readFileSync(local(`docs/brand/artwork/${colors.mark}`), 'utf8');
    const mark = symbol.match(/<(?:path|circle) [^>]+\/>/g)?.join('');
    if (!mark) throw new Error('The SimplySay mark is missing.');
    return [badgePath(theme), renderBadge(data, theme, now, mark)];
  }));
  // Use the same matched prompts and confidence intervals for both displays.
  const captured = date(now, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const [month, day, year] = captured.split('/');
  const report = render(found, summary, { format: 'md', unicode: true });
  const newline = before.get(replayPath).includes('\r\n') ? '\r\n' : '\n';
  output.set(replayPath, `<!-- captured ${year}-${month}-${day} -->\n\n${report}\n`.replaceAll('\n', newline));
  output.set('README.md', updateBadgeAlt(before.get('README.md'), data, now));
  const scope = data.agents.map(agent => agent === 'Claude' ? 'Claude Code' : agent).join(', ');
  output.set(notesPath, oldNotes.replace(snapshot, () => [
    '<!-- stats-badge:begin -->',
    `Updated ${longDate(now)}. Matched prompts with SimplySay span ${longDate(data.first)} to ${longDate(data.last)}. Agents counted: ${scope}.`,
    '',
    `${number(data.count)} prompts with SimplySay and ${number(data.withoutCount)} without it. ${data.reading}${data.range ? ` (${data.range} estimated range)` : ' (estimate)'}.${data.exactTime ? ` About ${data.exactTime}.` : ''}${data.words ? ` ${data.words}.` : ''}`,
    ...(data.changing ? ['', 'Reply length was already changing before SimplySay. Treat this estimate with care.'] : []),
    '<!-- stats-badge:end -->',
  ].join(oldNotes.includes('\r\n') ? '\r\n' : '\n')));
  const changes = new Map([...output].filter(([path, content]) => before.get(path) !== content));
  if (!changes.size) {
    process.stdout.write('\nNo files changed. The badge is already up to date.\n');
    return;
  }
  process.stdout.write(`\nFiles to update:\n${[...changes.keys()].map(path => `  ${path}`).join('\n')}\n`);
  if (!publish) {
    applyChanges(root, before, changes);
    process.stdout.write('Updated locally. No commit or push.\n');
    return;
  }

  const commit = await publishBadge({ head, before, changes, confirm: async diff => {
    process.stdout.write(`\nProposed changes:\n${diff}`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const approved = (await rl.question('Commit and push this badge update? [y/N] ')).trim().toLowerCase() === 'y';
      if (approved) process.stdout.write('Saving the reviewed update and pushing it to origin/main.\n');
      return approved;
    } finally { rl.close(); }
  } });
  process.stdout.write(commit ? `Published to origin/main in commit ${commit}.\n` : 'Publication cancelled. No files changed.\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { process.stderr.write(`Error: ${error.message}\n`); process.exitCode = 1; });
}
