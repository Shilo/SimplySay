// Practical facts kept (items labelled P in practical-labels.json), all facts, words as % of no skill, clarity, wrong claims
// and reply style (words per sentence, % of sentences over 20 words, passive %, bold labels per reply). Opus grades only. No model calls.
// node tests/realuse/score-practical.mjs <tag[,tag]> <arms> [follow] [hosts]
//   node tests/realuse/score-practical.mjs h4 off,i1,g13
//   node tests/realuse/score-practical.mjs sh3-fresh3 j1plain,sv8 follow    (replies 2 and 3 only, for /shorter cases)
import { readFileSync } from 'node:fs';
const read = n => readFileSync(new URL(n, import.meta.url), 'utf8');
const lines = n => read(n).trim().split('\n').map(s => JSON.parse(s));
const [tagArg, armsArg, mode, hostArg] = process.argv.slice(2); const tags = tagArg.split(','), arms = armsArg.split(','), follow = mode === 'follow';
const labels = JSON.parse(read('practical-labels.json'));
const suites = Object.fromEntries(Object.keys(labels).map(f => [f, JSON.parse(read(f))]));
// Pick the case file whose checklist has the same shape as the grade.
const find = (c, must) => Object.keys(labels).find(f => labels[f][c] && labels[f][c].length === must.length && must.every((m, i) => labels[f][c][i].length === m.length));
const text = u => u.trace.filter(e => e.text).at(-1).text;
const W = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
const sentences = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').split(/(?<=[.!?])\s+|\n+/).map(s => s.replace(/^\s*([-*>#]+|\d+[.)])\s*/, '').trim()).filter(s => W(s) > 0);
const passive = /\b(is|are|was|were|be|been|being|gets?|got)\s+(\w+ly\s+)?\w+(ed|en)\b/i;
const label = /\*\*[^*\n]{1,40}\*\*\s*[:—-]|^#+\s/gm;
const obs = new Map(lines('observations.jsonl').map(r => [[r.host + '-' + r.effort, r.scenario, r.arm, r.trial].join('_'), r]));
const S = {}; let skipped = 0;
for (const j of lines('judgments.jsonl').filter(j => tags.includes(j.tag) && j.judge === 'opus' && (!hostArg || hostArg.split(',').includes(j.host)))) for (const a of arms) {
  const s = j.scores[a], r = obs.get([j.host, j.case, a, j.trial].join('_')); if (!s || !r) continue;
  const f = find(j.case, s.must); if (!f) { skipped++; continue; }
  const lab = labels[f][j.case], person = suites[f][j.case].reader !== 'agent';
  const o = (S[j.host] ??= {})[a] ??= { p: [], k: [], w: [], cl: [], wr: [], wps: [], long: [], pas: [], lab: [] };
  s.must.forEach((m, i) => { if (follow && i === 0) return; m.forEach((x, k) => { o.k.push(x); if (lab[i][k] === 'P') o.p.push(x); }); });
  o.cl.push(s.clear); o.wr.push(s.wrong);
  if (person) r.turns.slice(0, s.must.length).forEach((u, i) => { if (follow && i === 0) return; const t = text(u), ss = sentences(t);
    o.w.push(W(t)); o.lab.push((t.match(label) || []).length);
    for (const x of ss) { o.wps.push(W(x)); o.long.push(W(x) > 20 ? 1 : 0); o.pas.push(passive.test(x) ? 1 : 0); } });
}
const m = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
if (skipped) console.log('grades with no matching checklist:', skipped);
console.log('host'.padEnd(14), 'arm'.padEnd(12), 'words  %off  practical  all   clear wrong  w/sent long% pass% labels n');
for (const [h, A] of Object.entries(S)) { const base = A.off ?? A.j1plain; for (const a of arms) { const o = A[a]; if (!o) continue;
  console.log(h.padEnd(14), a.padEnd(12), m(o.w).toFixed(0).padStart(5), (base ? (100 * m(o.w) / m(base.w)).toFixed(0) + '%' : '-').padStart(5),
    (100 * m(o.p)).toFixed(1).padStart(9), (100 * m(o.k)).toFixed(1).padStart(6), m(o.cl).toFixed(2).padStart(6), m(o.wr).toFixed(2).padStart(5),
    m(o.wps).toFixed(1).padStart(7), (100 * m(o.long)).toFixed(0).padStart(5), (100 * m(o.pas)).toFixed(0).padStart(5), m(o.lab).toFixed(1).padStart(6), String(o.cl.length).padStart(3)); } }
