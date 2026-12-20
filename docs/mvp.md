<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Smallest instructions that keep the results

December 20, 2026 · Phase 2 of the [priorities](priorities.md)

Goal: make both skills use as few instruction words as possible without hurting the replies. A cut "holds" when, on Opus, Sonnet and Sol, practical facts stay within about 3 points, reply length within about 5%, and clarity and wrong claims are no worse. Each cut is tested alone first (2 runs on Opus and Sonnet, 1 on Haiku and DeepSeek Flash), then the cuts that hold are combined and confirmed on fresh tasks with Sol.

Token counts are estimates (characters divided by 4).

## Starting point

| Skill | Words | Characters | About tokens |
| --- | ---: | ---: | ---: |
| SimplySay (`n6s`) | 294 | 1,613 | 400 |
| `/shorter` (`sv8`, body) | 438 | 2,600 | 650 |

## Round 1: one cut at a time

SimplySay arms ([texts](../tests/realuse/arms/)):

- `x1`: tighter scope line (not tested; the tests cannot measure it).
- `x2`: tighter "work silently" line.
- `x3`: drop the closing check line.
- `x4`: shorten the size rules ("Give detail only if they ask.").
- `x5`: merge "if a step is risky…" into the risks sentence.
- `x6`: drop the example sentence.
- `x7`: shorten the STE line to the name and two rules.
- `x8`: drop "Cut it if they would act the same."

`/shorter` arms: `sA` drops the bad and good example, `sB` drops the "because" reasons, `sC` folds the STE list into one line, and `sD` drops "If it is for someone else, make it ready to paste."

### Round 1 results

SimplySay on `held6` (8 tasks; 2 runs on Opus and Sonnet, Opus judge). Instruction words, reply words, practical facts kept:

| Arm | Instruction words | Opus | Sonnet | Haiku (guard) | Verdict |
| --- | ---: | --- | --- | --- | --- |
| `n6s` | 294 | 119 words, 92.9% | 102, 78.3% | 91, 75.5% | baseline |
| `x2` tighter "work silently" | 275 | 113, 93.9% | 92, 74.5% | 106, 76.4% | borderline (Sonnet -4) |
| `x3` no closing check | 278 | 123, 95.3% | 90, 77.8% | 101, 74.5% | holds |
| `x4` shorter size rules | 282 | 117, 94.3% | 99, 74.5% | 95, 66.0% | fails (Haiku -10) |
| `x5` merged risk lines | 279 | 114, 93.9% | 101, 77.8% | 84, 75.5% | holds |
| `x6` no example | 281 | 126, 93.9% | 96, 73.1% | 101, 72.6% | fails (Sonnet -5, Opus +6% words) |
| `x7` short STE line | 279 | 124, 93.9% | 104, 81.6% | 110, 84.9% | holds |
| `x8` no "cut it if they would act the same" | 286 | 117, 93.4% | 92, 66.5% | 85, 56.6% | fails badly |

What had to stay: the example sentence, the full size rule ("name every open item"), and "Cut it if they would act the same". Without that last sentence, Sonnet and Haiku kept 12 to 19 points fewer practical facts. The keep test needs both halves.

`/shorter` on the fresh cases (7 tasks; replies 2 and 3; 2 runs on Opus and Sonnet, Opus judge):

| Arm | Body words | Opus | Sonnet | Verdict |
| --- | ---: | --- | --- | --- |
| `sv8` | 438 | 32 words, 79.0% | 47, 81.3% | baseline |
| `sA` no bad/good example | 331 | 39, 87.9% | 52, 83.5% | fails (replies 11% to 22% longer) |
| `sB` no "because" reasons | 365 | 34, 83.0% | 50, 79.0% | fails (Sonnet wrong claims 0.64 vs 0.29) |
| `sC` STE list in one line | 388 | 32, 79.5% | 45, 82.1% | holds |
| `sD` no "ready to paste" line | 427 | 38, 86.2% | 51, 79.9% | fails (Opus replies 19% longer) |

The reasons and the example keep `/shorter` replies short and correct, which matches the research.

## Round 2: combined cuts, confirmed on fresh tasks

- `y1` (224 words): `n6s` with `x1`, `x2`, `x3`, `x5` and `x7`.
- `y2` (243 words): the same without `x2`.

Fresh `held4` + `held5` (18 tasks; 2 runs on Opus, Sonnet and Sol; 1 run on the guards). Reply words as a share of no skill, and practical facts kept, Opus judge (DeepSeek Flash judge in brackets):

| Model | `n6s` (294 words) | `y1` (224) | `y2` (243) |
| --- | --- | --- | --- |
| Opus | 47%, 91.3% (90.4) | 45%, 88.5% (87.0) | 47%, 93.3% (88.9) |
| Sonnet | 44%, 81.3% (83.9) | 40%, 80.5% (80.5) | 42%, 81.5% (81.3) |
| Sol | 46%, 75.0% (76.9) | 44%, 71.2% (70.4) | 45%, 70.7% (71.2) |
| Haiku (guard) | 47%, 80.8% | 45%, 76.9% | 45%, 73.1% |
| DeepSeek Flash (guard) | 32%, 86.1% | 37%, 82.2% | 36%, 87.5% |

On DeepSeek Flash (1 run), the cuts made replies about 12% longer, not shorter: `n6s` about 80 words, `y1` and `y2` about 90.

Both hold on Opus and Sonnet, but both lose 4 to 7 points on Sol with both judges. Round 1 had no Sol, so the cut that hurts Sol is not known. By the rule, neither ships.

`/shorter` `sC` on Sol (2 runs, 7 tasks): 10 words against 13 for `sv8`, but 38% practical facts against 46% (Flash judge: 32% against 39%). It fails, so `sv8` stays.

## Round 3: the Claude-safe cuts on Sol and DeepSeek

The cuts that held on Claude in round 1, tested one at a time again on `held6`, now with 2 runs on GPT-6.2 Sol and DeepSeek V4.1 Flash (Opus and Sonnet reuse their 2 round-1 runs). Practical facts, Opus judge (Flash judge in brackets), and reply words:

| Arm | Words saved | Opus | Sonnet | Sol | DeepSeek Flash | Verdict |
| --- | ---: | --- | --- | --- | --- | --- |
| `n6s` | 0 | 119 w, 93.9 (93.4) | 102 w, 78.3 (75.9) | 48 w, 69.3 (70.3) | 76 w, 86.3 (87.3) | control |
| `x2` tighter "work silently" | 19 | 113 w, 93.9 (92.5) | 92 w, 71.7 (72.2) | 48 w, 64.2 (68.9) | 72 w, 80.7 (79.7) | fails (Sonnet, Sol and Flash -4 to -8) |
| `x3` no closing check | 16 | 123 w, 94.8 (93.9) | 90 w, 75.5 (73.6) | 49 w, 68.9 (67.5) | 69 w, 82.1 (77.8) | fails (Flash -4 to -10) |
| `x5` merged risk lines | 15 | 114 w, 94.3 (91.0) | 101 w, 78.3 (76.9) | 49 w, 67.9 (68.9) | 80 w, 86.3 (85.4) | nearly holds; Sol wrong claims 0.44 vs 0.25 (Opus judge) |
| `x7` short STE line | 15 | 124 w, 95.8 (93.4) | 104 w, 82.5 (80.2) | 48 w, 68.4 (69.8) | 81 w, 85.4 (82.5) | fails (Flash wrong claims 0.63 vs 0.19, replies 7% longer) |

Only `x5` came close, and it saves 15 words (5%) with slightly more wrong claims on Sol. That gain is too small for another confirm run, so Phase 2 stopped.

## Result: no cut shipped

| Skill | Before | After | About tokens |
| --- | --- | --- | --- |
| SimplySay | `n6s`, 294 words, 1,614 characters | unchanged | 400 |
| `/shorter` | `sv8`, 438 words, 2,347 characters | unchanged | 590 |

Phase 2 stopped after round 3. Cuts that held on the Claude models lost facts or added wrong claims on Sol or DeepSeek, and the one near-hold saved only 5%.

Lessons:
- The keep test needs both halves. "Keep a fact if, without it, they would act differently" works only together with "Cut it if they would act the same". Without the second half, Sonnet and Haiku lost 12 to 19 points.
- The example sentence pays for itself in both skills. Without it, replies got longer and lost facts.
- The "because" reasons in `/shorter` keep Sonnet from making wrong claims.
- Test cuts on Sol from the first round. Sol responds to small wording changes that the Claude models ignore.

Open idea: none worth a run now. A new skill text should be tested on Sol and DeepSeek from its first round.
