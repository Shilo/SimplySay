# SimplySay

SimplySay trims repetition and routine narration from replies to people. It asks the agent to lead with the answer, keep the evidence needed to act, and expand when you ask for detail. It leaves code, files, copy-ready text, machine output and internal handoffs alone.

After one staff member tested the lift twice, the organizer asked whether that was enough. [One reply](tests/sessions/observations.jsonl) was

> No. A different staff member still needs to test the lift.

The [portable skill](skills/simplysay/SKILL.md) is one Markdown file. A simple answer may take 5–15 words. This is a suggestion, never a limit. Required steps, uncertainty, safety and requested explanations take priority.

## Use it with any agent or provider

**Copy from [`# SimplySay`](skills/simplysay/SKILL.md#simplysay) through the end of the file.** Paste it into custom instructions, a project prompt or the first message of a chat. With Node.js, `node simplysay.mjs print` gives you the same text.

This works as plain text wherever a service accepts instructions, including web chat, desktop apps, local models and APIs. The skill runs no code, needs no key and calls no service. Your host controls which instructions reach the model, required messages and tool displays.

Subagents can start with separate instructions. Give the same text to a child that replies directly to a person. Keep internal handoffs complete.

## Install it once

Choose **one** route. For an agent that supports [Agent Skills](https://agentskills.io/specification), you can run the optional [third-party installer](docs/install.md#cross-agent-installer) from your project and select your agent.

```sh
npx skills add Shilo/SimplySay --skill simplysay
```

**For a hosted agent**, download `simplysay.zip` from a [successful main build](https://github.com/Shilo/SimplySay/actions/workflows/ci.yml?query=branch%3Amain) and upload it if the service accepts skill ZIPs. [Build it yourself](docs/install.md#hosted-skills-and-apis) if the artifact has expired.

Or copy the [simplysay folder](skills/simplysay/) into your agent's skills directory. For an offline install from this repository, use the [Node.js helper](simplysay.mjs) with your project's actual path.

```sh
node simplysay.mjs install ../my-project/.agents/skills
```

[Codex](https://learn.chatgpt.com/docs/build-skills), [Gemini CLI](https://geminicli.com/docs/cli/skills/), [OpenCode](https://opencode.ai/docs/skills/) and [GitHub Copilot](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) document that directory. For [Claude Code](https://code.claude.com/docs/en/skills), use `.claude/skills`. Start a fresh session and ask the agent to use `simplysay`. Automatic selection varies by host and task.

**For a project default**, give the host the instructions at startup. This checkout already uses [AGENTS.md](AGENTS.md). To enable it elsewhere, run the following from this repository and start a fresh session.

```sh
node simplysay.mjs enable ../my-project/AGENTS.md
```

The helper also supports `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md`. Repeat `enable` to update. To undo a helper change, use `disable` for an instruction file or `uninstall` for a skills directory, with the same path.

[Setup guide](docs/install.md) · [Hosted uploads and APIs](docs/install.md#hosted-skills-and-apis) · [Updates and removal](docs/install.md#update-or-remove) · [CI and local checks](docs/checks.md)

## What changed in testing

With the instructions supplied once in the first message, all 40 matched sessions were shorter. Across five models at Low effort, SimplySay cut **66.6% of visible words** and **66.1% of visible tokens**. This includes all progress and final messages. Progress fell from 727 words to 184. Sol averaged 49.4% fewer words and still announced every tool turn.

Asking agents to read the file separately cut words by **54.4%** across ten comparisons. These agents sent more openings. Both delivery methods sometimes lost useful details. Total host token usage can rise. Automatic activation and nested-agent inheritance remain unverified.

[Measurements, examples and failures](docs/session-results.md) · [Replay the evidence](tests/sessions/README.md) · [Earlier single-prompt study](docs/isolated-results.md) · [Earlier Sol subagent study](docs/sol-results.md) · [Design](docs/design.md)
