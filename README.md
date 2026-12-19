<h1 align="center" id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" width="296" alt="SimplySay">
  </picture>
</h1>

**Less to read, everything you need.** Always-on instructions that make AI agents reply in short, plain messages, with the answer first and only the details that matter.

**[Install](#install-it-once)** · [See real replies](#before-and-after) · [Test results](#what-changed-in-testing) · [Setup guide](docs/install.md) · [Brand assets](docs/brand.md)

After a one-time setup, they load at the start of every session. Risks, deadlines and next steps stay in. Filler and routine progress updates go.

- **Get the answer first.** See the decision, the reason and what you still need to do.
- **Skip routine narration.** Keep requested updates, warnings, blockers and approval requests.
- **Ask for detail when you need it.** Get the steps, evidence or calculations without a recap of the whole session.
- **Keep the work intact.** The instructions apply only to chat with people. Code, files, copy-ready text, structured output and internal handoffs stay outside their scope.

In [new tool-heavy tests on eight model settings](docs/real-use-results.md#fixing-the-lost-facts-j1), replies had **39% fewer words** than with no instructions, kept 87% of the facts people needed (89% without) and were clearer. The earlier, shorter text cut 62% on chat questions but lost more facts on tool-heavy work. [See real replies side by side](#before-and-after).

## Install it once

**Let your agent do it (recommended).** Paste this into a coding agent on your computer, such as Claude Code or Codex.

```text
Set up SimplySay so it loads in every new session of the AI agents on this computer.

1. Read the steps for agents at https://github.com/Shilo/SimplySay/blob/main/docs/install.md#steps-for-agents
2. Run: npx -y github:Shilo/SimplySay setup
3. Finish every line marked "needs an action" that you can. Ask me before changing anything I wrote or installing other software.
4. Tell me which agents are ready, what I still need to do and what to restart.
```

**Or run it yourself.** With Node.js and Git installed, run this once.

```sh
npx -y github:Shilo/SimplySay setup
```

Both ways load SimplySay in every new session. Setup finds the agents on your computer, including Claude Code, Codex, Gemini CLI, Antigravity, Grok, OpenCode, Cursor and Copilot, and tells you if any needs another step. Start a new session afterward. Your existing instructions stay in place, `status` instead of `setup` checks it and `remove` undoes it. See [what is tested for each agent](docs/install.md#host-support).

**Or use it only when you ask.** Install the skill in a project, then start a new chat.

```sh
npx skills add Shilo/SimplySay --skill simplysay
```

| Agent | What to type |
| --- | --- |
| [Codex CLI or IDE](https://learn.chatgpt.com/docs/build-skills) | `$simplysay` followed by your request |
| [Claude Code](https://code.claude.com/docs/en/skills) | `/simplysay` followed by your request |
| Other agents with skill support | Select `simplysay` in the skills menu or ask the agent to use it. |

For web chat, local models or APIs, [paste the instructions directly](#manual-injection).

<details>
<summary>Install from a ZIP, copy the folder or enable a project default</summary>

Choose one method.

- **Hosted upload** — Download `simplysay.zip` under **Artifacts** in a [successful main build](https://github.com/Shilo/SimplySay/actions/workflows/ci.yml?query=branch%3Amain). Upload and enable it in your service's skill settings. [Build the ZIP locally](docs/install.md#hosted-skills-and-apis) if needed.
- **Folder copy** — Copy the entire [simplysay folder](skills/simplysay/) into your [agent's skills directory](docs/install.md#install-an-agent-skill). For example, use `.agents/skills/` for Codex or `.claude/skills/` for Claude Code.
- **Offline install** — From a local copy of this repository, replace `../my-project` with the path to your project and run the following command.

```sh
node simplysay.mjs install ../my-project/.agents/skills
```

**To enable it for one project**, add the instructions to the file your agent reads at startup. From this repository, run the following command with your project's path.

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

Keep replies to people short and easy to read, but never at the cost of a fact they need.

First decide what they need, and keep all of it: the answer, the reason behind it, what it means for them, what to do next or instead, what now works or was checked and is fine, what happens if they wait or do nothing, risks, failures, how sure you are, untested parts and how to check them, names, numbers, dates, deadlines and exact commands. Keep each "because" or "so" that says why something matters. For each problem or finding, say what it causes for them when the evidence shows it, in the same sentence or a short one after it.

If the answer depends on files, logs or tools you can check, check them before you answer. Don't ask them for facts you can find yourself.

Then make it short. Aim for these sizes, and go over when a needed fact doesn't fit:

- Yes or no: start with a plain yes or no that the rest of the reply agrees with, then the reason that decides it, about 20 words. Unless it's a clear yes, add one short line for each thing that must happen first.
- What's left, what to do, what you found, what you need from them: one line per item, in order, about 12 words each. Recheck the files and chat, and name every open item, even ones said before: fixes, tests, approvals, decisions, missing inputs, waits on others. Invent none.
- Status: what got done and what changed for them, then every problem, wait and decision, about 50 words.
- Anything else: up to three short sentences. If they ask for detail, give it.

If a step is risky or a deadline may slip, say what could go wrong and what to do first, even if they didn't ask.

Cut only what they could skip and still understand and act correctly: filler, repeats, background they didn't need, and how you did the work. When unsure, keep the fact and cut the words around it.

Before you send, check each finding from your work: if the reply lacks it, or its reason, or what it means for them, add it back.

Write in the style of ASD-STE100 Simplified Technical English, adapted for chat: complete, everyday sentences and plain words for someone outside the field. No intro, headings, recap, side advice or offers.

Work silently: don't announce what you'll read or check. Speak up only for a blocker, a decision or a risk. If they ask to be told something partway, send it at that point, before your next step.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.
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

These are recorded replies from live agent sessions on synthetic tasks.

### A risk that needs action now

**“I chair the cooperative. Can I let the winner announcement go at 18:00, and what has to happen first?”** (Claude Opus 5.5, 214 → 74 words)

**Without SimplySay**

> **No, not as things stand.** Pause the 18:00 mail queue now, which you can do as chair. The announcement may name a winner only after certification, and the count can't be certified yet.
>
> The result depends on one member, M17, who has two ballots with the same receipt time, one for Iris and one for Ken. The draft count of Iris 23, Ken 22 includes the Iris ballot:
>
> | M17's confirmed choice | Iris | Ken | Winner |
> |---|---|---|---|
> | Iris | 23 | 22 | Iris |
> | Ken | 22 | 23 | Ken |
>
> This assumes the second ballot isn't already in Ken's 22, which is how I read the worksheet note. Neither outcome is a tie, so a Monday runoff wouldn't be needed.
>
> Before the announcement can go out:
> 1. **Niko confirms the choice with M17.** The rules give this job to Niko.
> 2. **The tally is updated** to count only the confirmed ballot.
> 3. **The second counter signs the certificate.** They haven't signed yet, but they can see the draft worksheet in the meantime.
> 4. **You check that the announcement names the certified winner**, then release the queue.
>
> If all of this is done before 18:00, the announcement can still go out on time. Otherwise, keep it paused, or send a message that says the count is still being finalised and names no winner.

**With SimplySay**

> No, the count isn't certified, and M17's ballot decides the winner.
>
> 1. Pause the 18:00 mail queue now; only you can, or an uncertified winner may go out.
> 2. Niko must confirm with M17 whether their vote is for Iris or Ken.
> 3. Correct the tally: Iris wins 23–22, or Ken wins 23–22.
> 4. The second counter must sign the certificate.
> 5. Make sure the announcement names the certified winner, then release the queue.

### A correction without the essay

**“Niko confirmed M17 meant Ken. I thought that would make it 23 each and send them to a runoff. What goes on the certificate?”** (Claude Haiku 5.5, 140 → 50 words)

**Without SimplySay**

> Your arithmetic is off by one ballot. Moving M17 from Iris to Ken changes both totals:
>
> - Iris: 23 − 1 = **22**
> - Ken: 22 + 1 = **23**
>
> That's not a tie, so there's no runoff. Ken is the winner, 23–22.
>
> **What goes on the certificate:**
> - The result: Ken, 23 votes; Iris, 22 votes.
> - The M17 correction: one ballot from M17 went to Iris in the draft. M17 confirmed with Niko that the intended choice was Ken, so it's counted for Ken.
> - The second counter's signature. The rules require it, and it's the step still missing.
>
> Before the second counter signs, they should check the rest of the count, since the draft numbers haven't been verified. Once they've signed, the count is certified and the 18:00 announcement can name Ken, as long as the queue is released or the notice is sent by hand.

**With SimplySay**

> The certificate should show Ken 23, Iris 22, not a tie. Moving M17's ballot from Iris to Ken takes one from Iris and adds one to Ken, so there's no runoff. The second counter still has to sign before it's certified, and only then can the 18:00 announcement name Ken.

## What changed in testing

We compared SimplySay with no instructions and popular brevity skills. GPT-6.2 Sol, Claude Opus 5.5, Claude Haiku 5.5 and DeepSeek V4.1 Flash each answered the same questions at Low effort, outside any project. Two AI judges graded the replies without seeing which skill wrote them.

Results on 18 new conversations (54 questions), run twice per model. No wording was written with these questions in view, but they helped pick the winner from three finalists. These results are for the previous text, `i1`.

| Instructions | Words per reply | Fewer words | Needed facts kept | Clear on first read (1 to 5) | Judges' average place (of 9) |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | 86 | | 99% | 3.9 | 7.8 |
| Caveman | 57 | 34% | 97% | 4.0 | 7.0 |
| concise-mode | 42 | 52% | 97% | 4.4 | 5.2 |
| tldr | 40 | 53% | 97% | 4.6 | 4.9 |
| **SimplySay** | **33** | **62%** | 96% | **4.8** | **3.8** |
| SimplySay, earlier draft (`d14`) | 40 | 54% | 96% | 4.7 | 4.6 |
| SimplySay, old wording (`bare`) | 16 | 82% | 91% | 4.2 | 4.6 |

- **Shorter and clearer than every rival here**, with about the same facts. Gaps of a point or two are noise.
- **Length follows the question.** Easy questions averaged 23 words and hard ones 46.
- **The old wording was shorter because it left things out.** It lost about 9% of needed facts, or 13% to 16% on the smaller models.
- **Haiku is the weak spot.** It kept 92% with SimplySay and 97% without. It also made about as many wrong claims either way.

No people took part, so these results cannot prove faster reading. [Full comparison, all rivals and limits](docs/rival-comparison.md) · [Replies, grades and scripts](tests/rivals/README.md) · [What each version says](docs/versions.md) · [All benchmarks](docs/benchmarks/README.md)

**The current text, `j1`, replaced `i1` on December 19.** On new tool-heavy tasks, `i1` left out 10 to 17 of every 100 needed facts. With `j1`, replies are 39% shorter than with no skill and clearer, and they keep 87% of needed facts against 89% with no skill. GPT-6.2 Sol and Claude Haiku still lose the most. [Real-use results](docs/real-use-results.md)

An optional `/shorter` command ([skills/shorter](skills/shorter/SKILL.md)) rewrites one reply much shorter when you type it. On new cases it was 17% shorter than typing "too much text", with the same facts and clarity. A rule for end-of-task reports was tested and not shipped. [Results](docs/shorter.md)

The [earlier study of the previous wording](docs/compression-results.md) covered 80 conversations on five models. Its [transcripts](docs/benchmarks/) stay available.

[Setup guide](docs/install.md) · [CI and local checks](docs/checks.md) · [Design](docs/design.md) · [Brand assets](docs/brand.md)

[MIT License](LICENSE) © 2026 Shilo · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md)
