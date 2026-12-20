import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { countWords, READING_RATE } from "../skills/simplysay-stats/stats.mjs";
const json = (file) =>
  JSON.parse(readFileSync(new URL(file + ".json", import.meta.url)));
const data = json("../dist/demo");
test("all reply counts come from the original recordings", () => {
  assert.equal(data.rate, READING_RATE);
  assert.equal(data.results.length, 6);
  for (const [i, r] of json("examples").results.entries()) {
    assert.equal(r.replies.length, 3);
    assert.deepEqual(data.results[i].words, r.replies.map(countWords));
    assert.ok(data.results[i].words.every((n) => n > 0));
  }
  assert.match(data.install, /npx -y github:Shilo\/SimplySay setup/);
  assert.match(data.stats, /reading time/);
});
test("the library includes every tracked Markdown file and no executable markup", () => {
  const files = json("../dist/files");
  assert.deepEqual(
    files,
    execFileSync("git", ["ls-files", "-z", "*.md"], {
      encoding: "utf8",
      cwd: new URL("..", import.meta.url),
    })
      .split("\0")
      .filter(Boolean),
  );
  files.forEach((file, i) =>
    assert.doesNotMatch(
      json("../dist/pages/" + i),
      /<(script|iframe|object)\b|<[^>]+\son\w+=/i,
      file,
    ),
  );
});
