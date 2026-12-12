# What readers had to read

> This study used the earlier 10–20 word target in single prompts. See the [current session results](compression-results.md) and [recorded examples](benchmarks/).

December 12, 2026. Across **69 matched pairs**, SimplySay reduced visible chat from **9,229 words to 1,958**. The same text took **12,130 reference tokens without the skill and 2,524 with it**. Of the 69 replies, 68 were shorter and one matched the baseline word count.

| Model and effort | Words before → after | Fewer words | Visible tokens before → after | Fewer visible tokens |
| --- | ---: | ---: | ---: | ---: |
| Codex GPT‑6.2 Sol High | 1,472 → 537 | 63.5% | 1,809 → 673 | 62.8% |
| OpenCode DeepSeek V4.1 Flash Low | 3,846 → 629 | 83.6% | 5,248 → 814 | 84.5% |
| Claude Code Haiku 5.5 Low | 3,911 → 792 | 79.7% | 5,073 → 1,037 | 79.6% |
| All 69 pairs | 9,229 → 1,958 | **78.8%** | 12,130 → 2,524 | **79.2%** |

The pooled result gives more weight to longer answers. Sol started much shorter and had the smallest reduction. The 50% target held for each model in aggregate. Individual replies varied.

## How well it transferred

The first 19 scenarios per host included prompts reused to develop the skill. Four further questions were written and committed after the final wording was fixed. These covered a waiting list, a kiosk replacement, an inventory import and an ambiguous date. Across these **12 new pairs**, the skill cut 1,511 words to 262 (82.7%) and 1,954 reference tokens to 342 (82.5%). This small sample gives limited evidence about other work.

| New questions only | Fewer words | Fewer visible tokens |
| --- | ---: | ---: |
| Sol | 67.9% | 67.1% |
| Flash | 83.3% | 83.4% |
| Haiku | 87.0% | 86.4% |

The [saved messages](../tests/isolated/observations.json) include failures and the full explanations. For instance, when only the refund test remained, Haiku replied as follows.

> No. Refunds are untested, so keep the old kiosk running until a refund receipt prints on the new one.

## Progress and quality

Six file tasks per condition covered a shipment audit and a chain of six local notes on each model. All six enabled runs used tools and reported the requested results. The three agents correctly found 34 of 40 lamps and a shortage of six. All three found North Gate, the library desk and the unconfirmed volunteer. **Progress fell from 40 words to 16, with three messages in each group.** Sol still announced both tasks. Flash announced a different one. Haiku sent no opening in either case. These short tasks give no evidence of fewer interruptions in long sessions.

Two independent GPT‑6.3 Astra High reviewers read the final [anonymous pairs](../tests/isolated/reviews.json) in opposite order with left and right swapped. They judged practical usefulness, accuracy, clarity and completeness. They did no live testing. Human preferences remain unmeasured.

- Both preferred SimplySay in 32 pairs and the baseline in 24. Both tied five and marked both sides flawed in two. They differed on six.
- On Sol, both preferred the baseline in 12 pairs and SimplySay in five. Short answers sometimes lost a useful check or explanation. On the 12 new pairs, both preferred SimplySay in six and the baseline in three.
- Haiku left out the two-person check on a ballot comparison and the before-dispatch deadline in the six-file task. It guessed a year in a renewal question.
- Flash recommended taking a laptop after the reader said only a phone could travel. In the shipment task it blurred the difference between what the reader should do and what the agent was allowed to do.
- In separate preservation checks, all three final runs returned the exact two-sentence notice, valid ordered JSON with the required spaces, all four cases and coverage gaps in an internal report, and step-by-step explanations of 50% versus 17.3%. These checks are outside the reduction totals. The [earlier study](sol-results.md) tested generated code with an older skill.

## Token accounting

Visible tokens use the same `o200k_base` encoding on all chat text, keeping Markdown and removing local link destinations. This makes the three hosts comparable on what they wrote. Words are whitespace-delimited pieces with at least one letter or number. All visible openings and progress messages count. Tool events and file contents are separate.

Hosts also report usage for the whole run. Their conventions differ for reasoning, tool calls and cached context. These totals are descriptive, and adding them cannot establish a price.

| Host | Reported output | Input including cached context | Input + output |
| --- | ---: | ---: | ---: |
| Sol | 3,862 → 3,434 | 405,019 → 410,134 | +1.1% |
| Flash | 5,705 → 1,158 | 180,999 → 187,292 | +0.9% |
| Haiku | 12,743 → 6,893 | 108,820 → 119,064 | +3.6% |
| All | 22,310 → 11,485 (−48.5%) | 694,838 → 716,490 (+3.1%) | 717,148 → 727,975 (+1.5%) |

The policy costs 206 reference tokens every time it is supplied. Each session began from scratch. A later 81-token version reduced the 12 practice replies by only 30.2% in words, compared with 81.8% for the selected version. We kept the version that saved more reading. Load it once per context. Total token savings in ongoing sessions remain unverified.

## Method and limits

The [test runner](../tests/isolated/run.mjs) started fresh host processes outside the project with project and global instruction sources isolated. Each enabled prompt in the 69 pairs began with [draft 21](../tests/isolated/development.json). It used the same task text, host, effort and tools as its comparison. There was no extra model to rewrite answers. This measures an explicitly supplied skill. It leaves native discovery, inheritance by actual subagents, resumed conversations and long workflows open. The [earlier 37% result](sol-results.md) used different prompts and a different delivery route, which prevents a direct comparison.

[Development records](../tests/isolated/development.json) retain 22 policy texts, 421 other saved responses and the rejected Sol file attempt. Repeated prompts and reused baselines informed the revisions. [First-round reviewers](../tests/isolated/first-review.json) flagged missing conditions and unsupported assumptions. Draft 19 restored the phone-only constraint on Haiku but failed the exact notice by adding brackets. Draft 21 added literal-output guidance and more precise wording about verification. The four reserved questions were tested on this version. Draft 22 was a subsequent shorter alternative tested only on practice prompts.

The initial Sol file read was blocked. Enabling the unelevated Windows sandbox while keeping read-only access allowed the check to complete. The runner originally rejected Flash's extra directory listing on draft 16. The original session export confirmed the six reads and was recovered without replacing its answer. Some development calls failed or reconnected, including rate-limit responses. Incomplete calls are excluded. Every reported final pair has a completed response on both sides.

[Reproduce the measurements](../tests/isolated/README.md) · [Scenario text](../tests/isolated/cases.json) · [Earlier project design](design.md)
