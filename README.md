# SimplySay

SimplySay trims repetition and routine narration from replies to people. It asks the agent to lead with the answer, keep the evidence needed to act, and expand when you ask for detail. It leaves code, files, copy-ready text, machine output and internal handoffs alone.

When a gallery owner asked how to avoid confusing visitors with numeric dates, [one test reply](tests/isolated/observations.json) was

> Use October 11. Spelling out the month avoids ambiguity across regional date formats.

The [portable skill](skills/simplysay/SKILL.md) is one Markdown file. Its 10–20 word target is flexible. Required steps, uncertainty, safety and requested explanations take priority. It runs no hooks and calls no service. The host controls mandatory messages, tool displays and which instructions reach an agent.

## Try it without project instructions

Run `node simplysay.mjs print` and put the output in the agent's session instructions. Without Node, copy from the `# SimplySay` heading through the end of the skill. This works with any host that accepts text instructions. Load it once per context and avoid duplicating it in each message.

**Subagents** can start with an independent context. If a child replies to the user, supply the same body with its task. For internal analysis, keep the full handoff and let the parent write the user-facing reply.

## Use it by default

This checkout has SimplySay enabled through [AGENTS.md](AGENTS.md). To enable it in another project, run the following from this repository with Node.js. Replace the example path with the project's actual instruction file.

```sh
node simplysay.mjs enable ../my-project/AGENTS.md
```

Start a **fresh session** in that project. The [setup helper](simplysay.mjs) inserts the skill body in a marked block. It creates the file if needed and preserves existing UTF-8 instructions. Run `enable` again after updating the skill. To undo the change, run `node simplysay.mjs disable ../my-project/AGENTS.md` and start a fresh session. Removal deletes a file created by the helper only if no other content remains.

Use the instruction file your host loads. [Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md) and [OpenCode](https://opencode.ai/docs/instructions/) use `AGENTS.md`. For [Claude Code](https://code.claude.com/docs/en/memory), use `CLAUDE.md` in the command. Avoid loading the same instructions twice. Check for overrides or disabled project instructions if the agent receives no guidance.

## Use it on demand

Copy just the [simplysay folder](skills/simplysay/) into the host's project skills directory. Remove that folder to uninstall. Discovery alone doesn't guarantee activation.

| Host | Destination | How to request it |
| --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `.agents/skills/simplysay/SKILL.md` | `$simplysay` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/simplysay/SKILL.md` | `/simplysay` |
| [OpenCode](https://opencode.ai/docs/skills/) | `.opencode/skills/simplysay/SKILL.md` | Ask it to load `simplysay` |

## What changed in testing

Across 69 matched comparisons on GPT‑6.2 Sol, Claude Haiku 5.5 and OpenCode DeepSeek V4.1 Flash, SimplySay cut **78.8% of visible words** and **79.2% of visible tokens**. Each model cleared 50% on both measures. On 12 pairs using questions reserved until the final version, reductions were 82.7% and 82.5%.

Progress text shrank from 40 words to 16 across the file tasks. Both groups still sent three updates. Reviewers sometimes preferred longer responses, particularly for Sol. Fresh sessions also cost extra input tokens. [See the measurements and failures](docs/isolated-results.md) before estimating savings.

[Run the checks](tests/isolated/README.md) · [Previous Sol subagent study](docs/sol-results.md) · [Earlier experiments](docs/test-coverage-summary.md) · [Original design](docs/design.md)
