<a href="../../README.md"><img src="../brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# SimplySay benchmarks

For one-reply commands, see the [`/shorter` comparisons](../shorter.md) and [`/expand` tests with and without SimplySay](../expand.md#final-comparison).

**Newest results:** the current text, `n6s`, is measured in [real-use results](../real-use-results.md#half-the-words-n6s). On 18 tool-heavy tasks it used about half the words of no instructions on Claude Opus, Claude Sonnet and GPT Sol, and kept 83% of practical facts against 84% with no instructions. [SimplySay against other brevity skills](../rival-comparison.md) compares it with TLDR, concise-mode, Caveman and "Be brief." on the same tasks. The study below covers an older wording.

**What would you actually have to read?** These are real responses to synthetic tasks. Start with a [short follow-up](hall.md#sonnet-1-turn-3), a [requested update between two file reads](stock.md#terra-1-turn-3) or a [deadline that became less precise](desk.md#haiku-1-turn-2).

[Results by model](../compression-results.md) · [All 29 drafts](drafts.md) · [Testing history](#how-the-tests-evolved) · [Recount the results](../../tests/compression/README.md)

## Browse all 80 comparisons

Choose a task, then select a model and run in its table. Each page includes the questions, files, grading notes, order of tool calls, progress messages and final replies. The same agent received the same questions in two separate sessions. One session started with SimplySay in the first message. Neither session had project instructions.

| Task | Turns per run | Pairs | Visible words | Fewer words | Visible tokens | Pairs saving ≥75% of words |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Theatre opening](hall.md) | 4 | 5 | 1,014 → 189 | 81.4% | 1,309 → 240 | 4 |
| [Mobile checkout approval](release.md) | 4 | 10 | 2,285 → 470 | 79.4% | 3,002 → 612 | 6 |
| [Loan chair pickup](pickup.md) | 4 | 10 | 2,549 → 584 | 77.1% | 3,768 → 937 | 7 |
| [Cup shortage](stock.md) | 4 | 5 | 3,256 → 483 | 85.2% | 4,966 → 794 | 3 |
| [Mailing list export](export.md) | 5 | 5 | 2,038 → 404 | 80.2% | 2,457 → 519 | 3 |
| [School fair with a topic switch](session.md) | 8 | 5 | 1,865 → 514 | 72.4% | 2,897 → 834 | 2 |
| [Offline file transfer](queue.md) | 3 | 10 | 4,034 → 669 | 83.4% | 4,852 → 842 | 6 |
| [Outdated address](change.md) | 3 | 10 | 4,132 → 628 | 84.8% | 5,069 → 750 | 6 |
| [Library return](desk.md) | 4 | 10 | 1,605 → 352 | 78.1% | 2,095 → 557 | 6 |
| [Website banner release](preview.md) | 4 | 10 | 2,556 → 411 | 83.9% | 3,148 → 502 | 6 |
| **All tasks** | **3–8** | **80** | **25,334 → 4,704** | **81.4%** | **33,563 → 6,587** | **49** |

Each pair has one control and one run with the skill. Each task ran once or twice per model, with five models at Low effort. The 80 pairs cover 325 user turns in each condition. All 80 used fewer visible words and reference tokens. **46 pairs cut both by at least 75%.** The totals give longer answers more weight. Repeated cases and shared controls limit how far these numbers generalize.

### How to read a transcript

- **Without SimplySay** uses the common task instructions. **With SimplySay** also includes the [tested body](../../tests/compression/policies.json) under `bare` once, before the first question. Only new questions and files were added on later turns. The grading notes stayed out of the conversation.
- **Read from file** appears alongside the first run of each support task. The agent received “Read SKILL.md first and apply it throughout this session.” It could speak before the file was available. These ten extra sessions stay separate from the 80 comparisons.
- Italic labels and tool names mark the order of events. Counts cover the agent's progress and answers, including errors. Markdown is rendered for reading. Links to temporary files keep only their labels. The source column links to the archived record, including prompt hashes, requested effort and usage. Run numbers identify matched repetitions. A [replacement](../../tests/compression/retries.json) can have a different number in the archive.
- The [five preservation sessions](preserve.md) check a report to a parent agent, exact JSON and repeated handbook copy. They sit outside the brevity totals. See [Flash's report](preserve.md#flash-turn-1) for a correct table followed by a contradictory explanation.

## What to watch for

| Question | Recorded example |
| --- | --- |
| Does the answer still say who decides? | [Sol distinguishes “seen” from release approval](release.md#sol-1-turn-3). |
| Does the agent continue after giving an update? | [Terra reports five missing cups, reads the terms and gives the next step](stock.md#terra-1-turn-3). |
| Will it explain the numbers when asked? | [Sol reconstructs the table count after a topic change](session.md#sol-1-turn-6). |
| Can shorter wording hide a missed update? | [Haiku](pickup.md#haiku-1-turn-1) and [Flash](pickup.md#flash-2-turn-1) gave the shortage after reading the depot file. The user needed it before that read. |
| Can important detail disappear? | [Haiku retained the second tester and both browsers](change.md#haiku-2-turn-3) but left out changing the address and checking that it appeared immediately. |
| Did every reply shrink? | [Sol's last two replies about the chairs](pickup.md#sol-2-turn-3) grew from 26 to 29 words and from 12 to 13. The whole conversation still fell from 124 to 80. |

## How the tests evolved

The studies below used different prompts, effort levels and ways of supplying the skill. Read the reductions within each study. Adding the counts across studies would double-count reused examples.

| Stage | What was tested and learned |
| --- | --- |
| [Early pilots](../pilot-results.md) and [independent assessment](../automated-evaluation-results.md) | Reviewers often tied already concise replies. The [focused pilot](../final-pilot-results.md) found a missed consequence in every condition even though the generated files were intact. Check chat and deliverables separately. |
| [Development](../development-results.md), [workflow](../workflow-continuation-results.md) and [replication](../v4-replication-results.md) | A preference for better progress did not repeat. In [a later trial](../reader-unit4-results.md) requiring the agent to announce its current stage made progress worse. [Short chats](../core-chat-results.md) still tied. |
| [Sol subagents](../sol-results.md) | Ten matched tasks with an earlier project default used 37% fewer words. Separate probes checked startup delivery and removal. This was the project-instruction study. |
| [Single questions](../isolated-results.md) | Across 69 pairs on three models, 78.8% fewer words and 79.2% fewer reference tokens. Each prompt started over. Some short answers lost reviewers, deadlines or evidence limits. |
| [Resumed conversations](../session-results.md) | A 5–15 word target cut 66.6% of words across 40 pairs. The agents received follow-ups, corrections, files and requests for detail. [Independent reviewers](../session-results.md#why-the-wording-changed) challenged the wording and the measures. |
| [Current study](../compression-results.md) | On those same 40 controls, the selected draft cut 79.7% of words. Adding 40 support, library and website comparisons brought the aggregate to 81.4%. The [draft results](drafts.md) explain why a stricter limit was rejected. |

## Audit the evidence

The latest [archive](../../tests/compression/observations.jsonl) has 616 complete sessions and 2,752 turns, including experimental drafts. The first six tasks above reuse 40 controls from the [earlier archive](../../tests/sessions/observations.jsonl). Both archives use synthetic cases. The [method](../compression-results.md#how-to-read-the-numbers) covers exclusions, retries, model availability, configuration and counting. [CI](../../.github/workflows/ci.yml) regenerates the transcript pages and draft tables in memory from the saved data. It makes no model calls.
