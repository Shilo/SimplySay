import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { countWords } from "../skills/simplysay-stats/stats.mjs";

const prompts = {
  git: "What's the difference between git fetch and git pull? When should I use each?",
  cache: "Why does clearing my browser cache sometimes fix a broken website?",
  launch:
    "Can we ship on Friday? QA passed, but our payment provider needs two business days to approve us. It's Thursday and we haven't applied yet. What should I do?",
  css: "How do I center a div both horizontally and vertically with CSS?",
  email:
    "How do I politely follow up after a job interview if I haven't heard back in a week?",
  api: "Explain what an API is to someone who has never written code.",
};
const model = "claude-opus-5-5";
const skill = (name) =>
  readFileSync(
    new URL("../skills/" + name + "/SKILL.md", import.meta.url),
    "utf8",
  )
    .replace(/^---[\s\S]*?\n---/, "")
    .trim();
async function ask(prompt, flags = []) {
  const { stdout } = await promisify(execFile)(
    "claude",
    [
      "-p",
      "--setting-sources",
      "",
      "--strict-mcp-config",
      "--tools",
      "",
      "--disable-slash-commands",
      "--model",
      model,
      "--effort",
      "medium",
      "--output-format",
      "json",
      ...flags,
      prompt,
    ],
    { cwd: tmpdir(), timeout: 150000, windowsHide: true },
  );
  const r = JSON.parse(stdout);
  if (
    r.is_error ||
    !r.result ||
    !Object.keys(r.modelUsage).some((k) => k.includes(model))
  )
    throw Error(stdout.slice(0, 400));
  return r;
}
async function run([id, prompt]) {
  const off = await ask(prompt);
  const on = await ask(prompt, ["--append-system-prompt", skill("simplysay")]);
  const short = await ask("/shorter\n\n" + skill("shorter"), [
    "--resume",
    on.session_id,
    "--append-system-prompt",
    skill("simplysay"),
  ]);
  const replies = [off, on, short].map((r) => r.result);
  console.log(id, replies.map(countWords));
  return { id, prompt, replies };
}
const results = [];
const jobs = Object.entries(prompts);
while (jobs.length)
  results.push(...(await Promise.all(jobs.splice(0, 2).map(run))));
writeFileSync(
  new URL("examples.json", import.meta.url),
  JSON.stringify({ model, date: new Date().toISOString(), results }, null, 2) +
    "\n",
);
