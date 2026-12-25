# Direction and priorities

Read the goal and ship rule before planning tests for SimplySay or `/shorter`. The findings below record the December 2026 trials.

## Goal

Give the reader every practical fact in the fewest, simplest words. AI agents can work faster than people can read their replies. Reduce the attention and time it takes to understand the answer, make a decision, and continue with the work.

For SimplySay and `/shorter`, keep facts that change what the reader would do, decide, or watch for. This includes deadlines, failures, risks, and exact commands when they matter. Cut repeated context and routine narration. Give more detail when the reader asks or needs it.

Evaluate the replies on word count, practical facts kept, clarity on the first read, and wrong claims. Compare with no instructions and with other brevity skills. A smaller word count alone cannot show that a reply is easier to use. [Rival comparison](rival-comparison.md)

Length target: on each big model, a reply should have at most half the words of the same reply with no skill. Above that, the reader still finds it too long. A reply that keeps every fact but is too long still fails the goal. A reply that is short but drops a needed fact also fails it.

For chat, adapt selected rules from [ASD-STE100 Simplified Technical English](https://www.asd-ste100.org/about_STE.html). Use short, complete sentences, active voice, familiar words, consistent terms, and one instruction per sentence. Keep precise technical names. Sentence length and passive voice help explain readability scores. They do not establish conformance with the standard.

## Ship rule

Commit and ship every change that the tests judge a real improvement: noticeably shorter on the big models, with important facts kept close to no skill, and no worse to read. The 50% length target is the goal to work toward, not a gate. Keep the current text only if the new one clearly loses important facts on the big models. Confirm each change on fresh cases first, as a sanity check.

## Which models count most

Tune for the big models that people use most: Claude Opus, Claude Sonnet and GPT Sol. Models get better at following instructions over time, so the text should not grow to fix the weakest model.

Small models (Claude Haiku, DeepSeek Flash) are guards, not targets. A new text must not make them much worse. A small loss on them is acceptable if the big models get clearly shorter or better.

## What is important

- Shorter replies on the big models. This is the main open problem.
- No loss of needed facts on the big models: answers, actions, deadlines, risks, failures, blockers, numbers, names and commands.
- Plain, easy sentences (ASD-STE100 style), not fragments or labels.
- Fair tests: compare at the same length, fix the ship rule before reading results, confirm on fresh cases.
- Low GPT cost: Claude models judge. GPT models are used only for small final checks.

## What is less important

- Extra rules that exist only to help small models.
- Short instruction text for its own sake. The skill or command can be as long as it needs to be. Only the reply it produces counts.
- A command that only ties with typing "too much text". It must clearly beat it, or it has no purpose.

## Findings so far

### The length problem is mostly the big Claude models

Words per reply and needed facts kept, on the fresh `held4` cases (`node tests/realuse/report.mjs held4 h4 off,i1,g10,g13`; `g13` is `j1`):

| Model | No skill | `i1` (old, short) | `j1` (current) |
|---|---|---|---|
| Claude Opus, medium | 272 words, 93.9% | 115 words, 85.2% | 207 words, 96.3% |
| Claude Sonnet, medium | 272 words, 92.0% | 92 words, 79.3% | 182 words, 91.2% |
| GPT Sol, medium | 127 words, 85.0% | 42 words, 64.3% | 69 words, 80.3% |
| GPT Astra, high | 153 words, 86.5% | 61 words, 73.0% | 89 words, 87.5% |
| Claude Haiku, medium | 251 words, 88.3% | 111 words, 75.4% | 151 words, 82.6% |

- With `j1`, Opus and Sonnet still write about 200 words, only about 25% fewer than with no skill (76% and 67% of no-skill length). Sol is at 54% and Astra at 58%. All are above the 50% target.
- On Opus, `j1` keeps more facts than no skill, so there is room to cut.
- GPT models are already short with `j1` (70 to 90 words). On Sol the problem is facts (5 points fewer than no skill), not length.
- `i1` was short but lost facts on every model, Opus included (9 points). So the answer is not to go back to `i1`.
- The `held2` and `held3` sets show the same pattern.

### Telling the model to keep facts works, a word limit undoes it

- `j1` tells the model to keep needed facts and lists them, with a check before sending. On big models this works.
- Stronger "keep everything" wording kept more facts but made replies longer (`g12`: 174 words on `held2`).
- A hard word limit (for example "about 50 words") made every model drop facts, because the facts did not fit.
- Not yet tried on the main skill: a fixed rewrite procedure (list the needed facts, write each as one short sentence, cut only what is not on the list, check the list before sending). Its goal is to save words by shortening sentences, not by dropping facts.

### `/shorter` has not beaten "too much text" yet

Details are in [shorter.md](shorter.md).

- The first test was unfair. The command had a harder word target than the plain request, so it lost facts.
- The best design so far (`sv7`, a priority list with examples) won on practice cases. On fresh cases it was 33% shorter but kept about 3 points fewer facts and read less clearly, because its lines became fragments.
- A long request written by hand kept the most facts (90%) but was a third longer than "too much text".
- What a command can do that three words cannot: ask for ASD-STE100 style, keep warnings in full sentences, and name what was left out so the reader can ask for it.

### Other brevity skills

Details are in [rival-comparison.md](rival-comparison.md).

- Caveman (the most popular) cuts words by dropping grammar. It kept facts but read worse in our tests. Its own numbers show only 3% fewer output tokens than "Answer concisely", and it publishes no fact-loss results.
- TLDR reports 62 to 70% shorter replies with the same accuracy. Its test used 32 single-turn questions with no tools. It states that it loses on tool-heavy agent work. Our old `i1` also looked fine on that kind of test and lost facts only on real, tool-heavy tasks. So the two results do not conflict.
- Rules worth using: never drop "not", "never", "only" or "except", and keep numbers exact. Write warnings, irreversible actions and step order as full sentences. If a short wording is not really shorter, use the plain one.

### Two tries to shorten `j1` failed on fresh cases

Details are in [j2.md](j2.md).

- `j2e` looked about 20 to 25% shorter with no fact loss on `held4`. All its tuning rounds used `held4`. On the fresh `held5` it was only 7 to 11% shorter, kept 9 points fewer facts on Sonnet, and made more wrong claims.
- `j1` reply words are about 65% needed facts, 26% advice nobody asked for, 4% labels and 4% caveats.
- `j3b` cut the unasked advice. It was 10 to 12% shorter on its tuning set, but on `held5` Sonnet kept 13 points fewer facts. Some "advice" is probably needed next steps.
- Lesson: tune on one case set and confirm on another that you choose before you start. A gain on the tuning set alone means little.

### `i1` against `j1`

`i1` was the shorter text before `j1`. On the fresh `held4` cases:

| Model | `i1` length | `i1` facts | `j1` length | `j1` facts | No skill facts |
|---|---|---|---|---|---|
| Claude Opus | 42% | 85.2% | 76% | 96.3% | 93.9% |
| Claude Sonnet | 34% | 79.3% | 67% | 91.2% | 92.0% |
| GPT Sol | 33% | 64.3% | 54% | 80.3% | 85.0% |

Length is a share of the no-skill reply. `i1` meets the length target but loses 9 to 21 points of facts on the big models, so it is outside the standard. `g5` (the "Short" level in [versions.md](versions.md)) sits between the two: 45 to 48% length with no fact loss on the older `held` set, but it was never tested on fresh cases. The fresh test is done; see the practical-facts section below.

### What `/shorter` is for

- A command only has a purpose if its instructions do more than three typed words can. Its own length does not matter. It must also ask for ASD-STE100 style.
- The best design, `sv8` ([text](../tests/realuse/arms/sv8.md)), has a keep list in priority order, a cut list, concrete ASD-STE100 rules, a good and a bad example, and a rule for repeat use.
- First use: on 7 fresh cases it was 17% shorter than "too much text" with the same facts and clarity. The ship rule needed 20%, so it did not pass.
- Repeat use ("still too long"): every command design kept 74 to 81% of facts against 60% for repeating "too much text". This is where a command helps most.

### Practical facts, not everything an AI thinks is important

AI agents wrote every must-keep list and AI judges graded them, so "facts kept" measured an AI's idea of important. That may push results toward longer text. So each of the 534 must-keep items in `held2` to `held6` and the `/shorter` cases now has a label: practical or detail ([labels](../tests/realuse/practical-labels.json), [script](../tests/realuse/label-practical.mjs)). Claude Opus labelled them with one question: "Would a busy non-expert act differently or be hurt if they didn't know this?" The original lists are unchanged. The owner is checking 20 random labels ([sample](../tests/realuse/practical-owner-check.json)).

Opus marked 448 of 534 items (84%) practical, so "practical facts kept" is within about 2 points of "all facts" in every test. Re-scored from the saved grades, with no new runs (`node tests/realuse/score-practical.mjs <tag> <arms>`). Length is a share of no-skill words:

| Set | Model | `j1` | Shorter text |
| --- | --- | --- | --- |
| `held4` | Opus | 77%, 98.6% practical | `i1`: 43%, 88.7% |
| `held4` | Sonnet | 69%, 92.5% | `i1`: 35%, 83.0% |
| `held4` | Sol | 55%, 86.8% | `i1`: 34%, 73.1% |
| `held4` + `held5` | Opus | 75%, 95.9% | `g5`: 52%, 93.3% |
| `held4` + `held5` | Sonnet | 67%, 90.4% | `g5`: 43%, 88.0% |
| `held4` + `held5` | Haiku (guard) | 63%, 79.0% | `g5`: 55%, 65.9% |
| `held4` | Opus | 77%, 98.1% | TLDR: 45%, 94.3% |

- `i1` still loses 9 to 14 practical points on the big models.
- `g5` is a third shorter than `j1` and only 2 to 3 practical points behind on Opus and Sonnet. It was not shipped alone, because Opus read slightly less clearly with it, Haiku lost 13 points, and Sol was not run. It is the base for the next version.
- Unless the owner's check shows the labels are too generous, the "AI lists overrate detail" idea does not explain why shorter texts lose facts.

From now on, the keep lists in SimplySay and `/shorter` name practical facts only. The next version (`n1`) starts from `g5` and tests three ways to say which facts are practical: (a) "keep only what a busy person needs to act: what to do, by when, and what goes wrong if not", (b) the same plus a skip list (how the work was done, passed checks, reasons, background, how sure you are), and (c) a reader test, "keep a fact only if the person would act differently without it". The same three are tested in a compact `/shorter`.

### Outside research

[Research on short, practical, plain replies](research-short-practical-plain.md) covers how people read, why models over-explain, how to choose practical facts, STE and plain language, and other brevity skills. Main points for wording: state the practical-facts rule as a reader test ("keep a fact if, without it, they would act differently"), say "nothing is needed from you" when true, use only the items that apply, keep word counts soft, and show STE through a few rules and one example rather than the name alone. Main points for tests: check facts one at a time, use a judge from another model family, repeat runs, and compare against a plain "be brief" line.

[Research on how people communicate](research-human-communication.md) adds lessons from medical handoffs, aviation, the military, cognitive psychology and studies of people using AI agents. Main points: short, plain, confident text is trusted more even when it is wrong, so say plainly what was not tested. Write requests as "when X happens, do Y". Keep the items a person must act on to about three or four. Give bad news first, then what they can do. Developers read the change itself more than the explanation.

### Ideas to test later

- **Counter the length reward in the instruction.** Models over-explain because training rewarded longer answers ([research](research-short-practical-plain.md#ai-models-are-trained-to-talk-too-much-so-a-short-rule-is-always-under-pressure)). An instruction cannot change that training, but it can redefine what a good answer is here. For example: "A good reply here is the shortest one that lets them act. Extra detail counts against it, not for it." Promised rewards such as tips have mixed evidence, so test the redefinition, not a reward. Compare it against the same text without that line.
- **A stats command for the person.** Built on December 19, 2026: `/simplysay-stats` and `npx -y --allow-git=root github:Shilo/SimplySay stats`. Decisions: [stats-command.md](stats-command.md). Original idea: A user-run command, such as `/simplysay-stats`, could read the host's local chat logs and show an estimate: words and reading minutes saved. The command must only read the chat history the host already keeps. It must never save its own logs, history or counts: it computes the numbers when run, shows them, and keeps nothing. This is separate from the owner's private developer logging. There is no "without the skill" copy of each reply, so the number is an estimate. Chosen baseline: the person's own replies from before they installed the skill. Fall back to the published benchmark ratio (for example, replies at about 44% of no-skill length) when there is too little history from before the install. A local script does the counting, so reading the history costs no model tokens: only the short result enters the chat. It must work with any agent: one small reader per host log format (Claude Code, Codex, OpenCode, Cursor, Gemini CLI and others), and a plain "not supported yet" for hosts whose logs it can't read. Reading time can use about 240 words per minute. Show reading saved first. Tokens can be a footnote at most, because the skill is about less reading, not cost. The command must run a local script, add no instruction text to every session, and send nothing off the computer.
- **Shorten after the work, not during it.** `/shorter` works on a finished reply. The main skill could ask the agent to draft, then cut what fails the reader test before sending. Watch for longer response times.

### Final state, December 19: `n6s` shipped

`n6s` replaced `j1`. On the fresh `held4` + `held5` tasks, replies on Opus, Sonnet and Sol have 44% to 47% of no-skill words, against 60% to 75% with `j1`, so they meet the length target. They read more clearly and keep practical facts about at the no-skill level, 6 to 9 points below `j1`. [Details](j2.md#fourth-try-the-n-series-built-on-g5)

Lessons:
- A short text must keep "check files, logs and tools before you answer". Without it, Sonnet and Haiku answered without reading.
- "Check each finding and add it back" lost facts. "Keep a fact if, without it, they would act differently" plus a short always-keep list worked best.
- Naming ASD-STE100 next to the concrete rules cost nothing measurable. The name alone (`g5s`) did.
- One run on 8 tasks swings about ±8 points, so decide only on 2-run confirm sets.

Testing stopped after `n7`, a round aimed at the one clear gap (dated consequences), gained less than 3 points.

## Next steps

0. Done: `n6s` shipped. Phase 2 (smallest instruction text) found no cut that holds on Sol, so both texts stay as they are ([mvp.md](mvp.md)).

1. Done: `g5` on fresh cases ([results](j2.md#third-try-the-earlier-short-text-g5)). `sv8` shipped as `/shorter` ([skill](../skills/shorter/SKILL.md)).
2. Test `n1` (tune on `held6`, confirm on `held4` and `held5`) and a compact `/shorter` (tune on the practice cases, confirm on the fresh ones).
3. Check Sol and Astra length and facts with a small final run only, to keep GPT cost low.
4. When a new text ships, run `setup` for each host, keep the Claude plugin disabled during the trial (until January 2, 2027), and add a marker for the new text to the owner's private tracking scripts and to `releasedMarkers` in [stats.mjs](../skills/simplysay-stats/stats.mjs). The stats test fails until the new text's first sentence is in that list.
