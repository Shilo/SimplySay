import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  collect, duration, matchGroups, MIN_SESSIONS, MIN_WITH, percentText, READING_RATE,
  shownMinutes, shownWords, summarize, timeComparison,
} from '../skills/simplysay-stats/stats.mjs';

const root = new URL('../', import.meta.url);
const notesPath = 'docs/real-use-results.md';
const badgePath = theme => `docs/brand/shilo-stats-${theme}.svg`;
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

export function badgeData(found, previousAgents = []) {
  const summary = summarize(found.turns);
  const agents = summary.hosts.filter(host => host.count > 0).map(host => host.host);
  const included = new Set([...agents, ...previousAgents]);
  const affected = [
    ...(found.late ?? []), ...(found.problems ?? []).map(([agent]) => agent),
    ...(found.sqliteMissing ?? []), ...(found.walUnread ?? []), ...(found.receiptHosts ?? []),
    ...(found.zstSkipped ? ['Codex'] : []),
  ];
  if (affected.some(agent => included.has(agent)) || found.capped?.length || found.windowCut || found.days || found.receiptDamaged) {
    throw new Error('Stats could not read the full history for the badge. The badge was left alone.');
  }
  if (!summary.overall || summary.overall.count < MIN_WITH || summary.overall.sessions < MIN_SESSIONS) {
    throw new Error('Not enough comparable chats. The badge was left alone.');
  }
  const { count, withoutCount, withoutWords, withWords, low, high, percent } = summary.overall;
  const matched = matchGroups(found.turns);
  const first = Math.min(...matched.map(group => group.first));
  let last = first;
  for (const group of matched) for (const turn of group.on) last = Math.max(last, turn.at);
  const ranged = Number.isFinite(low) && Number.isFinite(high) && low !== high;
  const clear = !ranged || low > 0 || high < 0;
  const remaining = 100 - percent;
  const reading = !clear ? 'No clear change' : Number.isFinite(remaining) ? `${percentText(remaining)}% reading time` : 'More reading time';
  const range = ranged ? `${percentText(100 - high)}–${percentText(100 - low)}%` : '';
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
  const reading = data.reading + (data.range ? ` (${data.range} estimated)` : '');
  return `${title}: ${[reading, data.exactTime ?? data.time, data.words].filter(Boolean).join(', ')}.`;
}

export function updateBadgeAlt(readme, data, now) {
  const badge = /(<img src="docs\/brand\/shilo-stats-light\.svg"[^>]*\balt=")[^"]*(")/;
  if (!badge.test(readme)) throw new Error('The badge image is missing from the README.');
  return readme.replace(badge, (_match, start, end) => start + escape(badgeAlt(data, now)) + end);
}

function badgeComparison(fun, ink) {
  const [lead, activity = '', tail = ''] = fun.replace(/\.$/, '').split('**');
  const shorterLead = lead.replace(/^Enough time /, 'Time ');
  const withoutTripCount = activity.replace(/ [\d.,e+]+ times$/, '');
  for (const [prefix, subject] of [[lead, activity], [shorterLead, activity], [shorterLead, withoutTripCount]]) {
    if (textWidth(prefix + tail) + textWidth(subject, 16, true) <= textArea) {
      const bold = subject ? `<tspan fill="${ink}" font-weight="700">${escape(subject)}</tspan>` : '';
      return escape(prefix) + bold + escape(tail);
    }
  }
  return '';
}

export function renderBadge(data, theme, now, mark) {
  const { background, edge, ink, muted, empty } = themes[theme];
  const comparison = badgeComparison(data.fun, ink);
  const separateTime = data.time && metricRowWidth(data.reading, data.time) > textArea;
  const offset = separateTime ? 29 : 0;
  const height = 108 + offset + (comparison ? 37 : 0);
  const fun = comparison ? `    <path d="M15 ${110 + offset}H365" fill="none" stroke="${empty}"/>
    <text x="15" y="${132 + offset}" fill="${muted}">${comparison}</text>` : '';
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
${fun}
  </g>
  <g>
${cells}
  </g>
</svg>
`;
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error(`Git ${args[0]} failed. Check the repository before retrying.`);
  return result.stdout;
}

export async function main(args = process.argv.slice(2)) {
  const publish = args.length === 1 && args[0] === '--publish';
  if (args.length && !publish) throw new Error('Usage: node tools/update-stats-badge.mjs [--publish]');
  if (publish && (git(['branch', '--show-current']).trim() !== 'main' || git(['status', '--porcelain']).trim())) {
    throw new Error('Publish from a clean main branch.');
  }

  const now = Date.now();
  const oldNotes = readFileSync(local(notesPath), 'utf8');
  const snapshot = /<!-- stats-badge:begin -->[\s\S]*?<!-- stats-badge:end -->/;
  const previous = oldNotes.match(snapshot)?.[0];
  if (!previous) throw new Error('The badge section is missing from the results docs.');
  const previousAgents = previous.match(/Agents counted: ([^.]+)\./)?.[1].split(', ') ?? ['Claude Code', 'Codex'];
  const found = await collect({ now, othersAll: true, othersDeadline: 60_000 });
  for (const [agent, count, unit] of found.skipped ?? []) {
    process.stdout.write(`Skipped ${agent}: ${count} unreadable ${unit}${count === 1 ? '' : 's'}.\n`);
  }
  for (const [label, names] of [
    ['Timed out', found.late], ['Could not read', found.problems?.map(([agent]) => agent)],
    ['Part of store unreadable', found.partProblems], ['Needs a newer Node', found.sqliteMissing],
    ['Unflushed database changes', found.walUnread], ['Setup record damaged', found.receiptHosts],
    ['No comparison', [...new Set([...(found.unsupported ?? []), ...(found.notSplit ?? [])])]],
  ]) if (names?.length) process.stdout.write(`${label}: ${names.join(', ')}.\n`);
  const data = badgeData(found, previousAgents);
  const output = new Map(Object.entries(themes).map(([theme, colors]) => {
    const symbol = readFileSync(local(`docs/brand/artwork/${colors.mark}`), 'utf8');
    const mark = symbol.match(/<(?:path|circle) [^>]+\/>/g)?.join('');
    if (!mark) throw new Error('The SimplySay mark is missing.');
    return [badgePath(theme), renderBadge(data, theme, now, mark)];
  }));
  output.set('README.md', updateBadgeAlt(readFileSync(local('README.md'), 'utf8'), data, now));
  const scope = data.agents.map(agent => agent === 'Claude' ? 'Claude Code' : agent).join(', ');
  output.set(notesPath, oldNotes.replace(snapshot, () => [
    '<!-- stats-badge:begin -->',
    `Updated ${longDate(now)}. Matched prompts with SimplySay span ${longDate(data.first)} to ${longDate(data.last)}. Agents counted: ${scope}.`,
    '',
    `${number(data.count)} prompts with SimplySay and ${number(data.withoutCount)} without it. ${data.reading}${data.range ? ` (${data.range} estimated range)` : ''}.${data.exactTime ? ` About ${data.exactTime}.` : ''}${data.words ? ` ${data.words}.` : ''}`,
    ...(data.changing ? ['', 'Reply length was already changing before SimplySay. Treat this estimate with care.'] : []),
    '<!-- stats-badge:end -->',
  ].join(oldNotes.includes('\r\n') ? '\r\n' : '\n')));
  const paths = [...output.keys()];
  for (const [path, content] of output) writeFileSync(local(path), content);
  if (!publish) {
    process.stdout.write('Badge files and notes updated locally.\n');
    return;
  }

  const diff = git(['diff', '--', ...paths]);
  if (!diff) return;
  process.stdout.write(diff);
  if (!process.stdin.isTTY) throw new Error('Review and approve the diff in an interactive terminal.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if ((await rl.question('Commit and push this badge update? [y/N] ')).toLowerCase() !== 'y') return;
  } finally { rl.close(); }
  if (git(['diff', '--', ...paths]) !== diff || git(['diff', '--cached']).trim()) throw new Error('The Git diff changed during review.');
  git(['add', '--', ...paths]);
  git(['commit', '-m', 'docs: refresh Shilo’s reading stats badge']);
  git(['push', 'origin', 'HEAD:main']);
  process.stdout.write('Badge update pushed.\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
