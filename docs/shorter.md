<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# /shorter — Get a shorter version of the last reply

Type `/shorter` after a long answer. The agent rewrites it once, starting with the answer and keeping essential actions, deadlines and risks. The next reply uses your usual settings.

Try `/shorter next steps` to focus on what to do, or `/shorter for my boss` for a message you can send. Check important details against the original.

[Install this skill](install.md#install-one-rewrite-skill) · [Get more detail](expand.md) · [Automatic replies](simplysay.md)

## Test history

December 19, 2026 · [Invented cases, replies and grades](../tests/realuse/README.md#shorter-and-end-of-task-reports)

**Update, December 19: the owner chose to ship `/shorter` with `sv8`'s text anyway, as an optional command in [skills/shorter](../skills/shorter/SKILL.md). It is not part of the always-on SimplySay text. See [Released versions](#released-versions).**

**Neither change shipped at first. After a first pilot and four more rounds of an engineered `/shorter` command, no design clearly beat a plain "too much text" on new cases. The closest (`sv8`, with concrete Simplified Technical English rules) was 17% shorter on 7 fresh cases with the same facts and clarity. The ship rule asked for 20%, so a command would save the owner almost nothing over typing three words. A SimplySay rule for end-of-task reports cut 16% of words on new tasks with about the same facts overall, but it lost facts on DeepSeek and Sol there, and on older tasks Claude Haiku kept 13 points fewer facts with it. `j1` stays as it is.**

For more detail on the last reply, use [`/expand`](expand.md). You can [install either skill on its own](install.md#install-one-rewrite-skill).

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

## Round 2: an engineered command

The owner asked for a real try: a command that does what a long, careful hand-written request does, so typing it beats typing three words. The command's own length didn't matter; only the reply did. A tie counted as a fail, because `/shorter` costs about as much to type as "too much text".

**Ship rule, written before the last round was read.** On the first shortened reply, against plain "too much text": at least 20% fewer words with no more than 1 point fewer must-keep items, or at least 8 points more items with no more than 10% more words. Clarity no more than 0.1 lower and wrong claims no more than 0.1 higher. Within 3 points of a long hand-written request ([`hand`](../tests/realuse/arms/hand.md)) on items. The same on 4 fresh cases written later by a separate agent.

Claude Opus 5.5 medium, Claude Haiku 5.5 medium and DeepSeek V4.1 Flash low, all 5 cases, 2 runs per round. Claude judges only. Every design was compared with plain "too much text" after the same forked first reply.

| Round | Design | Words, reply 2 | Must-keep items, reply 2 | Clear | Wrong claims | Plain on the same runs |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 1 | Fixed layout, one line per item as "what, by when, what happens if not" ([`sv1`](../tests/realuse/arms/sv1.md) to [`sv3`](../tests/realuse/arms/sv3.md)) | 80 to 84 | 84.8% to 90.2% | 3.92 to 4.10 | 0.40 to 0.45 | 59 words, 78.8%, 4.70, 0.22 |
| 2 | Short layout with a "Do X by date, or Y" template ([`sv4`](../tests/realuse/arms/sv4.md), [`sv5`](../tests/realuse/arms/sv5.md)) | 46 | 71.2% to 72.1% | 4.30 to 4.32 | 0.46 to 0.50 | 55 words, 77.0%, 4.70, 0.14 |
| 3 | Step-by-step rewrite from the stated facts ([`sv6`](../tests/realuse/arms/sv6.md)) | 46 | 86.5% | 4.32 | 0.03 | 57 words, 79.4%, 4.55, 0.05 |
| 3 | Priority list with a good and a bad example ([`sv7`](../tests/realuse/arms/sv7.md)) | 47 | 88.5% | 4.45 | 0.10 | same |

- Round 1 kept more but was longer and stiffer, and a repeat call didn't get shorter.
- Round 2's template made agents invent or blur effects ("or reminders stay in sandbox" when the texts stop).
- Round 3: `sv7` passed the rule on these 5 cases (9 more points of items in 18% fewer words). So it went to the fresh cases.

**Fresh cases** (4 new cases, same 3 models, 2 runs):

| Follow-up | Words, reply 2 | Must-keep items, reply 2 | Words, reply 3 | Must-keep items, reply 3 | Clear | Wrong claims |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Plain "too much text" | 52 | 83.6% | 26 | 70.8% | 4.44 | 0.19 |
| Long hand-written request | 69 | 90.1% | 45 | 83.3% | 4.19 | 0.27 |
| `/shorter` (`sv7`) | 35 | 80.7% | 34 | 78.4% | 3.92 | 0.15 |

`sv7` was a third shorter but kept fewer items and read worse. Its lines became clipped ("staging link (QA password)"), and with a narrow focus such as "just the links" it dropped a review deadline, as plain did. It kept more than plain only after "still too long" (78.4% against 70.8%). The long hand-written request kept the most, but it was a third longer than plain. GPT-6.2 Sol was not run, to save GPT budget, because nothing was left to confirm.

## Final round: concrete writing rules

`sv8` adds to `sv7` concrete ASD-STE100 rules (one idea per sentence, about 20 words at most, active voice, the same word for the same thing, complete sentences, the action first and then its effect), a reason for each rule, and "keep each deadline or blocker even for a narrow question". `sv9` is `sv8` without the bad example. `sv10` adds a last line, "Left out: ...". The owner added one way to pass before the results were read: same facts and words, but clarity at least 0.3 higher and fewer words per sentence ([rule](../tests/realuse/shorter-ship-rule.md)). Claude Opus 5.5, Claude Haiku 5.5 and DeepSeek V4.1 Flash, 2 runs; 3 more fresh cases were added (7 in all).

| Cases | Follow-up | Words, reply 2 | Must-keep items, reply 2 | Words, reply 3 | Must-keep items, reply 3 | Clear | Wrong claims |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 practice | Plain "too much text" | 54 | 73.6% | 25 | 60.7% | 4.62 | 0.13 |
| | `sv8` | 50 | 78.0% | 42 | 76.8% | 4.48 | 0.22 |
| | `sv9` | 48 | 77.5% | 42 | 79.8% | 4.50 | 0.18 |
| | `sv10` | 62 | 85.4% | 55 | 82.7% | 4.08 | 0.15 |
| 7 fresh | Plain "too much text" | 46 | 75.3% | 21 | 59.5% | 4.46 | 0.25 |
| | Long hand-written request | 71 | 92.1% | 38 | 80.4% | 4.20 | 0.31 |
| | `sv8` | 38 | 76.0% | 38 | 77.4% | 4.46 | 0.26 |
| | `sv9` | 37 | 73.8% | 37 | 74.0% | 4.44 | 0.23 |
| | `sv10` | 54 | 82.0% | 48 | 80.8% | 4.08 | 0.25 |

- The concrete rules fixed the clipped lines: `sv8` read as clearly as plain on fresh cases (4.46 against 3.92 for `sv7`).
- No design passed: `sv8` was 17% shorter with the same facts, short of the 20% bar. `sv10` kept 7 points more but was 17% longer and less clear.
- Every command kept far more than plain after "still too long" (74% to 81% against 60%). Plain "too much text" sheds facts on a repeat; a command doesn't.
- A mechanical keep-every-fact procedure (`sv11`) was stopped before it ran, because the owner put small-model fact loss second.

## Decision and next steps

- **`/shorter`: not shipped.** No design clearly beat plain "too much text" on fresh cases. `sv8` came closest (17% shorter, same facts and clarity), and every command kept much more on a repeat call.
- **Where the fix belongs:** the follow-up only exists because the first reply was too long. The better target is SimplySay's end-of-task reports, so no follow-up is needed. `k2` tried that and lost facts on Haiku, so the next test is narrower (below).
- **`k2`: not shipped.** It loses facts on Haiku, DeepSeek and Sol. The sample is small (one run), so the next test is the bold-label ban alone, which cut labels from 21% of first replies to 0% to 8%. It was never tested without the other rules.
- **`j1`:** check real use again once the trial has more `j1` sessions, and see whether end-of-task reports with `j1` still get "too much text".

## Focus line for agents other than Claude Code

December 20, 2026. Only Claude Code fills in `$ARGUMENTS`. Setup now copies `/shorter` into skills folders that Codex and other agents read, so those copies say "Focus: the words the person typed after the command" instead (`sv8n`). Claude Code keeps `sv8`.

Test: the 7 fresh cases, 2 runs on Opus, Sonnet and Sol, Opus judge (tags `sn-fresh2`, `sn-fresh3`). In this test, `sv8` got the focus filled in for every model, so it is the best case.

| Model | `sv8` words, practical facts | `sv8n` words, practical facts | Plain "too much text" |
| --- | --- | --- | --- |
| Claude Opus 5.5 | 34, 80% | 36, 81% | 43, 76% |
| Claude Sonnet 5.5 | 46, 81% | 41, 79% | 39, 70% |
| GPT-6.2 Sol | 14, 53% | 11, 46% | 15, 52% |

`sv8n` is within noise on Opus and Sonnet, and 7 points lower on Sol. It shipped for a few hours in the folder copies, then the test below replaced it.

```
node tests/realuse/score-practical.mjs sn-fresh2,sn-fresh3 j1plain,sv8,sv8n follow
```

## One text for every agent: no focus line

December 20, 2026. Two texts were a risk, so we tested dropping the focus handling. Whatever the person types after the command reaches the agent anyway: Claude Code adds "ARGUMENTS: <words>" when the text has no `$ARGUMENTS`, and in Codex the words are part of the person's message.

- `sva`: `sv8` with the focus line removed, and no other mention of focus.
- `svb`: `sv8` with the focus line replaced by "If they typed words after the command, focus on those."

Same 7 fresh cases, 2 runs on Opus, Sonnet (Claude Code) and Sol (Codex), Opus judge (tags `sf-fresh2`, `sf-fresh3`). Reply 2 has a focus, reply 3 has none. Each host got the command the way it really sends it (`SHORTER_DELIVERY=real` in `branch.mjs`). `sv8` kept `$ARGUMENTS` filled in, as its best case.

| Model | `sv8` words, practical facts | `sva` | `svb` |
| --- | --- | --- | --- |
| Claude Opus 5.5 | 38, 84% | 35, 84% | 33, 81% |
| Claude Sonnet 5.5 | 52, 82% | 47, 81% | 44, 77% |
| GPT-6.2 Sol | 12, 45% | 11, 44% | 11, 45% |

**Shipped: `sva`, one text in the plugin and in every folder copy.** It matches `sv8` within 1 point on every model, with about 10% fewer words. Wrong claims per task were 0.21, 0.29 and 0.71 with `sva` against 0.21, 0.14 and 0.64 with `sv8` (Opus, Sonnet, Sol). The largest gap is 2 claims in 14 tasks.

```
node tests/realuse/score-practical.mjs sf-fresh2,sf-fresh3 j1plain,sv8,sva,svb follow
```

## Released versions

Each released text is in the commit that shipped it. To see a past text, run `git show <commit>:skills/shorter/SKILL.md`.

| Version | In use | Commit | Draft name in tests |
| --- | --- | --- | --- |
| `sva` | December 20, 2026 to now | see `git log -- skills/shorter` | `sva` in [tests/realuse/arms](../tests/realuse/arms/sva.md) |
| `sv8` | December 19 to 20, 2026 | `34d4f13` | `sv8` in [tests/realuse/arms](../tests/realuse/arms/sv8.md) |
