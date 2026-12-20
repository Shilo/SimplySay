// Replay saved synthetic conversations without calling a model. Check coverage separately from length.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { cases, replies } = JSON.parse(readFileSync(new URL('./expand.json', import.meta.url)));
const count = s => s.trim().split(/\s+/).length;
const checks = {
  decision: [/Elm/i, /84/, /910/, /980/, /65/, /Thursday/i, /noon|12:00/i],
  field: [/north/i, /west/i, /rail/i, /10/, /June 7|7 June/i, /June 8|8 June/i, /greenhouse/i],
  handoff: [/E17/i, /36/, /staging/i, /concurrent|parallel|simultaneous/i, /Jo\b/, /16:00|4:?00 ?pm|4 pm/i, /Monday/i, /latency/i, /production/i, /on conflict/i],
  teach: [/ETag/i, /If-None-Match/i, /304/, /200|new (response|body|copy)|full (response|body)/i, /fresh|max-age/i],
};

console.log('Model / case | normal | SimplySay | expanded with SimplySay | expanded alone');
for (const model of ['sol-medium', 'opus-medium', 'flash-low']) {
  for (const [name, patterns] of Object.entries(checks)) {
    const pair = ['off', 'master'].map(arm => {
      const key = [model, name, arm].join('_');
      const turns = replies[key];
      assert.equal(turns.length, cases[name].turns.length, key);
      const [initial, expanded, next] = turns.slice(-3);
      const missing = patterns.filter(pattern => !pattern.test(expanded));
      if (missing.length) console.warn(key, 'Review missing terms', missing);
      if (count(expanded) <= count(initial)) console.warn(key, 'Review length');
      if (name === 'handoff') {
        assert.doesNotMatch(expanded, /museum/i, key);
        assert.equal(next.trim(), 'Jo', key);
      }
      return [count(initial), count(expanded)];
    });
    const [[normal, alone], [short, restored]] = pair;
    console.log([model + ' / ' + name, normal, short, restored, alone].join(' | '));
  }
}
