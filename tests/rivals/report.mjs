// Recount the comparison from the saved replies and judgments. No model calls.
// node tests/rivals/report.mjs [round] [arms]
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const lines = name => read(name).trim().split('\n').map(s => JSON.parse(s));
const replies = lines('observations.jsonl'), judged = lines('judgments.jsonl');
const round = process.argv[2] || 'f2';
const grades = judged.filter(j => j.round === round);
const arms = process.argv[3]?.split(',') || [...new Set(grades.flatMap(j => j.list))].sort();
const words = t => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
const sessions = new Set(grades.map(j => [j.host, j.case, +j.trial].join()));
const total = (arm, host) => {
  let n = 0, turns = 0;
  for (const r of replies) if (r.arm === arm && (!host || r.host === host) && sessions.has([r.host, r.scenario, r.trial].join()))
    for (const t of r.turns) { turns++; for (const m of t) n += words(m.text); }
  return [n, turns];
};
const hosts = [...new Set(grades.map(j => j.host))].sort();
console.log('model  arm            words/reply  saved  facts  clear  wrong  ask  rank');
for (const host of [undefined, ...hosts]) for (const arm of arms) {
  const [n, turns] = total(arm, host), [base] = total('off', host);
  const js = grades.filter(j => j.scores[arm] && (!host || j.host === host));
  if (!js.length) continue;
  const items = js.flatMap(j => j.scores[arm].must.flat()), mean = f => js.reduce((s, j) => s + f(j), 0) / js.length;
  console.log((host || 'all').padEnd(6), arm.padEnd(16), (n / turns).toFixed(1).padStart(8),
    (base ? (100 * (1 - n / base)).toFixed(1) : '-').padStart(8), (100 * items.reduce((a, b) => a + b, 0) / items.length).toFixed(1).padStart(6),
    mean(j => j.scores[arm].clear).toFixed(2).padStart(6), mean(j => j.scores[arm].wrong).toFixed(2).padStart(6),
    mean(j => j.scores[arm].ask).toFixed(2).padStart(5), mean(j => j.rank.indexOf(arm) + 1).toFixed(2).padStart(5));
}
