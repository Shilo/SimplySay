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
- `/shorter`: `sC`, with a Sol check.

Results: in progress.
