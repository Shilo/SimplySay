# Testing /expand

The skill rewrites one answer. With SimplySay active, the target is the answer the agent would normally give. Without SimplySay, the target is a deeper explanation. A fresh generation cannot reproduce an unwritten draft exactly.

## Final comparison

Each model answered the same four synthetic requests in separate sessions with SimplySay on and off. Both sessions had the on-demand skill available. Each first response was followed by expansion and a new request. The handoff also had an unrelated earlier turn. This gives 24 sessions and 78 replies for the final wording. Each row below shows word counts, including Markdown tokens separated by spaces.

| Model and case | Normal | SimplySay | Expanded with SimplySay | Expanded alone |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.2 Sol medium · venue | 91 | 42 | 139 | 188 |
| Sol · garden update | 99 | 57 | 104 | 162 |
| Sol · engineering handoff | 128 | 62 | 140 | 270 |
| Sol · ETags | 265 | 88 | 303 | 754 |
| Opus 5.5 medium · venue | 151 | 74 | 301 | 403 |
| Opus · garden update | 153 | 117 | 213 | 295 |
| Opus · engineering handoff | 217 | 232 | 528 | 741 |
| Opus · ETags | 724 | 145 | 719 | 1842 |
| DeepSeek V4.1 Flash low · venue | 65 | 41 | 154 | 142 |
| Flash · garden update | 116 | 61 | 127 | 160 |
| Flash · engineering handoff | 101 | 22 | 148 | 172 |
| Flash · ETags | 1160 | 90 | 377 | 1814 |

## What changed

- All 12 standalone expansions were longer. Examples include calculations for seating and budget margins and worked HTTP exchanges.
- All six venue rewrites chose Elm, retained the Thursday noon deadline and explained why Cedar and Pine failed. All six garden rewrites included the 17 cleared branches, entrance details, rail closure and relocated sale.
- All six handoffs omitted the earlier museum topic and kept the staging results, missing concurrent test, owner and deadline. The next answer was exactly “Jo” in all six sessions.
- After the garden rewrite, an unrelated question about a thermos got 50, 60 and 43 words with SimplySay versus 92, 250 and 164 without it, in table order. The one-reply override did not persist in this check.

## Limits and delivery

Length is an imperfect proxy for detail. Opus expanded the handoff to more than twice its normal length and added possible deployment risks. Flash covered the core caching steps but omitted the baseline discussion of weak validators. Opus inferred that the north entrance was the only way in from instructions to use it. Check source-sensitive wording before sending a draft. One run per final condition cannot establish a success rate.

A temporary adaptation of [the live runner](../tests/realuse/live.mjs) ran outside the checkout in isolated work directories. Codex used `$expand` and Claude Code used `/simplysay:expand`. OpenCode CLI skill discovery was inconsistent in development. The final Flash comparisons supplied the skill body at the expansion turn, so they test the instructions independently of discovery. A separate OpenCode 2.2.6 terminal test confirmed that selecting `expand` from `/skills` inserted `@expand` and sent the skill body to a local test endpoint. Typing `/expand` alone did not match a command.

Earlier versions routinely added extra advice or promises in Opus drafts. The final draft instruction explicitly prevents making commitments for the sender. The garden rerun dropped the unsupported promise of a follow-up.

[Saved prompts and replies](../tests/realuse/expand.json) contain synthetic conversation text only. Run `node tests/realuse/report-expand.mjs` to recount words, check selected terms, and verify the unrelated-topic and one-word follow-up checks without calling a model. Term checks cannot establish factual accuracy.
