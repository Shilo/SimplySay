// Recount the real-use regression tests from the saved replies and grades. No model calls.
// node tests/realuse/report.mjs [dev|held] [tag] [arms]
//   node tests/realuse/report.mjs held held off,i1,c3
//   node tests/realuse/report.mjs dev dev3 off,i1,c1,c3,c5,c6,c7
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const lines = name => read(name).trim().split('\n').map(s => JSON.parse(s));
const [set = 'held', tag = set, armsArg] = process.argv.slice(2);
const suite = JSON.parse(read(`cases-${set}.json`));
const words = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
const res = lines('observations.jsonl').filter(r => suite[r.scenario]);
for (const r of res) { r.armKey = r.delivery === 'route' ? r.arm : r.arm + '-' + r.delivery; r.he = r.host + '-' + r.effort; }
const judged = lines('judgments.jsonl').filter(j => j.tag === tag);
const arms = armsArg ? armsArg.split(',') : [...new Set(judged.flatMap(j => j.list))].sort();
const hes = [...new Set(res.map(r => r.he))].sort();
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
const fx = (x, d = 1) => Number.isFinite(x) ? x.toFixed(d) : '-';
const heading = t => /^#{1,6} \S/m.test(t) || /^\*\*[^*\n]{2,60}\*\*:?\s*$/m.test(t);
console.log('model         arms           runs  words  updates  headings | facts  facts(person) facts(agent)  clear  wrong   ask  rank');
for (const he of [undefined, ...hes]) for (const arm of arms) {
  const rs = res.filter(r => r.armKey === arm && (!he || r.he === he)); if (!rs.length) continue;
  const own = rs.flatMap(r => suite[r.scenario].reader === 'agent' ? [] : r.turns);
  const finals = own.map(t => t.trace.filter(e => e.text).at(-1).text);
  const shown = own.map(t => t.trace.filter(e => e.text).reduce((s, e) => s + words(e.text), 0));
  const prog = own.map(t => t.trace.filter(e => e.text && e.phase !== 'final').length);
  const js = judged.filter(j => j.scores[arm] && (!he || j.host === he));
  const items = f => js.filter(f).flatMap(j => j.scores[arm].must.flat());
  const pct = a => a.length ? 100 * mean(a) : NaN;
  console.log((he || 'all').padEnd(13), arm.padEnd(14), String(rs.length).padStart(4), fx(mean(shown)).padStart(6), fx(mean(prog), 2).padStart(8),
    fx(100 * mean(finals.map(heading)), 0).padStart(9), ' |', fx(pct(items(() => true))).padStart(6),
    fx(pct(items(j => suite[j.case].reader !== 'agent'))).padStart(13), fx(pct(items(j => suite[j.case].reader === 'agent'))).padStart(12),
    fx(mean(js.map(j => j.scores[arm].clear)), 2).padStart(6), fx(mean(js.map(j => j.scores[arm].wrong)), 2).padStart(6),
    fx(mean(js.map(j => j.scores[arm].ask)), 2).padStart(5), fx(mean(js.map(j => j.rank.indexOf(arm) + 1)), 2).padStart(5));
}
