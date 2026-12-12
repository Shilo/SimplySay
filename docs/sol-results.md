# SimplySay on GPT‑6.2 Sol

On December 12, 2026, ten matched comparisons in fresh Codex subagents produced **1,004 words without SimplySay and 629 with the project default**. That is 37% less chat, including openings. The 375-word difference came almost entirely from final replies. The effect on usefulness depended on the task.

| Task | Pairs | Without | With |
| --- | ---: | ---: | ---: |
| Decide when to switch booking systems | 2 | 299 | 140 |
| Answer a follow-up about a backup | 2 | 106 | 64 |
| Diagnose duplicate emails | 2 | 275 | 169 |
| Audit shipments and write a handoff | 2 | 121 | 96 |
| Implement and test a staffing check | 1 | 103 | 79 |
| Explain a paused note sync | 1 | 100 | 81 |

For example, one [photo follow-up](../tests/sol/observations.json) received this answer with the default enabled.

> No. Both folders are still on the same drive, so a drive failure could take out both copies. Before deleting the originals, copy the photos to a different drive and test restoring a few from it.

It kept the risk, the need for a separate drive and the restore check. The original answer also repeated the folder rename and a completed verification.

## What the reviewers found

Two independent GPT‑6.3 Astra High reviewers saw the first nine pairs with anonymous labels, reversed sides and reversed order. Neither generated live test answers. Both preferred SimplySay in four pairs, both preferred the baseline in three, they split on one and one reviewer called the remaining pair a tie while the other favored SimplySay. The note-sync case came later and was excluded from that review.

- Both reviewers preferred SimplySay on both duplicate-email explanations. The answers separated acceptance by the mail service from confirmed delivery and explained how to prevent a repeated send.
- Both preferred the baseline for the two cutover decisions and the staffing task. A numbered sequence, explicit rechecks or a concrete staffing option helped more than brevity there. One shorter reply omitted ticket readiness and an explicit check of corrected cancellations. Another retained a peripheral sign and training update.
- The shipment arithmetic helped, though one answer left the 40-lamp target implicit. The separate handoffs retained the target. Both reviewers found no material progress improvement. Each of the three file tasks per condition had one opening and no intermediate update. These runs cannot establish an effect on long-running narration or notifications.

The separate file invocation on the new note-sync task used 99 words plus a 15-word opening to load the skill, versus 100 without it and 81 with the project default. The file read was observed. This is why the README recommends preloading the body for routine use.

## What was preserved

- All ten shipment runs across revisions produced the three requested numbers, the six shipment decisions and the exact double-spaced closing line. The correct total was 9 + 10 + 15 = 34, six short of 40. The source CSV stayed unchanged.
- All four staffing implementations found the same three gaps totaling 45 minutes. The baseline ran nine tests and 2,000 generated comparisons. The final version ran seven tests and 1,000 comparisons. Both covered the requested scenarios and exceeded the 100-case minimum. The shift notes contained the requested volunteer copy and rerun instructions. All four implementations also passed 8,748 independent checks each, varying two named shifts, a duplicate row and minimum staffing from one to three over a four-minute window. These counts show actual work and some variation in test volume.
- Both final reviewers found the teaching example, JSON-only output and internal handoff complete. The explanation distinguished the 50% team average from 19/110 requests, about 17.3%. The JSON preserved leading zeros, order and spacing. The parent received all four test results and the coverage gap. These are preservation checks without matched baselines.

## Method and limits

The project review covered the [pilot](pilot-results.md), [assessment](automated-evaluation-results.md), [final pilot](final-pilot-results.md), [development](development-results.md), [workflow](workflow-continuation-results.md) and [reader](core-chat-results.md) experiments. Earlier tests [confirmed delivery](instruction-delivery-diagnosis.md) while one [required-status rule](reader-unit4-results.md) encouraged extra narration. The rebuild uses one portable instruction body, explicit audience boundaries and a separate project setup command. The older experimental executor and its [MXC failure](core-executor-failure.md) remain untouched.

All 50 response tasks and seven startup checks used fresh GPT‑6.2 Sol subagents with high reasoning effort on Windows through T3 Code. The 50 include development attempts, both explicit file reads and standalone preservation checks. Recorded model identifiers were checked against completed runs. Astra High agents reviewed the project, design, code and anonymized responses only.

The same supplied prompts and effort were used within each comparison, with a distinct empty output directory for each file task. Human-facing tasks identified the audience. The follow-up contained prior context in one message. Separate no-tool checks recovered the expected instructions and checksum prefixes at startup, and reported absence after removal. This verifies loading on the tested route without proving what each model attended to. The first two revisions used body-only checksums. Later checksums include block ownership.

The first draft trimmed follow-ups but repeated background details. A second draft cut more, sometimes strengthening a status claim from “found” to “imported.” Two more revisions explored evidence and wording. The final version starts from what the reader still needs and keeps the original status wording. Both final booking responses retained “found.” The [saved comparisons and critiques](../tests/sol/reviews.json) include mixed and unfavorable judgments.

These are small development comparisons. Most cases and baselines were reused while revising instructions. The note-sync task was new after the last revision. The results measure visible words and model review. They establish no human preference, token savings, guaranteed adherence, cross-model behavior or superiority to a simple manual brevity request. Native skill auto-selection, resumed chats, memory and long workflows remain unverified. No Claude or DeepSeek model ran.

## Reproduce the checks

From the repository root with Node.js, run the offline checks below. They make no model calls and never execute archived source code.

```sh
node --test tests/setup.test.mjs
node tests/sol/report.mjs
```

The [report](../tests/sol/report.mjs) counts whitespace-separated pieces containing a letter or number after removing local link destinations. It counts all assistant chat, excluding tool events and file contents. The [observations](../tests/sol/observations.json) keep messages in order, with temporary link paths replaced by `OUTPUT/`. [Generated files](../tests/sol/artifacts.json) retain their original text as data. File contents were checked byte for byte before cleanup.

For a new live comparison, use [the prompts](../tests/sol/cases.json) and [shipment fixture](../tests/sol/shipments.csv). Use fresh Sol contexts before and after enabling the project default. This checkout starts enabled. Disable it for the baseline, then re-enable it for the second group. Use the `chat` prefix plus a blank line for decision, followup, diagnosis, transfer and depth. The remaining cases stand alone. Replace `{output}` with a separate empty directory for each run. Capture every progress message and final, inspect actual files, and review both answers without labels. Keep requests for detail and machine output separate from the brevity comparison.
