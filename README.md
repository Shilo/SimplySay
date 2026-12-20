<h1 align="center" id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" width="296" alt="SimplySay">
  </picture>
</h1>

<p align="center"><b>Half the reading. The facts you act on.</b><br>SimplySay makes AI agents reply in short, plain messages: the answer first, then what you must do.</p>

<p align="center"><a href="#install">Install</a> · <a href="#use-it">Use it</a> · <a href="#how-it-compares">How it compares</a> · <a href="#limits">Limits</a> · <a href="docs/install.md">Setup guide</a></p>

On 18 tool-heavy test tasks, Claude Opus, Claude Sonnet and GPT Sol replies with SimplySay had **46% of the words** of replies with no instructions. They kept **83% of the practical facts**, the same as no instructions (84%), and they read more clearly. [Results](#how-it-compares)

## Before and after

**"What did you find in the boiler logs? Anything I need to worry about?"** The agent read four files: a daily log, pressure readings, an insurer's letter and meeting notes. (Claude Opus 5.5, invented task)

**With SimplySay** (138 words)

> Yes. The boiler log says "status OK" and shows no alarms, but `pressure.csv` shows a probable leak. The pressure drops about 0.5 bar every 4 days, and Ines tops it up each time.
>
> - **Lockout risk:** The boiler locks out below 0.8 bar. After a top-up, it gets there in about 6 days. Ines is on leave Dec 20 to Jan 3, and nobody has shown the cover person how to top up. Ask Ines to show them before Dec 20.
> - **Insurance risk:** The insurer needs a boiler service certificate by Jan 5. A known unrepaired leak on that date stops the certificate, and the insurer can refuse cover for the heating plant. Engineers are booked up for weeks in January. Book one now to find the leak, repair it and do the service before Jan 5.

<details>
<summary><b>Without SimplySay</b> (400 words)</summary>

> Yes, there's a problem. The daily log says "status OK" every day with no alarms, but that's only because the caretaker keeps refilling the boiler. Put the log next to the pressure readings and your other files, and it looks like a leak that's getting worse, with a deadline coming up.
>
> **What the numbers show**
> - Pressure keeps dropping and has needed topping up three times in 8 days (Dec 7, 11 and 15).
> - It's dropping faster. Early December it fell about 0.05 bar a day. Since Dec 11 it's been about 0.1–0.15 bar a day.
> - The boiler shuts itself off ("locks out") below 0.8 bar.
>
> **Why this matters now**
> 1. **The heating could cut out around Dec 19–20, and stay off over the holidays.** It was topped up to 1.5 bar on Dec 15. At the current rate it will be near 0.8–0.9 bar about now. Ines is on leave from Dec 20 to Jan 3, and her cover hasn't been shown how to top it up (per `notes.txt`). So once it shuts off, it will probably stay off until someone who knows how to refill it comes in. That means Block C could have no heating for up to two weeks in late December.
> 2. **The insurance renewal is at risk.** The insurer's letter says a known unrepaired leak or fault on Jan 5 means no service certificate, and cover for the heating system may be refused. You now know about this leak. The letter also warns that engineers are booked up for weeks in January.
>
> **What I'd do, today if possible**
> - **Top it up now**, before Ines leaves.
> - **Have Ines show the cover person how to top it up** before Dec 20. Ideally leave written steps by the boiler, along with the 0.8 bar cut-off.
> - **Book a heating engineer immediately** to find and fix the leak, not just do the annual service. It has to be fixed before Jan 5 for the certificate, and January slots are scarce.
> - If it can't be fixed by Jan 5, **talk to the insurer early** rather than letting the date pass.
>
> One caveat: this is based only on the pressure readings. I can't tell where the water is going. Common causes include a leak in the pipework or a radiator, or a faulty pressure relief valve or expansion vessel. Finding it is the engineer's job.

</details>

Both replies give the leak, the lockout risk, the insurance deadline and the two actions. The short one leaves out the reasoning and the causes. [More examples](docs/examples.md)

## Install

Paste this into a coding agent on your computer, such as Claude Code or Codex. The agent does the rest.

```text
Set up SimplySay so it loads in every new session of the AI agents on this computer.

1. Read the steps for agents at https://github.com/Shilo/SimplySay/blob/main/docs/install.md#steps-for-agents
2. Run: npx -y github:Shilo/SimplySay setup
3. Finish every line marked "needs an action" that you can. Ask me before changing anything I wrote or installing other software.
4. Tell me which agents are ready, what I still need to do and what to restart.
```

Then start a new session. Setup finds the agents on your computer and loads SimplySay in each of them. It works with Claude Code, Codex, OpenCode, Gemini CLI, Antigravity, Grok, Cursor, Copilot, Devin, Kiro, Cline and Amp. It keeps your own instructions. To undo it, ask your agent to run `npx -y github:Shilo/SimplySay remove`. [What is tested for each agent](docs/install.md#host-support)

<details>
<summary>Run the command yourself</summary>

With Node.js and Git installed, run this once:

```sh
npx -y github:Shilo/SimplySay setup
```

Run `status` instead of `setup` to check it, or `remove` to undo it.

</details>

<details id="manual-injection">
<summary>Web chat, APIs or other agents: paste the instructions</summary>

The instructions are plain text. They run no code and make no extra model calls. Paste them once before your first question, or in custom instructions or project rules. From a local copy, `node simplysay.mjs print` gives the same text.

```text
# SimplySay

Keep replies to people short, because they want to read less. Aim for about 50 words, or one short line per item when they ask what's left or what to do. Name every open item, even ones said before, and invent none. If they ask for detail, give it.

If the answer depends on files, logs or tools you can check, check them before you answer. Don't ask them for facts you can find yourself.

Put the most important item first. Keep a fact if, without it, they would do, decide or watch for something differently. Cut it if they would act the same. Always keep the actions they must take, failures that affect them, and risks, written as "if X, do Y". Keep the exact names, numbers, dates and commands they need. If nothing is needed from them, say so. If a step is risky or a deadline may slip, say what could go wrong and what to do first, even if they didn't ask.

Write in ASD-STE100 Simplified Technical English style: short, complete sentences, one instruction each, active voice, one word for one thing, and never drop words to save space. Example: "Sign the form by Jan 5, or the bank rejects the export." No intro, headings, recap, side advice or offers.

Work silently: don't announce what you'll read or check. Speak up only for a blocker, a decision or a risk. If they ask to be told something partway, send it at that point, before your next step.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.

Before you send: is it short, and does it keep every action and risk for them?
```

</details>

Other ways, such as a skill you call only when you want it, a project default or a ZIP upload, are in the [setup guide](docs/install.md).

## Use it

**SimplySay is always on.** You do nothing. If you want more, ask for detail, and the agent gives it.

**`/shorter [focus]`** rewrites one reply that is still too long, much shorter and in plain words. Use it only when you want it.

```text
/shorter            the bottom line
/shorter next       focus on what to do next
/shorter links      focus on the links
```

It comes with the Claude Code plugin that setup installs. For Codex or other agents, run `npx skills add Shilo/SimplySay --skill shorter`. In Codex, type `$shorter` instead of `/shorter`. [Results](docs/shorter.md)

**`/simplysay-stats`** estimates how much less you read with SimplySay, as a range of words and reading time. Type it in Claude Code, or run `npx -y github:Shilo/SimplySay stats` in any terminal. It reads the Claude Code and Codex chat history on your computer. It compares chats from just before you installed SimplySay with chats that use it, for the same agent, model and kind of work. It sends nothing, and no model reads your chats. It needs at least 20 matching prompts in 5 chats with SimplySay, and chats from before the install. Claude Code deletes chats after 30 days by default. [How it works](docs/stats-command.md)

## How it compares

Six instructions ran on 18 invented tool-heavy tasks. In each task the agent read files and then answered a person in 1 to 3 turns. The table gives the average for Claude Opus 5.5, Claude Sonnet 5.5 and GPT-6.2 Sol, with 2 runs each. A Claude Opus judge graded the replies without seeing the names.

| Instructions | Words to read, against none | Practical facts kept | Clear on first read (1 to 5) | Wrong claims per task |
| --- | ---: | ---: | ---: | ---: |
| None | 100% | 84% | 4.0 | 0.38 |
| "Be brief." | 72% | 77% | 4.2 | 0.52 |
| [Caveman](https://github.com/JuliusBrussee/caveman) | 76% | 77% | 4.1 | 0.56 |
| [concise-mode](https://github.com/YahyaZekry/agent-skills) | 57% | 75% | 4.5 | 0.42 |
| [TLDR](https://github.com/0p9b/TLDR) | **41%** | 67% | 4.5 | 0.49 |
| **SimplySay** | 46% | **83%** | 4.5 | **0.29** |

Practical facts are what you must do, decide or watch for: actions, deadlines, risks, failures and exact commands.

- **TLDR is shorter**, by about 5 points, but it drops about 16 points of practical facts.
- **concise-mode and TLDR read as clearly** as SimplySay. The gaps are within noise.
- **No instructions keep the most facts on Claude Opus** (95% against 92%). On GPT Sol, Caveman keeps as many as SimplySay, with more words.

A second judge, DeepSeek V4.1 Flash, gave the same result: SimplySay and no instructions kept 85% of practical facts, and the rivals kept 68% to 79%. [Results for each model, and the old chat test](docs/rival-comparison.md)

## When to use it

- You read agent replies all day, and you want less to read.
- You want the answer and the actions first.
- You want the facts kept, not only fewer words.

## When not to

- You want long explanations that teach a topic.
- You want logs, reports or files word for word. SimplySay leaves those unchanged anyway.
- You care only about token cost. Caveman-style rules target that.
- You accept losing some facts for the shortest replies. TLDR is shorter.
- You want short replies only sometimes. Install only `/shorter` and type it when you need it.

## Limits

AI models graded every test. No people were timed or asked, so the tests do not prove faster reading. The tasks are invented, with read-only tools. A trial on one person's own work is still running. On Claude Haiku and DeepSeek Flash, SimplySay was also short and kept facts, but those models got only 1 run.

## More

[Full results](docs/real-use-results.md) · [Rival comparison](docs/rival-comparison.md) · [Versions](docs/versions.md) · [All benchmarks](docs/benchmarks/README.md) · [Research](docs/research-short-practical-plain.md) · [Setup guide](docs/install.md) · [CI and local checks](docs/checks.md) · [Design](docs/design.md) · [Brand assets](docs/brand.md)

[MIT License](LICENSE) © 2026 Shilo · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md)
