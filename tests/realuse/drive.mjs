// node drive.mjs hosts(host:effort,..) casefile arms cases trials
import { spawn } from 'node:child_process';
import { existsSync, appendFileSync, readFileSync } from 'node:fs';
const [hosts, file, arms, cases, trials] = process.argv.slice(2);
const allCases = cases === 'all' ? Object.keys(JSON.parse(readFileSync(file, 'utf8'))) : cases.split(',');
const limit = { sol: 6, astra: 6, opus: 5, sonnet: 4, haiku: 4, flash: 8 };
const once = k => new Promise(r => { const p = spawn('node', ['live.mjs', ...k], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', x => o += x); p.stderr.on('data', x => o += x); p.on('close', c => r([c, o])); });
await Promise.all(hosts.split(',').map(async he => {
  const q = []; for (const t of trials.split(',')) for (const c of allCases) for (const a of arms.split(',')) q.push([he, file, c, a, t]);
  let done = 0, bad = 0;
  await Promise.all(Array.from({ length: limit[he.split(':')[0]] }, async () => {
    while (q.length) {
      const k = q.shift(); const n = [k[0].replace(':', '-'), k[2], k[3].replace('+', '-'), k[4]].join('_');
      if (existsSync(`results/${n}.json`)) { done++; continue; }
      let ok = false;
      for (let i = 0; i < 3 && !ok; i++) { const [c, o] = await once(k); ok = c === 0; if (!ok) appendFileSync('failures.log', new Date().toISOString() + ' ' + n + ' ' + ((o.match(/Error: .*/) || [o.slice(-300)])[0]) + '\n'); }
      ok ? done++ : bad++;
    }
  }));
  console.log(he, 'done', done, 'failed', bad);
}));
