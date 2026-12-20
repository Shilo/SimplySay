<h1 align="center" id="simplysay">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artwork/logo-dark.svg">
    <img src="docs/brand/artwork/logo.svg" width="296" alt="SimplySay">
  </picture>
</h1>

<p align="center"><b>Less to read, everything you need.</b><br>It makes AI agents reply in short, plain messages, with the answer first.</p>

<p align="center"><a href="#install">Install</a> · <a href="#use-it">Use it</a> · <a href="#how-it-compares">How it compares</a> · <a href="#limits">Limits</a> · <a href="docs/install.md">Setup guide</a></p>

In our tests, agents with SimplySay wrote **about half as many words** and kept **the facts you need to act**.

## Before and after

An agent checks if an app is ready to release.

<details>
<summary><b>Without SimplySay</b> (337 words)</summary>

> **No, not as things stand.** Three things block it:
>
> 1. **Live payments aren't set up.** `payments-config.txt` still has `STRIPE_MODE=test`. With test keys, tips look like they went through in the app but nobody gets charged, so customers would think they'd tipped their walker when no money moved. Arjun asked finance (Olu) for the live keys on 5 Jan and hasn't heard back.
>
> 2. **QA hasn't signed off.** Mei's notes say sign-off is "NOT given, waiting on tipping." Tipping has only been tested in Stripe test mode. The release plan needs sign-off from both Mei and Arjun.
>
> 3. **Dark mode crashes on older Android.** Opening Settings > Dark mode on Android 10 and older throws a NullPointerException in `ThemePicker.onCreate`. That's 38 crashes from 21 beta users in 3 days, and those devices are 9% of active users. QA only tested dark mode on a Pixel 8 and an iPhone 15, so it missed this.
>
> One more thing to know: the CI run says "GREEN", but that's misleading. The two skipped Android tests are both tipping tests (`test_tip_refund` and `test_tip_currency`). Dmitri marked them skip on 2 Jan as "flaky, look at later."
>
> **What would make Friday possible:**
> - Get the live Stripe keys from Olu, then have Mei test tipping with real payments. This is the slowest step because it depends on finance.
> - Fix the `ThemePicker` crash and test on an Android 10 device, or hide dark mode on Android 10 and older for this release.
> - Turn the two tipping tests back on and get them passing.
> - Get sign-off from Mei and Arjun.
>
> **On the deadline:** the marketing email goes to 18,000 customers on Monday 12 Jan. Priya needs 1 working day's notice to move it, so you'd have to tell her by Friday at the latest. If the live keys haven't arrived by about Wednesday, I'd warn Priya then rather than waiting. Another option is to ship 4.2 without tipping and send the email as planned, but the email would need to stop mentioning tipping.

</details>

<details>
<summary><b>With SimplySay</b> (187 words)</summary>

> **No, Pawtrail 4.2 is not ready.** Four items block submission:
>
> 1. **No live payment keys.** The app still uses Stripe test keys, so tips look successful but no money is charged. Ask Olu for the live keys. Arjun asked on 5 Jan and got no reply.
> 2. **Dark mode crash on Android 10 and older.** Opening Settings > Dark mode crashes the app (`ThemePicker.onCreate`). About 9% of users have these phones. Fix the crash before you submit.
> 3. **Two tip tests do not run.** `test_tip_refund` and `test_tip_currency` are marked skip, so the GREEN CI result does not cover tip refunds or currencies. Turn the tests back on and fix them.
> 4. **No sign-offs.** Mei has not given QA sign-off, and she is waiting on tipping. Arjun's sign-off is not recorded.
>
> **Risk:** The marketing email goes to 18,000 customers on Monday 12 January at 10:00. If you will miss the submit date, tell Priya at least 1 working day before. She needs that notice to move the email.
>
> **Check the date:** The plan says "Friday 9 January", but 9 January 2027 is a Saturday. Confirm the correct date.

</details>

Both say no, name the same four problems and give the email deadline. The short one leaves out the step-by-step plan and adds a check on the date. <sub>Claude Opus 5.5, on a made-up test project. [More examples](docs/examples.md)</sub>

## How it compares

We gave 18 made-up work tasks to three AI models: Claude Opus, Claude Sonnet and GPT Sol. Each ran with SimplySay, with four other ways to make replies short, and with no instructions. Another AI scored the replies without knowing which was which.

| Instructions | Words | Key facts kept | Easy to read<br>(1 to 5) | Mistakes<br>per task |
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
