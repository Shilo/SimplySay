// Sample-cap sweep on synthetic histories (docs/stats-command.md, "Why there is no sample cap"). Run: node tests/stats/cap-sweep.mjs
const m = await import('../../skills/simplysay-stats/stats.mjs');
const CAPS = [25, 50, 100, 200, 400];
// Per group: the N newest "with" prompts and the N "without" prompts nearest to the group's first "with" prompt.
export function cap(turns, n) {
  const groups = new Map();
  for (const t of turns) { const k = [t.host, t.model, t.kind].join('|'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const out = [];
  for (const list of groups.values()) {
    const on = list.filter(t => t.on).sort((a, b) => b.at - a.at);
    if (!on.length) continue;
    const first = Math.min(...on.map(t => t.at));
    const off = list.filter(t => !t.on).sort((a, b) => Math.abs(a.at - first) - Math.abs(b.at - first));
    out.push(...on.slice(0, n), ...off.slice(0, n));
  }
  return out;
}
const pct = s => s.overall ? (1 - s.overall.withWords / s.overall.withoutWords) * 100 : NaN;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const lognormal = (mu, sigma) => { const u = rnd() || 1e-9, v = rnd(); return mu * Math.exp(sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) - sigma * sigma / 2); };
const day = 864e5;
// shape(t in 0..1 before install) -> mean words; groups: [model, kind, share, base, ratio]
const shapes = {
  stable: { before: () => 1, groups: [['a', 'task', 1, 250, 0.5]] },
  drift: { before: t => 1.2 - 0.4 * t, groups: [['a', 'task', 1, 250, 0.5]] },
  step: { before: t => t < 0.5 ? 1.3 : 0.9, groups: [['a', 'task', 1, 250, 0.5]] },
  heavyTail: { before: () => 1, sigma: 1.2, groups: [['a', 'task', 1, 250, 0.5]] },
  mixed: { before: () => 1, groups: [['a', 'task', 0.5, 300, 0.5], ['a', 'question', 0.2, 140, 0.8], ['b', 'task', 0.3, 120, 0.4]] },
  mixedDrift: { before: t => 1.15 - 0.3 * t, groups: [['a', 'task', 0.5, 300, 0.5], ['a', 'question', 0.2, 140, 0.8], ['b', 'task', 0.3, 120, 0.4]] },
};
const sizes = { small: [300, 60], medium: [3000, 400], large: [20000, 3000] };
function history(shape, [nOff, nOn]) {
  const turns = [];
  for (const [model, kind, share, base, ratio] of shape.groups) {
    for (let i = 0; i < nOff * share; i++) { const t = rnd(); turns.push({ host: 'X', model, kind, on: false, at: t * 90 * day, read: Math.round(lognormal(base * shape.before(t), shape.sigma ?? 0.7)) }); }
    for (let i = 0; i < nOn * share; i++) turns.push({ host: 'X', model, kind, on: true, at: (90 + 30 * rnd()) * day, read: Math.round(lognormal(base * shape.before(1) * ratio, shape.sigma ?? 0.7)) });
  }
  return turns;
}
const rows = [];
for (const [sname, shape] of Object.entries(shapes)) for (const [zname, size] of Object.entries(sizes)) {
  const dev = CAPS.map(() => []);
  for (let rep = 0; rep < 20; rep++) {
    const turns = history(shape, size); const full = pct(m.summarize(turns));
    CAPS.forEach((c, i) => dev[i].push(Math.abs(pct(m.summarize(cap(turns, c))) - full)));
  }
  rows.push([sname, zname, ...dev.map(d => { d.sort((a, b) => a - b); return `${(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1)}/${d[Math.floor(d.length * 0.9)].toFixed(1)}`; })]);
}
console.log('shape | size | ' + CAPS.map(c => 'cap ' + c).join(' | ') + '   (mean/90th percentile distance from full scan, points)');
for (const r of rows) console.log(r.join(' | '));
