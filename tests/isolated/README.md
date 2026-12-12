# Checking SimplySay

## Replay the saved evidence

[report.py](report.py) reads the saved JSON and archived draft 21. It does no inference and never executes response text. Use Python with `tiktoken` 0.14.0. The first use can download the tokenizer vocabulary. From an external copy with the same relative paths run

```sh
uv run --no-project --with tiktoken==0.14.0 python tests/isolated/report.py
```

The report validates the skill and task hashes, pairs, tool records, copy and JSON fixtures, handoff values and teaching example. The judgment of meaning is separate. Read the [results](../../docs/isolated-results.md) and [review decisions](reviews.json).

## Run new live comparisons

These consume model usage. Keep all live work in a fresh external directory. The runner rejects a checkout, an instruction file in an ancestor directory or invocation from a different working directory. Never toggle instructions in a real project for this comparison.

1. Create a new empty folder outside any repository. Keep the test files, profiles and outputs there. Check the folder and every parent for instruction files.
2. Copy [run.mjs](run.mjs), [cases.json](cases.json), [route.json](route.json), [shipments.csv](../sol/shipments.csv) and [SKILL.md](../../skills/simplysay/SKILL.md) into that folder. Copy [the earlier task prompts](../sol/cases.json) into it as `original.json`.
3. Use the logged-in hosts listed below. Keep profiles free of user and project instructions. For Codex use a dedicated authenticated `sol-home` inside that folder. On Windows point `CODEX_EXE` at the actual executable if your shell uses a wrapper. Keep credentials out of the results and the repository.
4. Change to the external folder. Run a group once with `off` and once with `on`. Alternate which goes first across tasks. Use an empty results directory for a new replication. The runner skips an existing result to avoid double charges.
5. Inspect every message, tool record and claimed outcome before comparing lengths. For new unseen questions, fix the skill first and use new prompts. Remove disposable files after preserving the evidence you need.

For example, these commands exercise one question on Claude. Other host keys are `sol` and `flash`.

```sh
node run.mjs haiku holdout off kiosk
node run.mjs haiku holdout on kiosk
```

Omit the last argument to run a whole group. The groups are `practice`, `evaluation`, `workflow`, `confirmation`, `holdout` and `preservation`. Only the first five contribute to brevity measurements. Follow-ups contain earlier facts in a single prompt. The file tasks read only local, synthetic inputs. The `on` arm uses the text below the YAML metadata. It never asks the subject to invoke another model or find a skill file.

| Host used | Requested model | How instruction sources were isolated |
| --- | --- | --- |
| Codex 0.177.3 | `gpt-6.2-sol` high | Separate [Codex home](https://learn.chatgpt.com/docs/agent-configuration/agents-md), ignored user config, zero project instruction budget, ephemeral session and read-only tools |
| Claude Code 2.1.346 | `claude-haiku-5-5` low | [Safe mode and restricted mode](https://code.claude.com/docs/en/cli-reference), no session persistence or configured MCP servers, no tools except Read on file tasks |
| OpenCode 2.2.6 | `opencode-go/deepseek-v4.1-flash#low` | [Standalone host](https://opencode.ai/docs/cli/), empty home and configuration directories, disabled project and Claude instructions, archived sessions |

The runner records the requested model and effort. It checks Claude's assistant model field and OpenCode's exported model and variant. The Sol JSON events used here do not independently attest to the backend model. OpenCode can keep its ordinary archived session records in its application data store.

## Reading the archive

[observations.json](observations.json) contains the final pairs and preservation runs. The only path substitution in the messages is `OUTPUT/` for temporary local link destinations. [development.json](development.json) stores prior variants and unsuccessful alternatives in compact rows with the schema in `fields`. For the selected draft the results are in the main observations file. Before publishing a new archive, remove local paths, retain failed comparisons separately and ensure the source files match the measured prompts.

The two reviews used the same prompts and visible messages, randomized pair order and reversed presentation. The [first review](first-review.json) covered 39 pairs. The [final review](reviews.json) covered 69. The labels `on` and `off` in these files were restored after review.
