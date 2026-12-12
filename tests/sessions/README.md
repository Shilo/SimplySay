# Measuring whole conversations

This directory preserves the earlier study. Here, “shipped” means the 5–15 word version. The [new study](../compression/README.md) uses the same [measurement code](measure.py). For historical reproduction, use the archived bodies in [policies.json](policies.json) with [header.txt](header.txt).

The [report](../../docs/session-results.md) explains the results and their limits. [Observations](observations.jsonl) preserve the ordered chat and tool names for each session, including the unsuccessful drafts. Each JSON line is one independent context. The public dataset excludes reasoning text, account information, local profiles and session identifiers.

## Replay without inference

Copy this directory to a clean folder outside any project. From the copy run

```sh
uv run --no-project --with tiktoken==0.14.0 python report.py
```

The first use may download a tokenizer vocabulary. Python 3.10 or newer is required. Leave assertions enabled. The replay verifies the fixtures, body hashes, message archive, review pairings and usage values. It reports missing checkpoints, unexpected file activity and failures on protected text instead of silently excluding a session. A file name in a command is evidence of an attempted read, not proof of comprehension. A number in the right position is only a candidate checkpoint. Read the messages before judging their meaning.

[Cases](scenarios.json) include the actual questions, local files and separate grading notes. Only the questions and named files reach the subject. The fixed audience and tool instructions appear in [run.mjs](run.mjs). The policy hash covers the normalized, trimmed Markdown body. The task hash covers the fixed prefix and serialized scenario, including files and grading notes. On explicit file loads a second hash covers the entire Markdown file after normalizing line endings. [header.txt](header.txt) and [policies.json](policies.json) reconstruct those files. The archive uses experiment identifiers. `minimal` is the shipped wording. `previous` is the earlier single-prompt study's draft 21. The draft called `final` was superseded after a missed step.

To reconstruct the anonymized review sets from the saved evidence, run `python blind.py decision check` in the copy. Keep generated keys away from reviewers. Version 1 reverses both group order and response order. [reviews.json](reviews.json) records the orientation, source hashes and independent judgments. The review of the three development conditions informed later edits. It does not score the shipped wording. Evaluate preservation and meaning independently from size.

## New live trials

These consume real model usage. Use a fresh, authenticated external folder for each study, outside every repository, with no user or project instruction files. Keep all credentials and profiles out of the dataset. The runner checks ancestor directories and refuses to overwrite trials. It cannot detect every host policy or globally installed extension. Verify the active models, effort, profiles and tool permissions for your environment.

1. Stage `run.mjs` and `scenarios.json` in that directory. For the current skill copy `skills/simplysay/SKILL.md` there twice, as `minimal.md` for the first-message condition and `package.md` for the explicit file condition. Leave the off condition without instructions in its own working directory.
2. Provide a separate authenticated `codex-home` there for Codex. On Windows set `CODEX_EXE` to the native executable if the shell uses a wrapper. Claude runs with restricted tools and safe mode. OpenCode uses an empty configuration and home while retaining the authenticated data store. Check the installed versions support the flags and model names first.
3. From that external directory run, for example, `node run.mjs sol export off 1`, `node run.mjs sol export minimal 1` and `node run.mjs sol export package 1`. Each invocation runs a new conversation and resumes it for all subsequent questions. Other subject keys are `terra`, `sonnet`, `haiku` and `flash`. Vary the order across trials. Use a fresh trial number for a repetition.
4. Inspect the per-session JSON in `results`. Check effective model and effort in the local host metadata, especially for Codex. The recorded Claude effort is the requested CLI parameter. Review all turns, ordered reads, missed or delayed checkpoints and actual outcomes. Keep new evidence separate from this frozen archive and remove disposable workspaces when done.

The runner asks for local reads only. Use trusted fixtures in a disposable environment. It validates the event types after execution and provides no general-purpose sandbox. The benchmark and its dependencies are separate from the portable skill.
