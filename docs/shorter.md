<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# A /shorter command, and shorter end-of-task reports

December 19, 2026 · [Invented cases, replies and grades](../tests/realuse/README.md#shorter-and-end-of-task-reports)

**Neither change shipped. A `/shorter` command made the first follow-up about half as long as a plain "too much text", but it dropped more risks, blockers and actions. A SimplySay rule for end-of-task reports cut 16% of words on new tasks with about the same facts overall, but it lost facts on DeepSeek and Sol there, and on older tasks Claude Haiku kept 13 points fewer facts with it. `j1` stays as it is.**

## Why we tried

One person still often wrote "too much text" or added "concisely" to status questions while SimplySay was installed. We tagged 47 such requests from December 17 to 19 by the text that was loaded in that session. The logs are private and not in this repository:

| Loaded text | Complaints after a long reply | Words in that reply |
| --- | ---: | ---: |
| `i1` (previous text) | 3 | 327 to 501 |
| None (trial "off" arm, or a route without SimplySay) | 5 | 169 to 702 |
| `j1` (current, live since 19:00 UTC on December 19) | 0, in only 8 replies | |

- Every complaint with `i1` loaded followed an end-of-task report after long tool work, with 6 to 20 bold section labels. `i1` asks for about 50 words and no headings, so the agent had the text and didn't follow it.
- With `i1` loaded, 5 of about 9 up-front "concisely, what changed?" requests still got 176 to 405 words.
- One plain "too much text" was usually enough: the next reply was 75% to 86% shorter.
- There is too little `j1` data to say whether it has the same problem.

## What we tested

Five invented end-of-task cases, written by a separate agent that saw no wording and no real chat. Each has files that record finished work with buried risks, a first question ("I'm back. What happened?"), a follow-up after "too long" (what do I do next, is anything left, the practical change, a list for an email), and "still too long".

- **First reply:** no skill, `j1`, and the candidate rules `k1` and `k2`. Both ban bold labels, put what they must do or decide early in a report, and treat sizes as limits when the person asks for concise text. `k2` also keeps "what got done and what changed for them".
- **Follow-up:** after the same `j1` first reply, either a plain "Too much text to read. <focus>" or `/shorter <focus>`, then "Still too long." or `/shorter`. The session was forked so both follow-ups saw the same first reply. `/shorter` was simulated by putting the skill body after the command.
- The first `/shorter` wording ([`shorter-s1`](../tests/realuse/arms/shorter-s1.md)) is trial 1 and the second is trial 2 of the `j1short` arm.
- Models: Claude Opus 5.5 medium and DeepSeek V4.1 Flash low on all 5 cases, GPT-6.2 Sol medium on 2. One run per round. Two judges, Claude Opus 5.5 and Claude Sonnet 5.5 (no GPT judge this time). For follow-ups, a fact counted only if that reply stated it, because the reader skipped the long one.

## Results

**`/shorter`** (second wording, [`shorter-s2`](../tests/realuse/arms/shorter-s2.md)):

| Follow-up | Words, reply 2 | Must-keep items, reply 2 | Words, reply 3 | Must-keep items, reply 3 | Clear (1 to 5) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Plain "too much text" | 61 | 81.3% | 32 | 67.7% | 4.54 |
| `/shorter` | 33 | 67.2% | 29 | 61.5% | 4.21 |

The first wording was the same: 30 against 59 words, 62.5% against 75.5% of must-keep items. Wrong claims per chat were 0.25 with `/shorter` against 0.13. It cut the consequence from each item ("buy the plan by Dec 23" instead of "or reminder texts stop") and, when asked again, sometimes only said it couldn't get shorter.

**End-of-task rules, first reply:**

| Text | Words | Needed facts | Clear | Wrong claims per chat | Replies with a heading or a bold label line |
| --- | ---: | ---: | ---: | ---: | ---: |
| No skill | 228 | 97.1% | 4.08 | 0.08 | 100% |
| `j1` | 165 | 96.1% to 96.9% | 4.33 to 4.54 | 0.13 to 0.21 | 21% |
| `k1` | 133 | 91.9% | 4.67 | 0.04 | 0% |
| `k2` | 139 | 96.1% | 4.54 | 0.00 | 8% |

No skill and `k1` ran in round 1, `k2` in round 2; `j1` ran in both, which gives its ranges. `k1` left out what changed and what was checked. `k2` adds back "what got done and what changed for them", and its facts overall came back, but only Opus gained: on DeepSeek it kept 96.3% against 98.8% with `j1`, and on Sol 87.5% against 93.8%. It went on to the older `held4` tasks (Claude Haiku 5.5 medium and DeepSeek V4.1 Flash low on all 10, GPT-6.2 Sol medium on 3, one run):

| Model | `j1` facts | `k2` facts | `j1` words | `k2` words |
| --- | ---: | ---: | ---: | ---: |
| Claude Haiku 5.5 | 92.2% | 79.5% | 181 | 145 |
| DeepSeek V4.1 Flash | 93.0% | 95.1% | 140 | 135 |
| GPT-6.2 Sol (3 tasks) | 75.0% | 76.1% | 53 | 50 |
| All | 89.8% | 85.5% | | |

On the one task where the reader is another agent, `k2` kept more (95.8% against 91.7%). Wrong claims were about the same (0.48 against 0.43 per chat). Haiku used a heading or bold label line in 14% of `j1` chats and in none with `k2`.

## Decision and next steps

- **`/shorter`: not shipped.** A plain "too much text" already gets short replies that keep more of what matters. A future version would have to keep each item's consequence and be tested again.
- **`k2`: not shipped.** It loses facts on Haiku, DeepSeek and Sol. The sample is small (one run), so the next test is the bold-label ban alone, which cut labels from 21% of first replies to 0% to 8%. It was never tested without the other rules.
- **`j1`:** check real use again once the trial has more `j1` sessions, and see whether end-of-task reports with `j1` still get "too much text".
