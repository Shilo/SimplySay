// Words and must-keep items per shortened reply (replies 2 and 3), from the saved replies and grades. No model calls.
// node tests/realuse/score-shorter.mjs <tag[,tag]> <arms>
//   node tests/realuse/score-shorter.mjs sh2-r3 j1plain,sv6,sv7
//   node tests/realuse/score-shorter.mjs sh2-fresh j1plain,hand,sv7
import { readFileSync } from 'node:fs';
const lines = name => readFileSync(new URL(name, import.meta.url), 'utf8').trim().split('\n').map(s => JSON.parse(s));
const [tagArg, armsArg] = process.argv.slice(2); const tags = tagArg.split(','), arms = armsArg.split(',');
const W = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
const obs = new Map(lines('observations.jsonl').map(r => [[r.host + '-' + r.effort, r.scenario, r.arm, r.trial].join('_'), r]));
const S = {};
for (const j of lines('judgments.jsonl').filter(j => tags.includes(j.tag))) for (const a of arms) {
  const s = j.scores[a], r = obs.get([j.host, j.case, a, j.trial].join('_')); if (!s || !r) continue;
  for (const host of ['all', j.host]) { const o = (S[a] ??= {})[host] ??= { q2: [], q3: [], w2: [], w3: [], cl: [], wr: [] };
    o.q2.push(...s.must[1]); o.q3.push(...s.must[2]); o.cl.push(s.clear); o.wr.push(s.wrong);
    o.w2.push(W(r.turns[1].trace.filter(e => e.text).at(-1).text)); o.w3.push(W(r.turns[2].trace.filter(e => e.text).at(-1).text)); } }
const m = a => a.reduce((x, y) => x + y, 0) / a.length;
for (const host of Object.keys(S[arms[0]] ?? {})) for (const a of arms) { const o = S[a]?.[host]; if (!o) continue;
  console.log(host.padEnd(13), a.padEnd(8), 'reply 2 words', m(o.w2).toFixed(0).padStart(4), 'kept', (100 * m(o.q2)).toFixed(1).padStart(5), '| reply 3 words', m(o.w3).toFixed(0).padStart(4), 'kept', (100 * m(o.q3)).toFixed(1).padStart(5), '| clear', m(o.cl).toFixed(2), 'wrong', m(o.wr).toFixed(2)); }
