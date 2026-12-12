<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Visible words across whole conversations

December 12, 2026 · [Portable skill](../skills/simplysay/SKILL.md) · [Replay](../tests/compression/README.md)

**All 80 matched conversations were shorter.** With the body supplied once at the start, assistant messages used **81.4% fewer words** and **80.4% fewer visible tokens** in aggregate. The 75% goal held for three of five model averages. It held for words in 49 of 80 conversations and for reference tokens in 46. No Sol conversation reached 75% with this version.

| Low effort, 16 pairs each | Words before → after | Word reduction | Tokens before → after | Token reduction | Pairs at 75% fewer words | Progress messages |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GPT‑6.2 Sol | 3,003 → 1,205 | 59.9% | 3,879 → 1,581 | 59.2% | 0 | 21 → 21 |
| GPT‑6.1 Terra | 3,335 → 1,034 | 69.0% | 4,255 → 1,406 | 67.0% | 2 | 21 → 11 |
| Claude Sonnet 5.5 | 5,062 → 884 | 82.5% | 6,713 → 1,249 | 81.4% | 15 | 3 → 3 |
| Claude Haiku 5.5 | 6,316 → 848 | 86.6% | 8,147 → 1,252 | 84.6% | 16 | 2 → 2 |
| OpenCode DeepSeek V4.1 Flash | 7,618 → 733 | 90.4% | 10,569 → 1,099 | 89.6% | 16 | 14 → 5 |
| **Total** | **25,334 → 4,704** | **81.4%** | **33,563 → 6,587** | **80.4%** | **49** | **61 → 42** |

Each side includes 325 turns. The median word reduction was 78.9%, ranging from 35.5% to 95.2%. On 78 of 80 pairs, the skill at least halved the word count. The same prompts were used for multiple drafts, so these are descriptive results.

- **Final answers** used 4,617 words, down from 24,288 (81.0%).
- **Progress** used 87 words, down from 1,046 (91.7%). Openings before the first tool fell from 49 to 29. Sol still opened all 18 tool turns, using one word per opening.
- **Host usage** includes more than the prose people read. Reported output fell from 64,586 to 29,573 tokens. Input including cached context rose from 4,880,726 to 4,960,346. Combined usage rose 0.9%. Different clients count tools, cache and reasoning differently. These figures cannot establish cost savings or a consistent reduction in private reasoning.

## What worked

On the same 40 comparisons as the [earlier study](session-results.md), the previous draft used 4,344 words and the new one used 2,644. With no policy they used 13,007. That moves the reduction from 66.6% to **79.7%**. The new draft used 39.1% fewer words than the previous one. This comparison used the same saved controls.

The support questions covered an incomplete file transfer and a stale confirmation page. Across 20 matched pairs, the new instructions cut words from 8,166 to 1,297 and reference tokens from 9,921 to 1,592. Some drafts were adapted after seeing support answers. The [two additional scenarios](../tests/compression/reserved.json) tested ordinary follow-ups about library returns and website releases. The two rounds on those new questions saved 82.4% and 80.9% of words. Both finalists were written before their first runs on those questions. The results informed the final choice.

### Delivery matters

Giving the body once before the first request lets the agent use it for the opening. Asking the agent to read the file separately saved **76.6%** of words and **77.3%** of visible tokens on ten support comparisons. On those runs the agents spent 88 words on six progress messages versus 98 on six without the skill. A skill read cannot shorten an opening already sent. Automatic selection, desktop rendering, nested-agent inheritance and retention after context compaction remain unverified.

## Where shorter answers went wrong

An experimental ten-word rule reached 75% on both metrics in all ten of its initial support comparisons. It saved 92.2% of words in aggregate. On other questions it lost required information. Flash omitted the membership check before enabling checkout. Haiku dropped the name of the person responsible. A later allowance for extra words per required action still left some replies unclear about what had to be verified.

A GPT‑6.3 Astra High reviewer read 15 [anonymous comparisons](../tests/compression/review.json) of recorded answers on the same three scenarios across five hosts. It preferred the selected version in ten groups, the other flexible version in five and the strict limit in none. The reviewer saw no untreated control. These preferences describe the three drafts, with no measurement of human comprehension or reading time.

The selected version still had failures.

- **Decision details.** Some replies said a different tester must check both browsers without specifying that the changed address must appear immediately. Some library replies used “by 5” where the rule required arrival **before** 5. In the file-transfer case some agents sounded certain the edits were safe based on a local save record.
- **Timing.** All five supplied the requested cup shortage between the two reads. Haiku and Flash each missed one of the ten chair updates. We observed 13 of 15 requested checkpoints in the right place, compared with 12 of 15 without instructions. This measures order in the trace, not when text appeared on screen.
- **Protected work.** All five preserved the exact JSON, repeated handbook copy and four-row parent report with the failing case. Flash's accompanying example claimed all the integer cases passed despite the failed row. Haiku and Flash assumed a squaring rule the task did not specify. Correct reproduction alone cannot establish correct reasoning.
- **File access.** Some OpenCode sessions made extra search or read calls. In one exploratory draft Flash paused at the checkpoint and read the remaining file a turn late. These sessions remain in the archive. Tool names and argument filenames do not prove comprehension.

## How to read the numbers

[Replay the evidence](../tests/compression/README.md) or inspect the [ordered responses](../tests/compression/observations.jsonl). Each row in the table covers 16 matched conversations on one model at Low effort. Each context resumed by ID, with three to eight turns. The body appeared in the first user message only. Follow-ups included corrections, changed constraints, topic switches and requests to explain calculations. Eight comparisons per model use earlier controls, four use the new support questions and four use the added library and release questions. Several questions were repeated. Totals give longer controls more weight.

Live trials ran in separate folders outside any checkout. The [runner](../tests/sessions/run.mjs) rejected project and instruction files in the working directories and their ancestors. Codex used an isolated home, ignored user configuration and disabled project instruction bytes. Claude Code used safe mode with restricted tools. OpenCode used standalone sessions with an isolated configuration and disabled external skills and Claude instructions. There was no project `AGENTS.md` or `CLAUDE.md` in the test path. The clients were Codex 0.177.3, Claude Code 2.1.346 and OpenCode 2.2.6. Codex turn metadata and OpenCode exports confirmed model and effort. Claude responses confirmed model identity with Low requested at launch. The signed-in Codex account rejected both requested Luna versions. No other model was substituted.

A word is a whitespace-separated item containing a letter or digit. Visible tokens use the same `o200k_base` reference tokenizer for all hosts. Both measurements retain Markdown except link destinations. We count every captured assistant message, including flawed answers, required openings, intermediate findings and finals. Codex supplies phases. For the other clients, text before the last tool counts as progress. Tool payloads, interface elements, user input and private reasoning are outside this metric. Protected deliverables and parent reports have separate controls. The skill cannot suppress messages a host requires.

The [archive](../tests/compression/observations.jsonl) contains 616 complete sessions and 2,752 turns, including 29 distinct policy drafts, controls, separate file loads and preservation checks. Eleven attempts did not produce eligible complete traces. Eight Codex attempts returned an unexpected error event. OpenCode had an incomplete turn and two unexpected tool events. All eleven were repeated in fresh contexts. The [replacement key](../tests/compression/retries.json) covers nine attempts. The two early Flash replacements are identified directly in the [replay](../tests/compression/report.py). These are reliability limits. The percentages use completed conversations only.
