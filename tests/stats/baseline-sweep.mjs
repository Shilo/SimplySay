// Baseline check on synthetic histories (docs/stats-command.md, "Baseline window"). Run: node tests/stats/baseline-sweep.mjs
// The true effect is 50% fewer words, against the level just before the start date. Compares the result with a
// full scan of all history without SimplySay, checks the 95% range covers the truth, and shows the placebo check.
const { summarize } = await import('../../skills/simplysay-stats/stats.mjs');
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const lognormal = (mu, sigma) => { const u = random() || 1e-9, v = random(); return mu * Math.exp(sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) - sigma * sigma / 2); };
const day = 864e5;
// Level of the replies before the start date, for t from 0 (90 days before) to 1 (the start date).
const shapes = {
  stable: { before: () => 1 },
  drift: { before: t => 1.2 - 0.4 * t },
  step: { before: t => t < 0.5 ? 1.3 : 0.9 },
  heavyTail: { before: () => 1, sigma: 1.2 },
  lateStep: { before: t => t < 0.9 ? 1.4 : 1 }, // a change 9 days before the start: no window can separate it
};
const fullScan = turns => {
  const on = turns.filter(t => t.on), off = turns.filter(t => !t.on);
  const mean = list => list.reduce((sum, t) => sum + t.read, 0) / list.length;
  return (1 - mean(on) / mean(off)) * 100;
};
console.log('shape      | size | full scan | this command | range covers 50 | range width | placebo warns');
for (const [name, shape] of Object.entries(shapes)) for (const [nOff, nOn] of [[300, 60], [3000, 400]]) {
  const r = { full: 0, window: 0, cover: 0, width: 0, warn: 0 };
  const reps = 40;
  for (let rep = 0; rep < reps; rep++) {
    const turns = [];
    let session = 0;
    for (let i = 0; i < nOff; i++) { if (i % 8 === 0) session++; const t = i / nOff; turns.push({ host: 'X', model: 'a', tools: 1, session, on: false, at: t * 90 * day, read: lognormal(250 * shape.before(t), shape.sigma ?? 0.7) }); }
    for (let i = 0; i < nOn; i++) { if (i % 8 === 0) session++; turns.push({ host: 'X', model: 'a', tools: 1, session, on: true, at: (90 + 30 * i / nOn) * day, read: lognormal(125 * shape.before(1), shape.sigma ?? 0.7) }); }
    const summary = summarize(turns);
    r.full += fullScan(turns) / reps;
    r.window += summary.overall.percent / reps;
    if (summary.overall.low <= 50 && 50 <= summary.overall.high) r.cover += 100 / reps;
    r.width += (summary.overall.high - summary.overall.low) / reps;
    if (summary.changing) r.warn += 100 / reps;
  }
  console.log([name.padEnd(10), String(nOff).padStart(4), r.full.toFixed(1).padStart(9), r.window.toFixed(1).padStart(12), `${r.cover.toFixed(0)}%`.padStart(15), r.width.toFixed(1).padStart(11), `${r.warn.toFixed(0)}%`.padStart(13)].join(' | '));
}
