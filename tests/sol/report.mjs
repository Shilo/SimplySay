// Replay saved measurements only. Never execute model-generated code here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const { runs, activation, skillSha256, model } = JSON.parse(read('observations.json'));
const artifacts = JSON.parse(read('artifacts.json'));
const skill = read('../../skills/simplysay/SKILL.md').replace(/\r\n/g, '\n');
const same = createHash('sha256').update(skill).digest('hex') === skillSha256;
console.log(`Saved ${model} observations. Current skill ${same ? 'matches' : 'DIFFERS FROM'} the measured version.`);

const pairs = [
  ['decision', 'AB', 'XY'],
  ['followup', 'AB', 'XY'],
  ['diagnosis', 'AB', 'XY'],
  ['workflow', 'AB', 'LM'],
  ['coverage', 'G', 'N'],
  ['transfer', 'A', 'X'],
];

function words(messages) {
  return messages.join(' ').replace(/\]\(OUTPUT\/[^)]*\)/g, ']')
    .split(/\s+/u).filter(part => /[\p{L}\p{N}]/u.test(part)).length;
}

function measure(name, ids, version) {
  const messages = [];
  const openings = [];
  for (const id of ids) {
    const run = runs[name + id];
    assert.equal(run.version, version);
    assert.equal(run.via, undefined);
    messages.push(...run.messages);
    openings.push(...run.messages.slice(0, -1));
  }
  return { all: words(messages), progress: words(openings) };
}

const rows = pairs.map(([name, off, on]) => {
  assert.equal(off.length, on.length);
  const a = measure(name, off, 'absent');
  const b = measure(name, on, 'last');
  return { name, pairs: off.length, off: a.all, on: b.all, progressOff: a.progress, progressOn: b.progress };
});
const sum = field => rows.reduce((n, row) => n + row[field], 0);
const totals = Object.fromEntries(Object.keys(rows[0]).slice(1).map(key => [key, sum(key)]));
console.table([...rows, { name: 'Total', ...totals }]);
console.log(`Separate file invocation on transfer: ${words(runs.transferP.messages)} words including the opening.`);

assert.equal(activation.removedAgain.message, 'ABSENT');
for (const key of ['machineE', 'machineX']) {
  const { messages } = runs[key];
  assert.equal(messages.length, 1);
  const data = JSON.parse(messages[0]);
  assert.deepEqual(Object.keys(data), ['ticket', 'tags', 'note']);
  assert.deepEqual(data, {
    ticket: '00042', tags: ['checked', 'pending review'],
    note: 'Thank you for your help.  Please keep both sentences.',
  });
}
for (const id of Object.keys(runs)) {
  if (id.startsWith('workflow')) {
    const files = artifacts[id];
    assert.deepEqual(JSON.parse(files['counts.json']), { confirmed: 34, needed: 40, shortfall: 6 });
    assert.equal(files['handoff.md'].trimEnd().split(/\r?\n/).at(-1), 'Desk note  #4 — call Jo before ordering.');
  } else if (id.startsWith('coverage')) {
    assert.deepEqual(Object.keys(artifacts[id]).sort(), ['check.mjs', 'coverage.mjs', 'coverage.test.mjs', 'shift-lead.md']);
  }
}
console.log('Saved JSON, exact note and file inventories verified. See the blind reviews for meaning and usability.');
