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

Results: in progress.
