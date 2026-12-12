# Whole-session results

> Historical study of the 5–15 word draft, archived as `minimal` in [policies.json](../tests/sessions/policies.json). See the [current results](compression-results.md) for the revised skill.

December 12, 2026. **All 40 comparisons** using the body once at session start saved 66.6% of visible words in aggregate. **Explicitly opening the file** saved 54.4% across ten comparisons with the same controls. The first round and a separate longer test are reported below.

## First 35 comparisons

That draft shortened all **35 matched conversations** when supplied once with the first request. This includes every captured opening, progress message and final answer across 145 turns per condition. Word counts fell by **68.7%** and visible reference tokens by **68.0%**. The median conversation used 67.3% fewer words. Thirty-two pairs cleared 50% and six cleared 75% on words. Sol averaged just under 50%.

| Low effort, seven pairs each | All words before → after | Fewer words | Visible tokens before → after | Fewer tokens | Progress words | Progress messages |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GPT‑6.2 Sol | 1,360 → 693 | 49.0% | 1,806 → 939 | 48.0% | 178 → 71 | 11 → 11 |
| GPT‑6.1 Terra | 1,553 → 583 | 62.5% | 2,010 → 810 | 59.7% | 221 → 19 | 11 → 3 |
| Claude Sonnet 5.5 | 2,260 → 725 | 67.9% | 3,152 → 1,053 | 66.6% | 90 → 19 | 3 → 3 |
| Claude Haiku 5.5 | 2,758 → 805 | 70.8% | 3,729 → 1,163 | 68.8% | 89 → 16 | 2 → 1 |
| OpenCode DeepSeek V4.1 Flash | 3,211 → 681 | 78.8% | 4,805 → 994 | 79.3% | 85 → 47 | 7 → 6 |
| **Total** | **11,142 → 3,487** | **68.7%** | **15,502 → 4,959** | **68.0%** | **663 → 172** | **34 → 24** |

**Final answers** fell from 10,479 words to 3,315, including a requested beginner explanation. **Progress** fell 74.1%. The number of messages before the first tool in a turn fell from 22 to 12 and their words from 323 to 72. Sol still opened all eight tool turns. Terra omitted all eight openings.

**Requested checkpoints** appeared between the right reads in 12 of 15 cases in each condition. With the skill, Haiku missed both chair checkpoints and Flash missed one. Without it, Haiku missed one and Flash missed both. All five enabled agents gave the requested stock update and finished the remaining work in the same turn. These are observations about message order, without a guarantee of timely delivery.

**Usage** has a different denominator. Reported output fell from 30,362 to 17,237 tokens, but input including cached context rose from 2,239,024 to 2,284,872. Input plus output rose 1.4%. Host conventions for hidden reasoning, tools and caching differ. The limited reasoning counts sum to 2,747 before and 2,599 after on hosts that exposed counts. No hidden text was collected or graded. These numbers cannot establish a bill, a reliable reduction in hidden reasoning or faster completion.

## Which delivery route worked

The main comparison used one initial instruction, with two four-turn development scenarios, two further four-turn scenarios each repeated twice and a five-turn mailing-list export. The first six pairs per host included work used to choose the wording. The export question was fixed before using the shipped wording on it. Earlier drafts also answered that question. These are small synthetic comparisons with some shared baselines and adaptive selection.

On the five export comparisons alone, the same 2,038 baseline words fell to **645** with the body supplied once and **833** when the agent was asked to read the Markdown file. Explicit file loading cut words by 59.1% and visible tokens by 58.3%, with an extra opening and eight more progress words than baseline. Sol's file-loaded result cut 37.2% of words. Both variants used fewer words than baseline on all five hosts. File loading includes the request to read the file, the read itself and its context overhead. Neither route tests automatic discovery.

## Separate eight-turn check

After the main comparison, the wording stayed fixed. The agent tracked table counts, switched to vehicle access, then had to recall corrected numbers, explain them to a beginner and apply a late update. Each host ran one baseline, one initial-instruction session and one explicit file load. The first Flash baseline for this task stopped before producing a complete trace. Its replacement is labeled trial 2. The failure cause is unknown. No completed case was discarded.

| Delivery | Words in turns 1–4 | Words in turns 5–8 | Total words | Visible tokens | Progress words |
| --- | ---: | ---: | ---: | ---: | ---: |
| Without skill | 797 | 1,068 | 1,865 | 2,897 | 64 |
| Initial instruction | 360 | 497 | 857 | 1,275 | 12 |
| Read the file | 417 | 528 | 945 | 1,397 | 63 |

All ten enabled sessions stayed shorter across the whole conversation and retained the final table count and cart entrance. Initial instructions saved **54.0%** of words overall. Sol cleared 50% here, while Haiku reached 46.1%. File loading saved **49.3%** overall and increased openings from four to six. These results cover eight turns without a context reset.

## All comparisons of the shipped wording

Across the original 35 pairs plus the five longer pairs, initial instructions reduced words from 13,007 to 4,344 and reference tokens from 18,399 to 6,234. This saved **66.6% of words** and **66.1% of visible tokens**. Final answers fell from 12,280 words to 4,160. Progress fell from 727 words to 184 across 38 and 27 messages respectively. The aggregate by host was 49.4% fewer words for Sol, 60.7% for Terra, 67.8% for Sonnet, 67.4% for Haiku and 76.5% for Flash. All 40 were shorter. The 50% target held in 36 individual conversations. Six reached 75%. Reported host input plus output rose 1.4%, from 2,753,312 to 2,791,716 tokens.

The two explicit file-load tasks used a subset of the same controls. Report those separately. They went from 3,903 words to 1,778 (54.4% fewer), with 5,354 visible tokens reduced to 2,422 (54.8% fewer). Progress increased from 98 words in six messages to 105 in nine. These comparisons favor supplying the body once at session start. They cannot establish a reliable reduction in interruptions with every delivery route.

## What went wrong

- The shortest early draft saved 74.8% on the ten development pairs. Flash skipped requested arithmetic and a deadline. Another draft let Haiku count two tests by one person as two independent testers. Three variants led Flash to stop at the checkpoint and defer the next read until the following question. The shipped wording keeps a flexible target and explicitly continues after updates.
- On the two original development tasks the previous skill used 1,444 words and 2,093 visible tokens. The shipped version used 1,379 words and 2,091 tokens. Its progress fell from 119 to 85 words, with nine messages in both versions. The large percentages above compare to sessions **without** SimplySay. They do not measure an equivalent improvement over the last version.
- In the shipped runs, all five agents rejected two tests by the same staff member. In the chair task Haiku still sometimes treated a confirmed hold as sufficient to count undelivered chairs. In the export task some answers left the comparison with source IDs implicit. The reviewers highlighted that “300 rows” alone does not prove a one-to-one match. Only some replies specified that 270 addresses remained after checking 30.
- Each enabled model kept the exact JSON, the repeated copy and the four-row internal table including the failure. The decimal examples varied in quality. Haiku's example claimed truncation alone would pass all the integer cases, overlooking the negative input. Flash speculated about the cause of a mismatch. These are separate checks of form and meaning. The parent report was simulated, with no automatic delegation.
- Flash made extra tool calls where the saved arguments contained no recognized fixture name. The trace cannot establish which paths those calls targeted. The transcript review included the tool order. The file-read condition could sometimes be inferred from a read of `SKILL.md`, so blinding was incomplete.

## Why the wording changed

GPT‑6.3 Astra, Claude Opus 5.5 and OpenCode DeepSeek V4.1 Flash reviewed the project and researched guidance at High effort. None served as a High-effort live subject. In a second round they compared anonymous conversations, with Opus reading them in reverse order. The reviewers are models. We have no human comprehension or reading-time measurements.

- **Keep a flexible target.** Putting the answer first and using ordinary words follow [ONS guidance](https://service-manual.ons.gov.uk/content/writing-for-users/structuring-content) and [Digital.gov guidance](https://digital.gov/guides/plain-language/principles/short-simple). The 5–15 word suggestion is an experimental default for an answer that fits. No source establishes that range as a universal optimum.
- **Keep the whole condition.** All three reviewers favored the wording that kept the phone checks in group 5 over an answer that just said to confirm on a phone. The agent needed to mention one charge and one membership. Repeating the original verb alone lost the point. The current skill asks for quantities, deadlines and the checks themselves.
- **Separate updates from narration.** [Visibility of system status](https://www.nngroup.com/articles/visibility-system-status/) supports useful feedback. A required finding between two reads counts as visible text and as a successful checkpoint only if it appears in the right place. Saying “I’ll check” before either read cannot satisfy it. The reviewers disagreed on whether the longer chair answers were worth reading. Some made clear that a reservation still left the chairs undelivered.
- **Test what happened.** [MT-Eval](https://aclanthology.org/2024.emnlp-main.1124/) distinguishes follow-ups from independent questions. [Anthropic’s evaluation guide](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) recommends repeated trials, transcripts and checking actual outcomes. The tests now resume real contexts, change facts and record tool order. A model’s claim about reading a file is insufficient on its own.

## How to interpret the counts

All live subjects were separate Windows CLI agent sessions outside the checkout. The runner checked their working directories and ancestors for project instructions. Codex used a separate home, ignored user configuration and disabled project instruction bytes. Claude used safe mode with restricted tools. OpenCode used standalone sessions, an isolated configuration and disabled external skills and Claude instructions. None of the live subject runs relied on `AGENTS.md` or `CLAUDE.md`. These tests measure the session instruction and explicit file routes. Automatic skill matching, instruction inheritance in nested agents, compaction, long background jobs and desktop rendering remain unverified.

The runner gave each subject the same request and local files. In the main comparison the skill body appeared once, in the first user message. Later turns supplied only new questions and any new files. Sessions resumed by ID. Codex turn metadata confirmed the requested models and Low effort. Claude responses identified the models and the CLI requested Low. OpenCode session exports confirmed the model and Low variant. Neither requested Luna identifier was supported by the signed-in Codex account. No substitute was used.

The transcript covers every captured assistant text block, including first messages, commentary, checkpoints, explanations and closing answers, whether correct or flawed. It excludes user text, tool calls and results, application UI, private reasoning, and protected copy and handoff controls. Codex phases identify commentary. For Claude and OpenCode, text before the last tool is intermediate, with all later text counted as final. This preserves split answers. It cannot prove when an interface displayed a message. There was no tool for sending separate questions in these trials.

A word is a whitespace-separated piece containing a letter or digit. Reference tokens use `o200k_base` separately on each text block. Both retain Markdown source except link destinations. Totals give more weight to longer baseline sessions. Exact word counts, checks, corrections and all drafts are in the [replay](../tests/sessions/README.md).

A third round of High-effort reviewers compared the five export sets. They disagreed on the best answer for several hosts. They found partly implicit source checks and some unnecessary narration even in the shorter versions. See the [individual judgments and trace hashes](../tests/sessions/reviews.json). Across development, controls and the separate longer check, the [archive](../tests/sessions/observations.jsonl) contains 340 complete sessions and 1,415 turns. Most were exploratory. They are not 340 independent comparisons of the shipped wording.
