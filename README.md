<h1 align="center" id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" width="296" alt="SimplySay">
  </picture>
</h1>

<p align="center"><b>Less to read, everything you need.</b><br>It makes AI agents answer in short, plain messages, with the answer first and only what you need.</p>

<p align="center"><a href="#install">Install</a> · <a href="#use-it">Use it</a> · <a href="#how-it-compares">How it compares</a> · <a href="#limits">Limits</a> · <a href="docs/install.md">Setup guide</a></p>

In our tests, agents with SimplySay wrote **about half as many words** and kept **the facts you need to act**.

## Before and after

An agent checks if an app is ready to release.

<details>
<summary><b>Without SimplySay</b> (350 words)</summary>

> No, it isn't ready. (I hadn't actually read the files before you asked, so I read all five just now.) Three things block it:
>
> 1. **Tips won't take real money.** `payments-config.txt` still has `STRIPE_MODE=test` with test keys. In that mode tips look successful in the app but nobody is charged. Finance (Olu) holds the live keys. Arjun asked for them on 5 Jan and hasn't had a reply.
>
> 2. **QA hasn't signed off.** Mei's notes from 6 Jan say sign-off is "NOT given, waiting on tipping", and live payments haven't been tested at all. The release plan needs sign-off from both Arjun and Mei.
>
> 3. **Dark mode crashes on older Android.** Opening Settings > Dark mode on Android 10 and older throws a NullPointerException in `ThemePicker.onCreate`. That's 38 crashes from 21 beta users in 3 days, and those Android versions are 9% of active users. Mei only tested dark mode on a Pixel 8 and an iPhone 15, so QA didn't catch it.
>
> **The "GREEN" CI result is misleading.** Android skipped 2 tests, and both are tipping tests: `test_tip_refund` and `test_tip_currency`. Dmitri marked them skip on 2 Jan as "flaky", so the feature with the most risk has the least test coverage.
>
> Route sharing passed QA, and iOS shows no crashes and 214/214 tests passing.
>
> **To still make Friday 9 Jan:**
> - Get the live Stripe keys from Olu now, possibly by going over the request to someone senior.
> - Fix the ThemePicker crash and test it on an Android 10 device.
> - Turn the two tipping tests back on and get them passing.
> - Have Mei test live payments, then get both sign-offs.
>
> **If that won't happen in time:** the marketing email to 18,000 customers goes out Monday 12 Jan at 10:00. Priya needs 1 working day's notice to move it, so the last safe time to tell her is Friday 9 Jan. Decide by Thursday whether to slip, and let her know then. Another option is to ship without tipping (behind a feature flag or removed), but the email would need changing too because it presumably advertises tipping.

</details>

<details>
<summary><b>With SimplySay</b> (130 words)</summary>

> No, Pawtrail 4.2 is not ready to submit on Friday 9 January. There are four blockers:
>
> 1. **Payments use test keys.** The release config has `STRIPE_MODE=test`, so tips look successful but nobody is charged. Get the live keys from Olu in finance. Arjun asked on 5 Jan and has had no reply.
> 2. **No QA sign-off.** Mei is waiting on tipping, and nobody has tested live payments.
> 3. **Dark mode crashes on Android 10 and older.** `ThemePicker.onCreate` caused 38 crashes for 21 beta users. This affects 9% of active users.
> 4. **Two tipping tests are skipped.** Dmitri skipped `test_tip_refund` and `test_tip_currency`, so "GREEN" does not cover tipping.
>
> If the fixes slip, tell Priya by Friday 9 January. Otherwise the email goes to 18,000 customers on Monday 12 January at 10:00.

</details>

Both say no, name the same problems and give the deadline. The short one leaves out the step-by-step plan. <sub>Claude Opus 5.5, on a made-up test project. [More examples](docs/examples.md)</sub>

## How it compares

We gave 18 made-up work tasks to three AI models: Claude Opus, Claude Sonnet and GPT Sol. Each ran with SimplySay, with four other ways to make replies short, and with no instructions. Another AI scored the replies without knowing which was which.

| Instructions | Length | Key facts kept | Easy to read<br>(1 to 5) | Mistakes<br>per task |
| --- | ---: | ---: | ---: | ---: |
| <ins>**SimplySay**</ins> | 46% | <ins>**83%**</ins> | <ins>**4.5**</ins> | <ins>**0.29**</ins> |
| [TLDR](https://github.com/0p9b/TLDR) | <ins>**41%**</ins> | 67% | <ins>**4.5**</ins> | 0.49 |
| [concise-mode](https://github.com/YahyaZekry/agent-skills) | 57% | 75% | <ins>**4.5**</ins> | 0.42 |
| [Caveman](https://github.com/JuliusBrussee/caveman) | 76% | 77% | 4.1 | 0.56 |
| "Be brief." | 72% | 77% | 4.2 | 0.52 |
| None | 100% | <ins>**84%**</ins> | 4.0 | 0.38 |

Key facts are what you must do, decide or watch out for. <ins>**Underlined**</ins> numbers are the best, or tied for best.

- TLDR is a little shorter, but it drops far more key facts.
- With no instructions, Claude Opus kept a few more facts (95% against 92%).

[Full results](docs/rival-comparison.md)

## Install

**Paste this into a coding agent on your computer**, such as Claude Code or Codex. Then start a new session.

```text
Set up SimplySay so it loads in every new session of the AI agents on this computer.

1. Read the steps for agents at https://github.com/Shilo/SimplySay/blob/main/docs/install.md#steps-for-agents
2. Run: npx -y github:Shilo/SimplySay setup
3. Finish every line marked "needs an action" that you can. Ask me before changing anything I wrote or installing other software.
4. Tell me which agents are ready, what I still need to do and what to restart.
```

- **Works with** Claude Code, Codex, OpenCode, Gemini CLI, Antigravity, Grok, Cursor, Copilot, Devin, Kiro, Cline and Amp. [What is tested](docs/install.md#host-support)
- **Keeps** your own instructions.
- **To undo it**, ask your agent to run `npx -y github:Shilo/SimplySay remove`.

<details>
<summary>Run the command yourself</summary>

With Node.js and Git installed, run this once, then start a new session:

```sh
npx -y github:Shilo/SimplySay setup
```

To check it, use `status`. To undo it, use `remove`.

</details>

<details id="manual-injection">
<summary>Using a web chat or an API? Paste the instructions</summary>

They are plain text and run no code. Paste them before your first question, or into your custom instructions.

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

More ways to install are in the [setup guide](docs/install.md).

## Use it

**SimplySay**\
It is always on. You do nothing. If you want more detail, ask for it.

**`/shorter [focus]`**\
Type it when a reply is still too long. The agent says it again, much shorter, in plain words.

```text
/shorter            just the main point
/shorter next       focus on what to do next
/shorter links      focus on the links
```

Claude Code gets it with SimplySay. For other agents, run `npx skills add Shilo/SimplySay --skill shorter`. In Codex, type `$shorter`. [Results](docs/shorter.md)

**`/simplysay-stats`**\
Shows about how much less you read, in words and minutes. Type it in Claude Code, or run `npx -y github:Shilo/SimplySay stats`. It needs chats from before you installed SimplySay, and at least 5 chats after. Your chats stay on your computer. [How it works](docs/stats-command.md)

## Is it for you?

| Use it if you | Skip it if you |
| --- | --- |
| read agent replies all day | want long lessons that teach a topic |
| want the answer and the next steps first | only want to save tokens (try Caveman) |
| want the facts kept, not only fewer words | want the shortest replies, even if facts get lost (try TLDR) |
| | want short replies only sometimes (install only `/shorter`) |

## Limits

AI models scored every test, on made-up tasks. No people took part. A test on real work is still running.

## More

[Full results](docs/real-use-results.md) · [Comparison](docs/rival-comparison.md) · [Versions](docs/versions.md) · [All tests](docs/benchmarks/README.md) · [Research](docs/research-short-practical-plain.md) · [Setup guide](docs/install.md) · [Checks](docs/checks.md) · [Design](docs/design.md) · [Brand](docs/brand.md)

[MIT License](LICENSE) © 2026 Shilo · [Terms & privacy](https://github.com/Shilo/Shilo/blob/main/TERMS.md)
