<h1 id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" alt="SimplySay" width="296">
  </picture>
</h1>

SimplySay trims repetition and routine narration from replies to people. It asks the agent to lead with the answer, keep the evidence needed to act, and expand when you ask for detail. It leaves code, files, copy-ready text, machine output and internal handoffs alone.

When the same staff member tested the lift twice, the organizer asked if that was enough. [Sonnet replied](tests/compression/observations.jsonl)

> No. Someone besides Sam must test the lift.

The [portable skill](skills/simplysay/SKILL.md) is one Markdown file. A single word can be enough. The skill allows more room for necessary steps, uncertainty, safety and requested explanations.

## Use it with any agent, service or provider

**Copy from [`# SimplySay`](skills/simplysay/SKILL.md#simplysay) through the end of the file.** Paste it into custom instructions, a project prompt or the first message of a chat. With Node.js, `node simplysay.mjs print` gives you the same text.

SimplySay is agent-agnostic. Use its plain text anywhere you can supply instructions, including web chat, desktop apps, local models and APIs. The skill runs no code, needs no key and calls no service. Your host controls which instructions reach the model, required messages and tool displays.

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

[Setup guide](docs/install.md) · [Hosted uploads and APIs](docs/install.md#hosted-skills-and-apis) · [Updates and removal](docs/install.md#update-or-remove) · [CI and local checks](docs/checks.md) · [Logo and icons](docs/brand/)

## What changed in testing

Across 80 matched conversations, all were shorter with the instructions supplied once in the first message. Visible words fell **81.4%** and visible reference tokens **80.4%** overall. Progress fell from 1,046 words to 87. Reading the file separately saved **76.6%** of words on ten support comparisons.

**The 75% target held on three of five model averages.** Sol saved 59.9% of words and Terra 69.0%. Some answers lost details. Sol still announced every tool turn. Total reported input plus output rose 0.9%. Automatic activation and subagent inheritance remain unverified.

[Results by model and limitations](docs/compression-results.md) · [Replay the evidence](tests/compression/README.md) · [Previous study](docs/session-results.md) · [Earlier single-prompt study](docs/isolated-results.md) · [Earlier Sol subagent study](docs/sol-results.md) · [Design](docs/design.md)
