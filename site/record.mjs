import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { countWords } from "../skills/simplysay-stats/stats.mjs";

const prompts = {
  intro:
    "How does SimplySay work in Claude Code? Explain what happens automatically and when to use each command.",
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
async function rewrites(session, flags) {
  // Each fork sees the same initial reply, never the other rewrite.
  const replies = [];
  for (const name of ["shorter", "expand"]) {
    const r = await ask("/" + name + "\n\n" + skill(name), [
      "--resume",
      session,
      "--fork-session",
      ...flags,
    ]);
    replies.push(r.result);
  }
  return replies;
}
function reference(id) {
  const context =
    id === "intro"
      ? "Project reference (README):\n" +
        readFileSync(new URL("../README.md", import.meta.url), "utf8")
          .split("## Use it")[1]
          .split("## Is it")[0]
      : "";
  return context;
}
async function run([id, prompt]) {
  const context = reference(id);
  const original = context ? ["--append-system-prompt", context] : [];
  const enabled = [
    "--append-system-prompt",
    context + "\n" + skill("simplysay"),
  ];
  const off = await ask(prompt, original);
  const on = await ask(prompt, enabled);
  const replies = [
    off.result,
    on.result,
    ...(await rewrites(on.session_id, enabled)),
    ...(await rewrites(off.session_id, original)),
  ];
  console.log(id, replies.map(countWords));
  return { id, prompt, replies };
}
const target = new URL("examples.json", import.meta.url);
const introOnly = process.argv.includes("--intro");
const results = introOnly
  ? JSON.parse(readFileSync(target)).results.filter((r) => r.id !== "intro")
  : [];
const jobs = Object.entries(prompts).filter(
  ([id]) => !introOnly || id === "intro",
);
while (jobs.length)
  results.push(...(await Promise.all(jobs.splice(0, 2).map(run))));
writeFileSync(
  target,
  JSON.stringify(
    { model, effort: "medium", date: new Date().toISOString(), results },
    null,
    2,
  ) + "\n",
);
