# Whole-session compression checks

[Browse the conversations](../../docs/benchmarks/) · [Results and limitations](../../docs/compression-results.md) · [Prompts and files](../sessions/scenarios.json) · [Support questions](fresh.json) · [Library and release questions](reserved.json)

## Recount the evidence

Use [the external staging instructions](../../docs/checks.md). From the new directory, run

```sh
uv run --no-project --with tiktoken==0.14.0 python tests/compression/report.py --check-docs
```

The first invocation may download dependencies and tokenizer data. Leave Python assertions enabled. The replay uses no model. It checks the transcript hash, trial matrix, model labels, prompt and file hashes, archived policy bodies, response phases, required checkpoints and protected output. It prints tool anomalies, missed updates and preservation issues even when the trial itself completed. The historical match with the source skill is informational so a later edit cannot change a past result.

Each output line shows the number of shorter sessions, how many cut at least 75% of words and how many cut at least 75% of reference tokens. The remaining columns give before and after totals. All assistant prose counts, including requested checkpoints and unsolicited preambles. [measure.py](../sessions/measure.py) implements the same counters as the previous study. Inspect the words against each task's `need` field before treating a short answer as useful.

## Rebuild the public examples

`--check-docs` compares the ten task pages, preservation examples and draft inventory with a fresh rendering from the validated data. Run the same command with `--write-docs` to regenerate those Markdown files in the external directory. The [renderer](examples.py) uses the replay's matched sessions, including replacements. Review the changes before copying generated pages back. The benchmark index, project README and findings are written separately.

## Reconstruct a comparison

- [observations.jsonl](observations.jsonl) records one complete context per line. A trial number identifies a repetition within one host, case and policy. It does not encode dispatch order. [retries.json](retries.json) maps interrupted trial keys to replacement trial numbers. Two earlier Flash retries retain trial 2 and are paired explicitly in [report.py](report.py).
- [policies.json](policies.json) contains the tested Markdown bodies, including unsuccessful variants. `off` has no added instructions. `bare` is the version selected for the skill. `package` is the same policy read from a file. `trim` and `loaded` form a second pair. The earlier [session archive](../sessions/observations.jsonl) supplies the original controls and prior `minimal` draft. Draft identifiers are local to each archive.
- For the original comparison use the first trial of `hall`, `stock`, `session` and `export`, plus two trials each of `release` and `pickup`. Each support and reserved task has two new controls per model. The smaller draft screens use subsets, identified by the matrix in [report.py](report.py). They reuse controls. File reads and protected outputs are reported separately.
- The [anonymous review](review.json) compares the `bare`, `trim` and `strict` drafts. Use the groups in order. Display only the scenario, its files and questions, and each arm’s assistant text in order, joining same-turn messages with ` / `. Assign A, B and C in the listed order and hide the keys. The judge had the grading notes. The judge saw neither model names nor tool calls. Its preferences address meaning and reading effort. They do not validate file access, checkpoint timing or correctness by themselves.

## Repeat live trials

These consume model usage. Follow [the external session protocol](../sessions/README.md#new-live-trials) using the same [runner](../sessions/run.mjs) in an empty directory outside all projects. Keep authentication, logs and workspaces out of the repository. The run directory and its ancestors must have no Git or instruction files. Avoid user-level instructions. Use only trusted synthetic cases. The runner checks tool events after the fact.

In that directory, merge the objects from the earlier `scenarios.json`, `fresh.json` and `reserved.json` under their existing keys. Preserve key order and UTF-8. Save the merged object as `scenarios.json`. Recreate each tested Markdown file from [the header](../sessions/header.txt), a blank line, the archived body and a trailing newline. For example, `bare.md` and `package.md` contain identical text. From the external directory, a single comparison is

```sh
node run.mjs sol queue off 1
node run.mjs sol queue bare 1
node run.mjs sol queue package 1
```

Use separate contexts, reverse order across trials, check the effective model, and record incomplete runs separately. Keep all completed results, including omissions. CLI output is evidence about captured messages. It cannot establish what a particular desktop interface displayed.
