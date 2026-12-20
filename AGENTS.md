# SimplySay

SimplySay is an open-source set of agent skills that reduces how much people have to read and process while AI agents work. The Node.js CLI installs and removes the default instructions and on-demand skills across supported hosts. Shorter and Expand rewrite a single reply, Stats estimates reading savings from local chat history, and the static showcase demonstrates the skills with saved examples.

## Product goals

- Make replies as short and plain as possible so people can understand the answer and act quickly. Lead with what matters.
- Keep facts that change what the reader would do, decide, or watch for. Preserve actions, deadlines, failures, risks, meaningful uncertainty, and exact commands when they matter.
- Adapt ASD-STE100 Simplified Technical English for chat. Use short, complete sentences, active voice, consistent terms, and one instruction per sentence.
- Judge changes by words to read, practical facts kept, clarity, and wrong claims. Compare with no instructions and other brevity skills on fresh tasks. [Priorities](docs/priorities.md#goal) · [Rival results](docs/rival-comparison.md)

## Working rules

- Keep brevity in human-facing chat. Preserve requested depth, deliverables, exact quotes, structured output, and agent handoffs. Keep the same effort and verification.
- Reuse existing code and host mechanisms. Add a dependency or abstraction only when the change needs it.
- Use offline fixtures and saved evidence by default. Get approval before live model runs, changes to real agent profiles, or publication of new private-source evidence. Keep private chat text and credentials out of tracked files.
- On the maintainer's workstation, read `~/.claude/browser-tests.md` before writing or running browser tests. Read `~/.claude/temp-copies.md` before creating a temporary copy and again before finishing work that created one.

## Read for the task

| When you change | Start here |
| --- | --- |
| Default reply policy | [SimplySay skill](skills/simplysay/SKILL.md) and [versions](docs/versions.md). Keep the README manual block identical to the skill body. Use the [benchmark index](docs/benchmarks/README.md) for evidence and keep held-out cases out of tuning. |
| Skill discovery, setup, removal, or packaging | [Install guide](docs/install.md), [CLI](simplysay.mjs), and [offline checks](docs/checks.md). Check upgrades and removal with existing user instructions in place. |
| Stats calculation or host log readers | [Stats guide](docs/stats-command.md) and [stats fixtures](tests/stats/stats.test.mjs). Verify changes on synthetic logs. |
| Showcase, localization, badge, or demo recordings | [Site instructions](site/AGENTS.md) and [site workflow](site/README.md). The workflow covers the build, localization, and linked badge and replay files. |
| Backlog or release claims | [Open work](TODO.md), [host support](docs/install.md#host-support), and [measured results](docs/real-use-results.md). State which hosts and behaviors the evidence covers. |

## Agent skills

- Put each shipped skill in `skills/<name>/SKILL.md`. Match its metadata name to the folder. Write a description that says what it does and when to invoke it.
- Keep the essential steps in `SKILL.md`. Link longer references at the step that needs them. Preserve explicit invocation for rewrite and stats commands. Check the package allowlist in the offline checks before adding files. [Agent Skills best practices](https://agentskills.io/skill-creation/best-practices)

## Checks and Git

- Read [offline checks](docs/checks.md) before running setup tests. They require a clean stage outside the checkout and any instruction tree.
- Run checks for the affected behavior. For documentation-only edits, verify links, import syntax, and any documented commands affected by the edit. Report any check you could not run.
- Review the staged diff and preserve unrelated edits. Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `docs: describe the agent workflow`.
- Keep repository-wide guidance here and task details in linked docs. Keep `CLAUDE.md` to a single import of this file.
