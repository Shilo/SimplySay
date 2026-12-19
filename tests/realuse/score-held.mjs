// Per model: words per reply to a person, needed facts kept, clarity and wrong claims, from saved replies and grades. No model calls.
// node tests/realuse/score-held.mjs <tag> <arms>
//   node tests/realuse/score-held.mjs j2-r3 off,g13,j2e,j2f
//   node tests/realuse/score-held.mjs rv-held4 off,g13,tldr0p9b,concisemode,caveman
import { readFileSync } from 'node:fs';
const lines = name => readFileSync(new URL(name, import.meta.url), 'utf8').trim().split('\n').map(s => JSON.parse(s));
const [tag, armsArg] = process.argv.slice(2); const arms = armsArg.split(',');
const suite = Object.assign(...['cases-held4.json', 'cases-held5.json', 'cases-held6.json'].map(f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))));
const W = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
const obs = new Map(lines('observations.jsonl').filter(r => suite[r.scenario] && r.delivery === 'route').map(r => [[r.host + '-' + r.effort, r.scenario, r.arm, r.trial].join('_'), r]));
const S = {};
for (const j of lines('judgments.jsonl').filter(j => j.tag === tag)) for (const a of arms) {
  const s = j.scores[a], r = obs.get([j.host, j.case, a, j.trial].join('_')); if (!s || !r) continue;
  const o = (S[j.host] ??= {})[a] ??= { k: [], w: [], cl: [], wr: [] };
  o.k.push(...s.must.flat()); o.cl.push(s.clear); o.wr.push(s.wrong);
  if (suite[j.case].reader !== 'agent') for (const u of r.turns) o.w.push(W(u.trace.filter(e => e.text).at(-1).text)); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length;
for (const [h, A] of Object.entries(S)) for (const a of arms) { const o = A[a]; if (!o) continue;
  console.log(h.padEnd(14), a.padEnd(12), 'words', m(o.w).toFixed(0).padStart(4), 'facts', (100 * m(o.k)).toFixed(1).padStart(5), 'clear', m(o.cl).toFixed(2), 'wrong', m(o.wr).toFixed(2), 'n', o.cl.length); }
