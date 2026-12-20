import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countWords, READING_RATE } from "../skills/simplysay-stats/stats.mjs";
const json = (file) =>
  JSON.parse(readFileSync(new URL(file + ".json", import.meta.url)));
const data = json("../dist/demo");
test("all reply counts come from the original recordings", () => {
  assert.equal(data.rate, READING_RATE);
  assert.equal(data.results.length, 7);
  for (const [i, r] of json("examples").results.entries()) {
    assert.equal(r.replies.length, 6);
    assert.ok(r.replies.every((reply) => reply.trim()));
    for (const reply of r.replies.slice(2)) {
      assert.doesNotMatch(reply, /not installed in this session/i);
    }
    assert.deepEqual(data.results[i].words, r.replies.map(countWords));
    assert.ok(data.results[i].words.every((n) => n > 0));
  }
  assert.match(data.install, /npx -y github:Shilo\/SimplySay setup/);
  assert.match(data.stats, /reading time/);
  assert.match(data.stats, /<pre><code>\[█/);
  assert.ok(data.results.some((i) => i.id === "intro"));
  assert.equal(data.effort, "medium");
});
test("the library includes the selected guides and no executable markup", () => {
  const files = json("../dist/files");
  assert.deepEqual(files, Object.values(json("guides")).flat());
  files.forEach((file, i) =>
    assert.doesNotMatch(
      json("../dist/pages/" + i),
      /<(script|iframe|object)\b|<[^>]+\son\w+=/i,
      file,
    ),
  );
});
test("the workflow tracks every published guide and limits deployment to main", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/pages.yml", import.meta.url),
    "utf8",
  );
  const paths = workflow.split("paths: &website")[1].split("pull_request:")[0];
  for (const file of json("../dist/files"))
    assert.ok(paths.includes("'" + file + "'"), file);
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /github.ref == 'refs\/heads\/main'/);
  assert.ok(!paths.includes("'**'"));
});
test("search covers all documents and the stats replay preserves the command output", () => {
  const search = json("../dist/search");
  for (const file of json("../dist/files"))
    assert.ok(search[file].trim(), file);
  const raw = readFileSync(new URL("stats.md", import.meta.url), "utf8");
  assert.ok(raw.startsWith(`<!-- captured ${data.statsDate} -->`));
  const lines = raw
    .replace(/^<!--.*-->/, "")
    .split(/\r?\n/)
    .filter((x) => x && !x.startsWith("```"));
  for (const line of lines)
    for (const part of line.replace(/^- /, "").split(/\*+/).filter(Boolean))
      assert.ok(data.stats.includes(part.trim()), part);
});
test("the skill guides identify the automatic skill and each command", () => {
  const names = data.sections.learn.map((file) => {
    const [name, description] = data.titles[file].split(" — ");
    assert.ok(description, file);
    return name;
  });
  assert.deepEqual(names, [
    "SimplySay",
    "/shorter",
    "/expand",
    "/simplysay-stats",
  ]);
});
test("the install dialog uses the first prompt in the README install section", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const prompt = readme
    .split("## Install")[1]
    .split("\x60\x60\x60")[1]
    .replace(/^[^\n]*\n/, "")
    .trim();
  assert.equal(data.install.replaceAll("\r", ""), prompt.replaceAll("\r", ""));
});
test("the stats guide renders its sample as Markdown between dividers", () => {
  const index = json("../dist/files").indexOf("docs/stats-command.md");
  const html = json("../dist/pages/" + index);
  const sample = html
    .split("Example with made-up numbers")[1]
    .split(/<hr\s*\/?>/)[1];
  assert.match(sample, /<pre><code>\[█[^\n]*\]\s*<\/code><\/pre>/);
  assert.match(sample, /<strong>Time saved<\/strong>/);
  assert.match(sample, /<li><em>Not included:/);
});
