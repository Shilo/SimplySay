// Label each must-keep item as practical (P) or detail (D) with Claude Opus. Paid model calls. Writes practical-labels.json.
// node tests/realuse/label-practical.mjs   (run from an empty folder outside every project, with the case files beside it)
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const FILES = ['cases-held2.json', 'cases-held3.json', 'cases-held4.json', 'cases-held5.json', 'cases-held6.json',
  'cases-shorter-t1.json', 'cases-shorter-fu.json', 'cases-shorter2-fu.json', 'cases-shorter3-fu.json'];
export const RUBRIC = `You sort checklist items for replies from AI coding agents to a busy person who is not an expert.

For each item ask one question: "Would this person act differently, or be hurt, if they did not know this?"
- P (practical): yes. Something they must do, decide or watch out for; a deadline or date for that; a failure, risk or limit that affects them; an exact command, link, name or number they need to act; the direct answer to what they asked.
- D (detail): no. The reason behind a finding, what was checked and is fine, how sure the agent is, how the work was done, background, history, or extra explanation. These are D unless knowing them changes what the person does.
Be strict. When an item mixes both, label it by its main point. Do not label an item P only because it is true or interesting.

Return only JSON: {"<case>":[["P","D",...],...],...} with one list per question and one label per item, in order.`;
const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX|T3|ANTHROPIC|OPENCODE)/i.test(k)) delete env[k];
const call = p => new Promise(r => {
  const q = spawn('claude', ['-p', '--setting-sources', '', '--strict-mcp-config', '--tools', '', '--model', 'claude-opus-5-5', '--effort', 'medium', '--output-format', 'json', '--no-session-persistence'], { env, windowsHide: true, timeout: 900000 });
  let o = ''; q.stdout.on('data', x => o += x); q.stdin.end(p);
  q.on('close', () => { try { const t = JSON.parse(o).result; r(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))); } catch { r(null); } });
});
const out = existsSync('practical-labels.json') ? JSON.parse(readFileSync('practical-labels.json', 'utf8')) : {};
await Promise.all(FILES.filter(f => !out[f]).map(async f => {
  const suite = JSON.parse(readFileSync(f, 'utf8'));
  const cases = Object.entries(suite).filter(([, v]) => v.turns?.some(t => t.must?.length));
  const p = RUBRIC + '\n\n# Items\n' + cases.map(([c, v]) => `\n## ${c}` + (v.reader === 'agent' ? ' (reader is another agent)' : '') + '\n' +
    v.turns.map((t, i) => `Question ${i + 1}: ${t.ask}\n` + (t.must || []).map((m, j) => `  ${j + 1}. ${m}`).join('\n')).join('\n')).join('\n');
  for (let i = 0; i < 3; i++) {
    const j = await call(p);
    if (j && cases.every(([c, v]) => j[c]?.length === v.turns.length && v.turns.every((t, k) => j[c][k].length === (t.must || []).length && j[c][k].every(x => x === 'P' || x === 'D')))) { out[f] = j; break; }
  }
  console.log(out[f] ? 'ok' : 'FAIL', f);
}));
writeFileSync('practical-labels.json', JSON.stringify(out, null, 1) + '\n');
