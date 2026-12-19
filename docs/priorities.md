# Direction and priorities

December 19, 2026. This page sets the direction for the next changes to SimplySay and to a possible `/shorter` command. Read it before you plan new tests.

## Goal

Make replies as short and as plain as possible, and keep the facts the reader needs, within reason. Both parts count.

Length target: on each big model, a reply should have at most half the words of the same reply with no skill. Above that, the reader still finds it too long. A reply that keeps every fact but is too long still fails the goal. A reply that is short but drops a needed fact also fails it.

"Plain" means the style of ASD-STE100 Simplified Technical English, adapted for chat: one idea per sentence, short sentences, active voice, common words, the same word for the same thing, complete sentences, and the action first.

## Ship rule

Commit and ship every change that the tests judge a real improvement: noticeably shorter on the big models, with important facts kept close to no skill, and no worse to read. The 50% length target is the goal to work toward, not a gate. Keep the current text only if the new one clearly loses important facts on the big models. Confirm each change on fresh cases first, as a sanity check.

## Which models count most

Tune for the big models that people use most: Claude Opus, Claude Sonnet and GPT Sol. Models get better at following instructions over time, so the text should not grow to fix the weakest model.

Small models (Claude Haiku, DeepSeek Flash) are guards, not targets. A new text must not make them much worse. A small loss on them is acceptable if the big models get clearly shorter or better.

## What is important

- Shorter replies on the big models. This is the main open problem.
- No loss of needed facts on the big models: answers, actions, deadlines, risks, failures, blockers, numbers, names and commands.
- Plain, easy sentences (ASD-STE100 style), not fragments or labels.
- Fair tests: compare at the same length, fix the ship rule before reading results, confirm on fresh cases.
- Low GPT cost: Claude models judge. GPT models are used only for small final checks.

## What is less important

- Extra rules that exist only to help small models.
- Short instruction text for its own sake. The skill or command can be as long as it needs to be. Only the reply it produces counts.
- A command that only ties with typing "too much text". It must clearly beat it, or it has no purpose.

## Findings so far

### The length problem is mostly the big Claude models

Words per reply and needed facts kept, on the fresh `held4` cases (`node tests/realuse/report.mjs held4 h4 off,i1,g10,g13`; `g13` is `j1`):

| Model | No skill | `i1` (old, short) | `j1` (current) |
|---|---|---|---|
| Claude Opus, medium | 272 words, 93.9% | 115 words, 85.2% | 207 words, 96.3% |
| Claude Sonnet, medium | 272 words, 92.0% | 92 words, 79.3% | 182 words, 91.2% |
| GPT Sol, medium | 127 words, 85.0% | 42 words, 64.3% | 69 words, 80.3% |
| GPT Astra, high | 153 words, 86.5% | 61 words, 73.0% | 89 words, 87.5% |
| Claude Haiku, medium | 251 words, 88.3% | 111 words, 75.4% | 151 words, 82.6% |

- With `j1`, Opus and Sonnet still write about 200 words, only about 25% fewer than with no skill (76% and 67% of no-skill length). Sol is at 54% and Astra at 58%. All are above the 50% target.
- On Opus, `j1` keeps more facts than no skill, so there is room to cut.
- GPT models are already short with `j1` (70 to 90 words). On Sol the problem is facts (5 points fewer than no skill), not length.
- `i1` was short but lost facts on every model, Opus included (9 points). So the answer is not to go back to `i1`.
- The `held2` and `held3` sets show the same pattern.

### Telling the model to keep facts works, a word limit undoes it

- `j1` tells the model to keep needed facts and lists them, with a check before sending. On big models this works.
- Stronger "keep everything" wording kept more facts but made replies longer (`g12`: 174 words on `held2`).
- A hard word limit (for example "about 50 words") made every model drop facts, because the facts did not fit.
- Not yet tried on the main skill: a fixed rewrite procedure (list the needed facts, write each as one short sentence, cut only what is not on the list, check the list before sending). Its goal is to save words by shortening sentences, not by dropping facts.

### `/shorter` has not beaten "too much text" yet

Details are in [shorter.md](shorter.md).

- The first test was unfair. The command had a harder word target than the plain request, so it lost facts.
- The best design so far (`sv7`, a priority list with examples) won on practice cases. On fresh cases it was 33% shorter but kept about 3 points fewer facts and read less clearly, because its lines became fragments.
- A long request written by hand kept the most facts (90%) but was a third longer than "too much text".
- What a command can do that three words cannot: ask for ASD-STE100 style, keep warnings in full sentences, and name what was left out so the reader can ask for it.

### Other brevity skills

Details are in [rival-comparison.md](rival-comparison.md).

- Caveman (the most popular) cuts words by dropping grammar. It kept facts but read worse in our tests. Its own numbers show only 3% fewer output tokens than "Answer concisely", and it publishes no fact-loss results.
- TLDR reports 62 to 70% shorter replies with the same accuracy. Its test used 32 single-turn questions with no tools. It states that it loses on tool-heavy agent work. Our old `i1` also looked fine on that kind of test and lost facts only on real, tool-heavy tasks. So the two results do not conflict.
- Rules worth using: never drop "not", "never", "only" or "except", and keep numbers exact. Write warnings, irreversible actions and step order as full sentences. If a short wording is not really shorter, use the plain one.

## Next steps

1. Make a `j2` that cuts replies to at most half the words of no skill on each big model. On `held4` that is about 136 words for Opus and Sonnet and about 63 for Sol. It must keep at least as many facts as no skill and read at least as clearly as `j1`. Test with Claude models and a Claude judge. Haiku is the guard: no more than 3 points below `j1`.
2. Check Sol and Astra length and facts with a small final run only, to keep GPT cost low.
3. Keep working on `/shorter` with the same goal: clearly shorter and plainer than "too much text" with the same facts on big models.
4. If `j2` ships, run `setup` for each host, and add a `j2` marker to the owner's private tracking scripts so reports can tell the versions apart.
