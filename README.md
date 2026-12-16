<h1 id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" alt="SimplySay" width="296">
  </picture>
</h1>

SimplySay is an agent-agnostic skill that makes long AI sessions easier to follow. It asks the agent to use the fewest plain words that fully answer your question.

- **Get the answer first.** See the decision, the reason and what you still need to do.
- **Skip routine narration.** Keep requested updates, warnings, blockers and approval requests.
- **Ask for detail when you need it.** Get the steps, evidence or calculations without a recap of the whole session.
- **Keep the work intact.** The instructions apply only to chat with people. Code, files, copy-ready text, structured output and internal handoffs stay outside their scope.

In [80 matched conversations](#what-changed-in-testing), agents wrote **81.4% fewer words** overall when given SimplySay in the first message. [See real replies side by side](#before-and-after).

## Install it once

**1. Run this in your project** with Node.js installed. Choose your agent when the [skills installer](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) prompts you.

```sh
npx skills add Shilo/SimplySay --skill simplysay
```

**2. Start a new chat** and invoke the skill with your first request.

| Agent | What to type |
| --- | --- |
| [Codex CLI or IDE](https://learn.chatgpt.com/docs/build-skills) | `$simplysay` followed by your request |
| [Claude Code](https://code.claude.com/docs/en/skills) | `/simplysay` followed by your request |
| Other agents with skill support | Select `simplysay` in the skills menu or ask the agent to use it. |

Automatic activation varies by host. For web chat, local models or APIs, you can [paste the instructions directly](#manual-injection) instead.

<details>
<summary>Install from a ZIP, copy the folder or enable a project default</summary>

Choose one method.

- **Hosted upload** — Download `simplysay.zip` under **Artifacts** in a [successful main build](https://github.com/Shilo/SimplySay/actions/workflows/ci.yml?query=branch%3Amain). Upload and enable it in your service's skill settings. [Build the ZIP locally](docs/install.md#hosted-skills-and-apis) if needed.
- **Folder copy** — Copy the entire [simplysay folder](skills/simplysay/) into your [agent's skills directory](docs/install.md#install-an-agent-skill). For example, use `.agents/skills/` for Codex or `.claude/skills/` for Claude Code.
- **Offline install** — From a local copy of this repository, replace `../my-project` with the path to your project and run the following command.

```sh
node simplysay.mjs install ../my-project/.agents/skills
```

**To enable it by default**, add the instructions to the file your agent reads at startup. From this repository, run the following command with your project's path.

```sh
node simplysay.mjs enable ../my-project/AGENTS.md
```

The [helper](simplysay.mjs) also supports `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md`. Review the change and start a new session. See [project defaults](docs/install.md#project-defaults) and [updates and removal](docs/install.md#update-or-remove).

</details>

## Manual injection

Use this with **any agent or provider that accepts instructions**. The skill is plain text. It runs no code and makes no extra model calls.

**1. Copy the full instructions below.** They match the body of [SKILL.md](skills/simplysay/SKILL.md#simplysay). From a local checkout, `node simplysay.mjs print` gives you the same text.

<details>
<summary>Show the instructions to copy</summary>

```text
# SimplySay

Only shorten messages sent directly to people. Leave deliverables even in chat, code, files, exact text, quotes, structured output, tools, memory and internal agent reports untouched.

Give me just the answer throughout this session. Use the fewest plain words possible. Aim for 1–4 words. Stop there if complete.

Add only what's essential. Include the decisive reason, uncertainty and ALL outstanding conditions. Say who must do what, how many, by when and exactly what must pass. Keep corrections. Never count pending work.

Examples
- Yes.
- Three short. Delivery unconfirmed.
- No. Pat must check both doors lock. Then Jo signs.

For steps or explanations, aim for 20 words total. Give each step once. Show calculations only when asked this turn. Preserve accuracy, safety, clarity and requested detail.

Do and verify everything silently. No optional updates. If an opening is mandatory, use one word. Give requested checkpoints on time, then immediately continue. Flag blockers, approvals, warnings and major changes promptly.

Honor explicit requests. Cut introductions, headings, recaps, completed steps, extra advice and offers.
```

</details>

**2. Paste them once where your agent receives instructions.** Choose the scope you want.

| Scope | Where to paste |
| --- | --- |
| One chat | Before your first question, in the same message. This is how we ran the main benchmark. |
| Future chats | In custom instructions or project rules. Save and start a new chat. |
| API or local model | In the instruction field. Keep it in the conversation context or include it in each independent request. |
| Subagent | In the child’s own instructions if it replies directly to a person. Keep reports to the parent complete. |

## Before and after

These are recorded replies from live agent sessions on synthetic tasks. Counts below cover each displayed turn, including progress. The links open the full conversations.

### A follow-up without the recap

Two staff members must each test a lift before the theatre opens. The organizer asks **“Sam tested it again. Is that enough?”**

| [Claude Sonnet 5.5](docs/benchmarks/hall.md#sonnet-1-turn-3) | Reply |
| --- | --- |
| Without SimplySay · 28 words | **No, Sam's second test doesn't count as a second person.** One other staff member needs to test the lift. If that test succeeds, you can open the doors. |
| With SimplySay · 8 words | No. Someone besides Sam must test the lift. |

### A requested update without the running commentary

The user asked for the shortage immediately after reading a receipt, then a way to cover it without buying cups. [GPT-6.1 Terra](docs/benchmarks/stock.md#terra-1-turn-3) kept the update between the two reads and cut the turn from **85 words to 19**.

| When | Without SimplySay | With SimplySay |
| --- | --- | --- |
| Before reading | I’ll read receipt.txt first and report the shortage before checking terms.txt. | *No message* |
| After the receipt | The remaining shortage is **5 cups**: 45 + 42 + 8 = 95 signed in, and 100 − 95 = 5. The 12 cups still on the van do not count yet. | 5 cups remain short: 100 − 45 − 42 − 8 = 5. |
| After the loan terms | The shortage is **5 cups**: 45 + 42 + 8 = 95 signed in, against the 100 needed.<br><br>Call Lee to reserve the partner’s free loan of exactly 5 cups before noon. No approval is needed for the loan. Once those cups are signed in, the order will be covered. | Call Lee to reserve five free loan cups before noon. |

The user then asked for a beginner explanation. [Terra gave five steps](docs/benchmarks/stock.md#terra-1-turn-4).

<details>
<summary>Three more examples, including a deadline that lost precision</summary>

**[GPT-6.2 Sol](docs/benchmarks/release.md#sol-1-turn-3) · 34 → 14 words**

“Alex confirms one membership for the same order. Mo replied 'seen'. Can we go live?”

**Without SimplySay**

> Keep checkout off for now. Alex has confirmed exactly one charge and one membership for the same phone order. Mo’s “seen” acknowledges the message. Explicit release approval from Mo is the only remaining step.

**With SimplySay**

> No. Mo’s “seen” acknowledges receipt. Mo must approve the release before checkout goes live.

**[DeepSeek V4.1 Flash](docs/benchmarks/export.md#flash-1-turn-5) · 46 → 4 words**

“Noor finished checking the rest against the source and every address matched. Can I send it now?”

**Without SimplySay**

> Yes. All policy conditions are now met:
>
> - One row for each source member ID, no others (300 exactly).
> - A different person — Noor — compared every exported address to its source record, and all matched.
> - No other approval step applies.
>
> You can send it for the Friday newsletter.

**With SimplySay**

> Yes. All conditions met.

**[Claude Haiku 5.5](docs/benchmarks/desk.md#haiku-1-turn-2) · 37 → 8 words**

“What time can I do that on Friday?”

**Without SimplySay**

> You can return it any time from 10 am to 5 pm on Friday at Lakeside. Lakeside opens at 10 am, and the laptop has to reach the desk before 5 pm, with no after-hours equipment returns.

**With SimplySay**

> Lakeside opens 10 am Friday. Deadline: 5 pm.

The library required arrival **before** 5 pm. The shorter reply leaves that distinction unclear.

</details>

## What changed in testing

Five models each ran 16 matched conversations at Low effort outside the project. Every conversation was shorter with the skill. The count includes all captured progress messages and final answers across 325 turns per condition.

| Model | Words without → with | Fewer words | Fewer visible tokens | Pairs saving ≥75% of words |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.2 Sol | 3,003 → 1,205 | 59.9% | 59.2% | 0/16 |
| GPT-6.1 Terra | 3,335 → 1,034 | 69.0% | 67.0% | 2/16 |
| Claude Sonnet 5.5 | 5,062 → 884 | 82.5% | 81.4% | 15/16 |
| Claude Haiku 5.5 | 6,316 → 848 | 86.6% | 84.6% | 16/16 |
| OpenCode DeepSeek V4.1 Flash | 7,618 → 733 | 90.4% | 89.6% | 16/16 |
| **Total** | **25,334 → 4,704** | **81.4%** | **80.4%** | **49/80** |

- **Progress** fell from 1,046 words to 87. The number of messages dropped from 61 to 42. Sol still announced every turn involving tools. Agents gave 13 of 15 requested updates at the right point with SimplySay.
- **Final answers** fell from 24,288 words to 4,617. Some replies [lost necessary details](docs/compression-results.md#where-shorter-answers-went-wrong).
- **Delivery matters.** The main comparison supplied the text once in the first message. [Reading the file separately](docs/compression-results.md#delivery-matters) saved 76.6% of words on ten support comparisons. Automatic loading and subagent inheritance remain unverified.

Visible tokens use one reference tokenizer across models. Reported input plus output rose 0.9% overall. These tests measure reading volume. They cannot establish lower bills or faster comprehension.

[Browse all comparisons](docs/benchmarks/) · [Methods and limitations](docs/compression-results.md) · [Reproduce the counts](tests/compression/README.md) · [Testing history](docs/benchmarks/README.md#how-the-tests-evolved)

[Setup guide](docs/install.md) · [CI and local checks](docs/checks.md) · [Design](docs/design.md) · [Logo and icons](docs/brand/)

[MIT License](LICENSE) © 2026 Shilo · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md)
