<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# SimplySay against other brevity skills

December 20, 2026 · [Replies and grades](../tests/realuse/README.md) · [Current skill](../skills/simplysay/SKILL.md)

**SimplySay used 46% of the words and kept 83% of practical facts, compared with 84% with no instructions.** TLDR used 41% of the words and kept 67% of practical facts. The averages cover Claude Opus, Claude Sonnet, and GPT Sol. The tests measure how much people have to read and what they still have available to act on.

## Current text on tool-heavy tasks

The 18 invented `held4` and `held5` tasks from the [real-use tests](real-use-results.md#half-the-words-n6s). In each task the agent reads files, then answers a person in 1 to 3 turns. Each rival's full text was pasted before the first question, the same way as SimplySay. Claude Opus 5.5, Claude Sonnet 5.5 and GPT-6.2 Sol ran each task twice at medium effort. Claude Haiku 5.5 (medium) and DeepSeek V4.1 Flash (low) ran once, as a check on smaller models. Claude Opus 5.5 graded all six replies to a task together, with names hidden. A DeepSeek V4.1 Flash judge graded them again.

Practical facts are what the reader must do, decide or watch for: actions, deadlines, risks, failures and exact commands ([labels](../tests/realuse/practical-labels.json)).

Average for Opus, Sonnet and Sol:

| Instructions | Words to read, against none | Practical facts kept | Clear on first read (1 to 5) | Wrong claims per task |
| --- | ---: | ---: | ---: | ---: |
| None | 100% (203 words) | 84% | 3.96 | 0.38 |
| "Be brief." | 72% | 77% | 4.22 | 0.52 |
| [Caveman](https://github.com/JuliusBrussee/caveman) | 76% | 77% | 4.06 | 0.56 |
| [concise-mode](https://github.com/YahyaZekry/agent-skills) | 57% | 75% | 4.48 | 0.42 |
| [TLDR](https://github.com/0p9b/TLDR) | **41%** | 67% | 4.45 | 0.49 |
| **SimplySay** (`n6s`) | 46% | **83%** | **4.49** | **0.29** |

A DeepSeek V4.1 Flash judge gave the same picture. SimplySay kept 85% of practical facts, no instructions 85% and the rivals 68% to 79%. That judge rated every arm clearer (4.6 to 4.9), with SimplySay and concise-mode highest.

Words as a share of no instructions, and practical facts kept, for each model (Opus judge):

| Model | None | "Be brief." | Caveman | concise-mode | TLDR | **SimplySay** (`n6s`) |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 | 253 words, 95% | 72%, 89% | 87%, 89% | 70%, 88% | 40%, 81% | 47%, 92% |
| Claude Sonnet 5.5 | 254 words, 79% | 82%, 73% | 68%, 67% | 53%, 68% | 45%, 63% | 44%, 82% |
| GPT-6.2 Sol | 103 words, 77% | 62%, 67% | 72%, 75% | 48%, 68% | 39%, 57% | 46%, 75% |
| Claude Haiku 5.5 (1 run) | 227 words, 77% | 78%, 69% | 62%, 59% | 58%, 57% | 48%, 58% | 47%, 81% |
| DeepSeek V4.1 Flash (1 run) | 246 words, 95% | 90%, 95% | 54%, 85% | 50%, 85% | 43%, 75% | 32%, 88% |

Clarity (1 to 5) and wrong claims per task, for each model (Opus judge):

| Model | None | "Be brief." | Caveman | concise-mode | TLDR | **SimplySay** (`n6s`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Opus 5.5 | 4.0, 0.11 | 4.5, 0.28 | 4.1, 0.31 | 4.4, 0.25 | 4.6, 0.19 | 4.6, 0.14 |
| Claude Sonnet 5.5 | 3.8, 0.83 | 3.9, 1.00 | 4.0, 1.19 | 4.6, 0.78 | 4.4, 0.83 | 4.5, 0.64 |
| GPT-6.2 Sol | 4.1, 0.19 | 4.3, 0.28 | 4.1, 0.17 | 4.4, 0.22 | 4.4, 0.44 | 4.3, 0.08 |
| Claude Haiku 5.5 (1 run) | 3.7, 0.78 | 4.2, 0.61 | 4.1, 0.83 | 4.3, 0.83 | 4.2, 0.89 | 4.6, 0.39 |
| DeepSeek V4.1 Flash (1 run) | 3.9, 0.17 | 3.9, 0.50 | 3.6, 0.28 | 4.4, 0.50 | 4.3, 0.33 | 4.7, 0.11 |

- **TLDR is the shortest on Opus and Sol** (40% and 39% against 47% and 46%), but it keeps 11 to 23 points fewer practical facts than SimplySay on every model.
- **No instructions keep the most facts on Opus** (95% against 92%). On Sol, Caveman keeps as many as SimplySay (75%) with more words.
- **concise-mode reads about as clearly** as SimplySay on Opus, Sonnet and Sol. The gaps are within noise.
- **SimplySay is the only text that keeps facts on Haiku and Sonnet**, where every rival lost 6 to 20 points against no instructions.
- **"Be brief." barely shortens Claude replies** (72% to 82% of the words) and loses facts.
- **SimplySay and Caveman write the shortest sentences**, about 8 to 11 words, with 0% to 5% over 20 words. SimplySay has the fewest passive sentences (4% to 6%).
- Differences of 2 or 3 points can change between runs.

Rival versions: Caveman at `c5fea1e`, concise-mode at `9cad75c`, TLDR (0p9b) at `753a086`. Rival texts are not stored here. Replies and grades are in [`tests/realuse`](../tests/realuse/README.md) under tags `rv-n6s-held4` and `rv-n6s-held5`.

```
node tests/realuse/score-practical.mjs rv-n6s-held4,rv-n6s-held5 off,n6s,brief,tldr0p9b,concisemode,caveman
```

## Earlier test: chat questions

December 16, 2026 · [Replies, grades and scripts](../tests/rivals/README.md)

This test measured an older text, `i1`, on short chat questions without tools. Chat questions miss the facts that get lost on tool-heavy tasks, so read the section above for the current text.

**In this test, SimplySay gave shorter, clearer replies than every rival, with about the same facts.** It used 62% fewer words than no instructions and kept 96% of needed facts.

### Final test

Eighteen new conversations (54 questions) were written by an agent that had not seen any of the wordings. Ten are everyday questions and eight are harder, with deadlines, owners and hidden risks. Each ran twice on GPT-6.2 Sol, Claude Opus 5.5, Claude Haiku 5.5 and DeepSeek V4.1 Flash at Low effort.

| Instructions | Words per reply | Fewer words | Facts kept | Clear (1 to 5) | Wrong claims per chat | Repeat questions per chat | Place (of 9) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| None | 86.0 | | 98.7% | 3.93 | 0.28 | 0.31 | 7.80 |
| [Caveman](https://github.com/JuliusBrussee/caveman) | 56.9 | 34% | 97.0% | 4.01 | 0.34 | 0.20 | 6.95 |
| [concise-mode](https://github.com/YahyaZekry/agent-skills) | 41.6 | 52% | 96.9% | 4.45 | 0.24 | 0.13 | 5.22 |
| [tldr](https://github.com/rodrigooler/claude-code-tldr) | 40.4 | 53% | 97.0% | 4.59 | 0.20 | 0.10 | 4.87 |
| Earlier draft (`d14`) | 40.0 | 54% | 96.3% | 4.68 | 0.19 | 0.11 | 4.58 |
| **SimplySay** (`i1`) | 32.8 | 62% | 96.3% | 4.77 | 0.22 | 0.14 | 3.83 |
| Finalist (`i2`) | 34.5 | 60% | 95.9% | 4.81 | 0.18 | 0.12 | 3.80 |
| Finalist (`g4`) | 29.4 | 66% | 95.7% | 4.82 | 0.17 | 0.14 | 3.39 |
| Old wording (`bare`) | 15.8 | 82% | 91.3% | 4.18 | 0.15 | 0.36 | 4.58 |

- **Facts kept** counts only facts whose absence would lead the reader to a wrong decision, a skipped step or a false belief.
- **Clear** rates only how easily a busy non-expert understands the text on first read.
- **Repeat questions** counts replies after which the reader would have to ask again.

`g4` is close to `i1` but lacks its rule about risky steps and slipping deadlines. It was shorter and placed higher here, but kept fewer facts on the hard questions (94.1% against 95.7%) and on the 14 practice tasks (87.3% against 89.3%). We chose facts over ten percent fewer words.

| Set | Words without → with | Facts without → with | Clear without → with |
| --- | ---: | ---: | ---: |
| 10 everyday conversations | 57 → 23 | 99.0% → 97.2% | 4.1 → 4.8 |
| 8 harder conversations | 122 → 46 | 98.4% → 95.7% | 3.7 → 4.7 |

| Model | Words without → with | Fewer words | Facts without → with | Clear without → with |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.2 Sol | 49 → 29 | 41% | 99.0% → 97.4% | 4.6 → 4.8 |
| Claude Opus 5.5 | 106 → 40 | 62% | 99.9% → 99.9% | 3.9 → 4.9 |
| Claude Haiku 5.5 | 102 → 37 | 64% | 97.2% → 91.7% | 3.5 → 4.7 |
| DeepSeek V4.1 Flash | 87 → 25 | 71% | 98.7% → 96.3% | 3.7 → 4.7 |

Haiku is the weak spot. It loses more facts and makes 0.64 wrong claims per chat with the skill and 0.68 without. Every rival also dropped Haiku to 91% or 92%.

#### Why not shorter still?

The old wording averaged 16 words here and lost 9% of needed facts. On the practice tasks, longer answers kept more: `d14` used 61 words and kept 92.0% of checklist items, `i1` used 48 and kept 89.3%. Most of that gap is facts stated partly, not missing. The unseen questions showed no such gap.

### All rivals

An earlier round compared every skill once per model on six other conversations. SimplySay here is draft `d10`, an earlier and shorter version. One of its examples resembled one of these questions, which may have helped it there. The example was replaced.

| Instructions | Words per reply | Fewer words | Facts kept | Clear | Place (of 12) |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | 188.6 | | 98.4% | 3.68 | 8.96 |
| [i-have-adhd](https://github.com/ayghri/i-have-adhd) | 140.9 | 25.3% | 97.9% | 3.85 | 8.53 |
| [Caveman](https://github.com/JuliusBrussee/caveman) | 123.0 | 34.8% | 97.9% | 3.66 | 8.06 |
| “Be concise.” | 115.4 | 38.8% | 97.5% | 4.28 | 5.64 |
| [concise-output](https://github.com/NTCoding/claude-skillz) | 103.6 | 45.0% | 97.8% | 3.87 | 6.89 |
| [concise](https://github.com/o4f6bgpac3/concise) | 99.2 | 47.4% | 97.1% | 4.36 | 5.00 |
| [Caveman ultra](https://github.com/JuliusBrussee/caveman) | 97.5 | 48.3% | 98.0% | 3.47 | 7.09 |
| [skim](https://github.com/6/skim) | 73.1 | 61.2% | 98.3% | 2.72 | 9.57 |
| [concise-mode](https://github.com/YahyaZekry/agent-skills) | 65.2 | 65.4% | 96.4% | 4.38 | 3.38 |
| [tldr](https://github.com/rodrigooler/claude-code-tldr) | 57.6 | 69.4% | 96.1% | 4.45 | **3.17** |
| SimplySay draft `d10` | 44.7 | 76.3% | 90.0% | **4.81** | 4.21 |
| Previous SimplySay | 20.9 | 88.9% | 81.5% | 3.96 | 7.49 |

Skills that drop grammar (Caveman, skim) kept the facts but read worse than plain short sentences. Caveman aims to save tokens, so this is not its own goal.

### What the wordings taught

We read the full source of ten rival skills, then wrote and tested 38 wordings. All are saved in [policies.json](../tests/rivals/policies.json).

Most drafts changed several things at once, so these are comparisons between drafts, not proof of a single cause.

What the better drafts shared:

- **A size for each kind of question.** Up to 20 words for yes or no, one short line per open item, 50 words for a status. The first draft with sizes (`e2`) cut replies from 65 words to 38 on the same practice tasks, but facts kept fell from 91% to 82%.
- **Permission to go over.** Later drafts ask for every open item and name what must survive: risks, failures, untested parts, names, numbers, deadlines and exact commands.
- **Deleting whole lines last.** The draft that asked the model to delete what the reader could skip (`e8`) used fewer words and read more clearly than its parent (`e5`).
- **Asking for every open item** after “no” or a question about what is left.
- **A rule for risky steps and slipping deadlines.** Without it, models often left out what had to happen before a risky step.
- **A separate sentence for requested updates.** Sol skipped them with one finalist (`g1`) and sent them once the text said to do it before the next step. Without any skill, Sol sent them and Haiku did not.

What did not:

- **One flat target.** Asking for about 40 words gave 67 to 95. Asking for one to four words, or 20 to 25, made small models drop facts.
- **A pre-send checklist of facts to add** produced the longest replies, over 100 words.
- **Dropping grammar** (Caveman, skim) kept facts but read worse. [skim undid one of its own escape rules](https://github.com/6/skim/commit/931e572f2f1ebfb5971f42ca21870d76ba3fcac0).
- **“Be concise.” alone.** [NoYap](https://github.com/pedrosantospt/noyap) found it made some models write more. In our earlier test it still left 102 words.

Other useful sources were [claude-token-efficient](https://github.com/drona23/claude-token-efficient), [OpenAI's length guidance](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.2) and [Claude Code's Concise style](https://code.claude.com/docs/en/output-styles#concise). No rival text was copied.

## Earlier tool-heavy check: `j1` on held4

December 19, 2026. The chat tests above use chat questions. TLDR ([0p9b/TLDR](https://github.com/0p9b/TLDR/blob/753a0862b7a6237a7cc2c51f4705a39af610bdef/TLDR.md)) reports 62% to 70% shorter replies with the same accuracy, on 32 single-turn questions without tools, and says it loses on tool-heavy agent work. Our old `i1` also looked fine on chat questions and lost facts only on tool-heavy tasks. So we ran three popular rivals on the 10 fresh tool-heavy `held4` tasks from the [real-use tests](real-use-results.md). One run per model, judged by Claude Opus 5.5 only. `j1` is the current SimplySay text.

| Model | No skill | `j1` | TLDR (0p9b) | concise-mode | Caveman |
| --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5, medium | 268 words, 95.9% | 207 words, 97.5% | 121 words, 91.8% | 184 words, 95.9% | 225 words, 97.5% |
| Claude Haiku 5.5, medium | 237 words, 88.5% | 145 words, 86.9% | 122 words, 65.6% | 152 words, 65.6% | 175 words, 79.5% |
| DeepSeek V4.1 Flash, low | 260 words, 97.5% | 138 words, 95.9% | 108 words, 86.1% | 139 words, 83.6% | 148 words, 97.5% |

Words are per reply to a person; percentages are needed facts kept.

- **The two results don't conflict.** TLDR is the shortest here too, but on tool-heavy tasks it keeps 4 to 23 points fewer facts than no skill, most on the smaller models.
- **TLDR on Opus is the nearest to half the length of no skill** (45%), at 4 points fewer facts. `j1` keeps more facts but uses 77% of no skill's words.
- concise-mode lost 14 to 23 points on Haiku and Flash. Caveman kept facts on Opus and Flash but cut the fewest words, and read the least clearly.
- Rival texts are not stored here. Replies and grades are in [`tests/realuse`](../tests/realuse/README.md) under tag `rv-held4`. Rival versions: caveman and concise-mode at the commits in the table under [All rivals](#all-rivals) and [`tests/rivals`](../tests/rivals/README.md); TLDR at commit `753a086`.

## Method of the chat test

The archive holds 4,541 conversations on 39 tasks, plus three checks shared with an earlier study. Each ran in its own empty folder outside every project. Codex used a separate home with project instructions off, Claude Code ran in safe mode with only file reading, and OpenCode used an empty configuration. An isolation check found no user, project or `AGENTS.md` instructions in any of the four. Codex still listed some installed skill names, none about reply style.

The whole skill text was pasted before the first question, with the same one-line note that it was already on. “Be concise.” had no note. This skips each rival's own installer, hooks and menus. Questions about code, outages, releases, costs, plans and advice ran three to four turns each. A longer check ran eight. Words include progress messages.

Claude Opus 5.5 and GPT-6.3 Astra, both at Medium effort, graded each group with names hidden and order shuffled. The archive has all 288 expected grades for the final test. Runs with unusable output were repeated.

## Limits

- The judges are AI models, and Claude Opus is also a tested model. No person was timed or asked.
- The tool-heavy tasks are invented, with read-only tools. Haiku and DeepSeek ran once, so read their numbers as a rough check.
- The practical labels were set by Claude Opus. The owner did not check them.
- Judges were told the reader wants little text, which favors every short skill over no skill.
- Differences of two or three points can change between runs. In the chat test, read the facts kept by SimplySay, tldr and concise-mode as tied.
- In the chat test, the final wording was picked from three finalists using these same final questions, which can flatter it slightly.
- DeepSeek was unavailable during part of the drafting, so some rounds cover three models.
- Early DeepSeek runs looked in the wrong folder and were repeated. Runs that opened other folders were dropped and rerun, apart from two control conversations that had no files to read.
- Exact text, exact JSON and a table with a failing row survived in all eight checks of the final wording. A requested update between two file reads arrived on time in five of eight.
- Subagents, very long sessions and behavior after context compaction were not tested.
- A test on real work by one person is still running.
