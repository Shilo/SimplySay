# SimplySay

SimplySay trims repetition and routine narration from replies to people. It asks the agent to lead with the answer, keep the evidence needed to act, and expand when you ask for detail. It leaves code, files, copy-ready text, machine output and internal handoffs alone.

After one staff member tested the lift twice, the organizer asked whether that was enough. [One reply](tests/sessions/observations.jsonl) was

> No. A different staff member still needs to test the lift.

The [portable skill](skills/simplysay/SKILL.md) is one Markdown file. A simple answer may take 5–15 words. This is a suggestion, never a limit. Required steps, uncertainty, safety and requested explanations take priority. It runs no hooks and calls no service. The host controls mandatory messages, tool displays and which instructions reach an agent.

## Try it without project instructions

Run `node simplysay.mjs print` and put the output in the agent's session instructions. Without Node, copy from the `# SimplySay` heading through the end of the skill. This works with any host that accepts text instructions. Load it once per context and avoid duplicating it in each message.

**Subagents** can start with an independent context. If a child replies to the user, supply the same body with its task. For internal analysis, keep the full handoff and let the parent write the user-facing reply.

## Use it by default

This checkout has SimplySay enabled through [AGENTS.md](AGENTS.md). To enable it in another project, run the following from this repository with Node.js. Replace the example path with the project's actual instruction file.

```sh
node simplysay.mjs enable ../my-project/AGENTS.md
```

Start a **fresh session** in that project. The [setup helper](simplysay.mjs) inserts the skill body in a marked block. It creates the file if needed and preserves existing UTF-8 instructions. Run `enable` again after updating the skill. To undo the change, run `node simplysay.mjs disable ../my-project/AGENTS.md` and start a fresh session. Removal deletes a file created by the helper only if no other content remains.

[Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md) and [OpenCode](https://opencode.ai/docs/instructions/) use `AGENTS.md`. Check for a shadowing `AGENTS.override.md` in Codex. [Claude Code](https://code.claude.com/docs/en/memory) can read `AGENTS.md` when there are no applicable project Claude instructions. If you already use `CLAUDE.md`, target that file or import `@AGENTS.md` there. Load a single copy.

The helper requires a regular UTF-8 file and uses a hard link to create new files safely. For a symlink, target the original instruction file. To recover from an interrupted edit, inspect the marked block and any `.simplysay.tmp` file before removing anything. You can always copy the body manually.

## Use it on demand

Copy just the [simplysay folder](skills/simplysay/) into the host's project skills directory. Remove that folder to uninstall. Discovery alone doesn't guarantee activation.

| Host | Destination | How to request it |
| --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `.agents/skills/simplysay/SKILL.md` | `$simplysay` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/simplysay/SKILL.md` | `/simplysay` |
| [OpenCode](https://opencode.ai/docs/skills/) | `.opencode/skills/simplysay/SKILL.md` | Ask it to load `simplysay` |

## What changed in testing

With the instructions supplied once in the first message, all 40 matched sessions were shorter. Across five models at Low effort, SimplySay cut **66.6% of visible words** and **66.1% of visible tokens**. This includes all progress and final messages. Progress fell from 727 words to 184. Sol averaged 49.4% fewer words and still announced every tool turn.

Asking agents to read the file separately cut words by **54.4%** across ten comparisons. These agents sent more openings. Both delivery methods sometimes lost useful details. Total host token usage can rise. Automatic activation and nested-agent inheritance remain unverified.

[Measurements, examples and failures](docs/session-results.md) · [Replay the evidence](tests/sessions/README.md) · [Earlier single-prompt study](docs/isolated-results.md) · [Earlier Sol subagent study](docs/sol-results.md) · [Design](docs/design.md)
