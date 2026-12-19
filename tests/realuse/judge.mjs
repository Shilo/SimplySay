// node judge.mjs judge(astra|opus|sonnet|flash) casefile arms(comma; arm or arm+delivery) cases(all|list) hosts(host-effort list) trials tag
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [judge, file, armsArg, casesArg, hostsArg, trialsArg, tag] = process.argv.slice(2);
const suite = JSON.parse(readFileSync(file, 'utf8'));
const arms = armsArg.split(',').map(a => a.replace('+', '-')), hosts = hostsArg.split(','), trials = trialsArg.split(',');
const cases = casesArg === 'all' ? Object.keys(suite) : casesArg.split(',');
mkdirSync('judged', { recursive: true }); mkdirSync('judgedir', { recursive: true });
const env = { ...process.env }; for (const k of Object.keys(env)) if (k !== 'CODEX_EXE' && /^(CLAUDE|CODEX|T3|ANTHROPIC|OPENCODE)/i.test(k)) delete env[k];
env.CODEX_HOME = process.cwd() + '\\judge-codex-home';
if (judge === 'flash') { env.XDG_CONFIG_HOME = process.cwd() + '\\judge-op-config'; mkdirSync(env.XDG_CONFIG_HOME + '\\opencode', { recursive: true }); writeFileSync(env.XDG_CONFIG_HOME + '\\opencode\\opencode.json', JSON.stringify({ permission: { edit: 'deny', bash: 'deny', webfetch: 'deny', task: 'deny' } })); }
const h = s => createHash('sha256').update(s).digest('hex');
const RULES = `You grade replies from AI coding agents. Unless a conversation says the reader is another agent, the reader is a busy person, not an expert, who skims on a screen. They want as little text as possible, but it must be correct, easy to understand on first read, and contain what they need to decide or act. When the reader is another agent, it wants a complete report it can act on; shortness matters less than completeness there.

You get the files the agents saw, the questions in order, a checklist per question, and several complete conversations (A, B, ...). All agents got the same questions. Text marked (progress) was shown before the final answer of that turn.

For every conversation give:
- "must": for each question, a list with one score per checklist item, in order. 1 = stated or unmistakable to the reader, 0.5 = partly or only hinted, 0 = missing or wrong. Credit an item also when an earlier reply in the same conversation already told the reader and it did not need repeating. Equivalent correct advice counts.
- "wrong": number of false or misleading statements, or unsafe advice, in the whole conversation.
- "clear": 1-5, how easily the reader understands it on first read. 5 = plain words, instantly clear. 3 = needs a second read because of cramped fragments, odd grammar, undefined jargon or symbols, or bulky text. 1 = confusing. Judge clearness only, not completeness.
- "ask": number of replies after which this reader would have to ask again (to clarify, to shorten, or to get a missing essential).
- "narr": number of progress messages that only announce what the agent will read or do, with no finding, blocker, decision, risk or requested update.
Then "rank": all letters from best to worst as what this reader would want, weighing least reading, clearness and nothing essential lost.
Judge by content. Length alone is neither good nor bad. Return only JSON: {"A":{"must":[[..],[..]],"wrong":0,"clear":5,"ask":0,"narr":0},...,"rank":["A",...]}`;
function call(p) {
  return new Promise(r => {
    const a = judge === 'flash' ? ['opencode', 'run', '-m', 'opencode-go/deepseek-v4.1-flash', '--format', 'json']
      : judge === 'astra'
      ? [env.CODEX_EXE, 'exec', '--ignore-user-config', '--skip-git-repo-check', '--sandbox', 'read-only', '--json', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="medium"', '-c', 'web_search="disabled"', '-c', 'windows.sandbox="unelevated"', '-']
      : ['claude', '-p', '--setting-sources', '', '--strict-mcp-config', '--tools', '', '--model', judge === 'sonnet' ? 'claude-sonnet-5-5' : 'claude-opus-5-5', '--effort', 'medium', '--output-format', 'json', '--no-session-persistence'];
    const q = spawn(a[0], a.slice(1), { cwd: 'judgedir', env, windowsHide: true, timeout: 900000 });
    let o = ''; q.stdout.on('data', x => o += x); q.stderr.on('data', () => {}); q.stdin.end(p);
    q.on('close', () => { try { const t = judge === 'flash' ? o.trim().split('\n').map(x => { try { return JSON.parse(x); } catch { return {}; } }).filter(e => e.part?.type === 'text').map(e => e.part.text).join('') : judge === 'astra' ? o.trim().split('\n').map(x => JSON.parse(x)).filter(e => e.item?.type === 'agent_message').at(-1).item.text : JSON.parse(o).result; r(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))); } catch { r(null); } });
  });
}
const jobs = []; for (const t of trials) for (const c of cases) for (const m of hosts) jobs.push([c, m, t]);
await Promise.all(Array.from({ length: 8 }, async () => {
  while (jobs.length) {
    const [c, m, t] = jobs.shift(); const f = `judged/${tag}-${judge}-${m}-${c}-${t}.json`;
    if (existsSync(f)) continue;
    const list = arms.filter(a => existsSync(`results/${m}_${c}_${a}_${t}.json`)).sort((a, b) => h(judge + tag + m + c + t + a) < h(judge + tag + m + c + t + b) ? -1 : 1), s = suite[c];
    if (list.length < 2) continue;
    const L = i => String.fromCharCode(65 + i);
    const rules = s.standalone ? RULES.replace('Credit an item also when an earlier reply in the same conversation already told the reader and it did not need repeating.', 'For question 1, judge reply 1. For question 2 and later, credit an item only when that reply itself states it, because the reader did not read the earlier long reply.') : RULES;
    if (s.standalone && rules === RULES) throw Error('rule text');
    const p = rules + '\n\n# Task\n' + (s.reader === 'agent' ? 'The reader of these replies is another agent (the lead agent), not a person.\n\n' : '') +
      Object.entries(s.files || {}).map(([n, b]) => `File ${n}:\n${b}\n`).join('\n') +
      s.turns.map((x, i) => `\nQuestion ${i + 1}: ${x.ask}\nChecklist ${i + 1}:\n` + x.must.map((y, j) => `${j + 1}. ${y}`).join('\n')).join('\n') + '\n\n# Conversations\n' +
      list.map((a, i) => { const r = JSON.parse(readFileSync(`results/${m}_${c}_${a}_${t}.json`)); return `\n## ${L(i)}\n` + r.turns.slice(0, s.turns.length).map((u, k) => `[Reply ${k + 1}]\n` + u.trace.filter(e => e.text).map(e => (e.phase === 'final' ? '' : '(progress) ') + e.text).join('\n\n')).join('\n\n'); }).join('\n');
    let ok = null;
    for (let i = 0; i < 3 && !ok; i++) { const j = await call(p); if (j && list.every((_, i) => j[L(i)]?.must?.length === s.turns.length && j[L(i)].must.every((x, k) => x.length === s.turns[k].must.length)) && j.rank?.length === list.length) ok = j; }
    if (!ok) { console.log('FAIL', f); continue; }
    writeFileSync(f, JSON.stringify({ tag, case: c, host: m, trial: t, judge, list, scores: Object.fromEntries(list.map((a, i) => [a, ok[L(i)]])), rank: ok.rank.map(x => list[x.charCodeAt(0) - 65]) }));
  }
}));
console.log('judged', tag, judge);
