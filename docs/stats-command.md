# Reading-saved stats command

Status: built, December 19, 2026. Code: [stats.mjs](../skills/simplysay-stats/stats.mjs), Claude Code command: [SKILL.md](../skills/simplysay-stats/SKILL.md), tests: [stats.test.mjs](../tests/stats/stats.test.mjs). The first draft of this page was an open idea. This version records what was challenged, what research found and what was chosen.

## What it is

A command the person runs: `/simplysay-stats` in Claude Code, or `npx -y github:Shilo/SimplySay stats` in any terminal. It shows an estimate of how much less they read with SimplySay, from the chat history their agents already keep on the computer.

```
SimplySay reading estimate, from your local chat history since November 20, 2026

Without SimplySay: 260 words to read per prompt (4,000 prompts)
With SimplySay:    120 words to read per prompt (240 prompts)
About 54% less to read: about 2 hours 20 minutes saved over 240 prompts at 240 words a minute.

This is an estimate. It compares your prompts with and without SimplySay on the same agent, model and kind of work (questions or tool tasks). Different work also changes the numbers.
```

The numbers above are an example, not real results.

## Rules

These come from the owner and must hold.

- **Read only what the host already keeps.** Never save its own logs, history, counts or cache. Compute when run, show the result, keep nothing. This is separate from the owner's private developer logging.
- **Nothing leaves the computer.** No network calls.
- **No model reads the chats.** A local script counts words, so reading the history costs no model tokens. Only the short result enters the chat.
- **No instruction text in every session.** The command must not add to the always-loaded skill text. Use a user-invoked command (`disable-model-invocation: true`) that runs a script.
- **Reading saved comes first.** Tokens are a footnote at most. SimplySay is about less reading, simpler text and practical facts, never about saving tokens.
- **Always label the result as an estimate.**

## Is it worth building?

Yes, as a small, honest version. Reasons:

- The owner's private before-and-after report (same idea, more metrics) already gives a clear, useful answer on real chats. A person can see the same answer for their own chats in one command.
- Risk is low: read only, local, nothing saved, and no change to the skill texts.
- Cost is low for Claude Code and Codex: one JSON-lines reader each, both already proven in the owner's private script.

What would make it not worth it: a number that looks good but is not measured. That is the main design risk, see the next section.

## What changed from the first draft, and why

### No "saved" number from the benchmark ratio

The first draft fell back to the published benchmark ratio (replies at about 44% of no-skill length) when there was too little history from before. That number would be our test result shown as the person's own saving.

- Caveman's `/caveman-stats` did this. It showed about 65% saved against an assumed baseline. An outside A/B test measured 8.5%, and Caveman's own skill text now says savings are unknown because the log has no measured comparison ([JetBrains](https://blog.jetbrains.com/ai/2026/07/speak-to-ai-agents-like-cavemen-tosave-tokens/), [Caveman honest numbers](https://raw.githubusercontent.com/JuliusBrussee/caveman/main/docs/HONEST-NUMBERS.md)).
- Decision: compute "saved" only from the person's own chats. With too little "without" history, show only the "with" average and the test result as a separate, clearly marked line ("In our tests, …"). Never multiply the test ratio into minutes saved.

### The "before" history often no longer exists

- Claude Code deletes chat logs older than 30 days by default (`cleanupPeriodDays`), and users report deletions even with a higher setting ([Claude Code issue 62476](https://claudeissues.com/issue/62476-bug-claude-code-silently-deletes-conversation-transcripts-after-30-days-by-defau), [retention write-up](https://dev.classmethod.jp/en/articles/claude-code-conversation-history-retention/)). Gemini CLI also deletes sessions after 30 days by default ([session docs](https://geminicli.com/docs/cli/session-management/)).
- So a Claude Code user who installed SimplySay more than a month ago has no "before" chats left. The rules forbid keeping our own copy, so the command cannot fix this.
- Decision: say it plainly when there is nothing to compare: "No chats without SimplySay are left to compare." Codex keeps its logs, so Codex users usually keep a baseline.

### Compare like with like

Before-and-after averages mix in other changes: a new model, or more tool tasks. The owner's private report showed big differences between models (Sol replies are a third of Opus replies).

- Decision: group prompts by host, model and kind (a question, or a task where the agent used tools). Compare "with" and "without" inside each group, and weight each group by its "with" prompts. Groups with fewer than 10 "without" prompts are left out of the comparison and the result says how many prompts matched.
- Show a "saved" result only when at least 20 "with" prompts matched. Below that, show "too early" with the counts.
- Averages, not medians: minutes saved is a total, and only the mean adds up to it. One very long reply can move a small sample; the 20-prompt minimum and the "estimate" label cover that.

### Count what the person reads

The first draft counted one reply per prompt. Agents also send progress messages before the final reply, and SimplySay shortens both. The owner's report shows progress messages fall by about 40%.

- Decision: one prompt's reading is every text message the agent showed between that prompt and the next one. Code blocks, tool calls, tool results and subagent messages are not counted.

### Tokens

Left out. Output tokens mostly measure the agent's work (tool calls, thinking), so they would mislead. The rules allow a footnote at most, and no footnote is simpler.

### Claude Code: a skill that runs a script

- The skill sets `allowed-tools: Bash(node:*)`, or Claude Code asks for approval and `-p` runs fail in the default permission mode.
- Claude Code skills can run a command before the model sees the skill (`` !`command` ``), and `disable-model-invocation: true` keeps the skill out of the model's context until the person types it. So `/simplysay-stats` adds no text to normal sessions, and the model only sees the short result.
- Other hosts have no such command form yet. Their users run `npx -y github:Shilo/SimplySay stats` or ask their agent to run it.

## How it finds the replies

A chat counts as "with SimplySay" only by evidence in the log, not by date:

| Host | Where chats are | "With SimplySay" evidence | Agent text |
| --- | --- | --- | --- |
| Claude Code | `~/.claude/projects/<project>/<session>.jsonl` (`CLAUDE_CONFIG_DIR`) | A `SessionStart` hook attachment whose output holds a SimplySay text, or the `/simplysay` skill text in a meta message | `type: "assistant"` rows, `message.content[].type == "text"`, joined by `message.id` |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` (`CODEX_HOME`) | The `# AGENTS.md instructions` user message holds a SimplySay text. Continued threads inherit it from the thread's first file | `response_item` with `payload.type == "message"`, `role: "assistant"` |
| OpenCode | `~/.local/share/opencode/opencode.db` | None: the plugin does not log its text | Not supported yet, see below |
| Others | | | Not supported yet |

A SimplySay text is found by the first line of every released text (see [versions](versions.md)), plus the first line of the text in this package, so a new release is found without a code change.

Left out: subagent chats; automated chats, which the result counts (SDK and `claude -p` runs, `codex exec` runs, and chats whose working folder is inside a system temp folder: `os.tmpdir()`, `TMPDIR`, `TEMP`, `TMP`, `%LOCALAPPDATA%\\Temp`, `%SystemRoot%\\Temp`, `/tmp`, `/var/tmp`, `/private/tmp`, `/var/folders`, `/private/var/folders`, `/dev/shm`); prompts the same person sent more than three times (scripts and tests), and prompts that are not from the person (tool results, compaction summaries, command output). Resumed Claude Code sessions copy old rows into a new file, so rows are counted once by their id.

Known blind spots:

- Claude Code with SimplySay in `CLAUDE.md` (the `enable` method) leaves no trace in the log. When the global `CLAUDE.md`, or a `CLAUDE.md`, `CLAUDE.local.md` or `.claude/CLAUDE.md` in a chat's folder, holds SimplySay now, that chat's unmarked prompts are left out and the result names how many. A file that held SimplySay in the past but no longer does cannot be seen.
- The skill alone (`npx skills add`) only applies when the person types `/simplysay`, so those chats count as "with" only from that point.
- In Claude Code, a host message in the prompt's place (a task notification, command output) ends the turn, and the replies after it are not counted. In Codex, context messages such as `<environment_context>` can come between the prompt and its reply, so they are skipped instead.
- Words in Chinese, Japanese, Thai and similar scripts are counted with a word splitter (`Intl.Segmenter`), because they have no spaces.
- Prompts sent more than three times are treated as scripts and left out, except slash commands, which people type.
- Codex: the `# AGENTS.md` or older `<user_instructions>` message, or a `$simplysay` skill message, marks a chat. A continued or forked thread inherits from its own thread or its `history_base` thread. `archived_sessions` is read too.

### Why not OpenCode yet

- Its history is in SQLite. Reading it needs `node:sqlite` (Node 22.5 or newer), but SimplySay supports Node 18.17.
- The plugin text is not in the log, so "with" can only be guessed from the plugin file's date. Setup rewrites that file on each update, which moves the date and would count older "with" chats as "without".
- Decision: say "OpenCode: not supported yet" until OpenCode logs which instructions were used, or a reliable install date exists.

## Similar tools

- `ccusage` and similar tools read the same Claude Code and Codex JSON-lines logs for token and cost totals. They prove the formats are stable enough to read, and they read only, like this command.
- `/caveman-stats` reports tokens for the current session, writes a lifetime total to a file, and showed a saving from an assumed baseline. This command does neither.

## Checked on real logs

Run once on the owner's own logs (results not recorded here, by rule):

- `/simplysay-stats` and `/simplysay:simplysay-stats` both ran in Claude Code 2.1.353 on Windows from `--plugin-dir`, also in the default permission mode. The script ran before the model, and the model only repeated the result.
- About 4 to 5 seconds on about 11 GB of Claude Code and Codex logs (one example machine, 24 cores, files in the disk cache). It was 78 seconds in the first version and about 40 seconds before the speed work.
- Chats that another agent started (T3 Code delegated tasks and follow-ups) were a large share of all "with" prompts on both hosts. Their replies go to an agent, not a person, so they are now left out, together with host messages such as "[T3 Code: the agent …]" and "Background command …". The saving changed by only a few points, so the estimate is stable, but the counts are now honest.
- The owner's private report also leaves out the SimplySay repository and temp folders. This command does not, because those are owner-specific.

## Speed

General techniques, not tuned to one machine:

- Files are skipped by modified time before they are opened (`--days`).
- Files are read in 4 MB pieces with bounded memory, and each line stays as bytes until it is needed.
- Most bytes are tool output. Each line is classified from its first 4 KB as bytes (tool result, tool call, reply text), so only the few lines that can hold a prompt or a reply are decoded and parsed. A tool call only sets a flag.
- Automated chats stop at their first row that names an SDK entry point or a temp folder.
- With 16 or more files and more than two cores, files are read in parallel worker threads (at most 8). Results are replayed in a fixed order, so the result is the same as a single-thread read.
- A test reads a synthetic 200 MB history and checks the result and the time.

### Why there is no sample cap

Idea: read the newest files first, and stop when each side has a few hundred prompts. It does not hold:

- "With" prompts are the newest and "without" prompts are mostly older, from before the install. Most people have only a few hundred "with" prompts, so the cap is not reached and every file is read anyway.
- When the cap does stop early, it keeps only the "without" prompts just before the install. On a synthetic history where replies slowly got shorter as the work changed, the full estimate was 57% and caps of 100 to 300 prompts per side gave 45% to 49%. On one real history, the full estimate was 50% and a 200-prompt cap gave 42%.
- The minutes saved would cover only the sample, not all the prompts.
- With the speed work above, a full read is already a few seconds.

## Owner's private tracking, compared

- `trial/hook.mjs` logs only the session id and the arm. `report.mjs` keeps per-prompt numbers without text in `turns.json`.
- `review/turns.jsonl` (about 38 MB) and `review/sessions.json` hold full prompt and reply text, a copy of real chats. That is fine for private analysis, but delete it when the trial analysis is done. The command in this package keeps no copy of anything.
- `report.mjs` closes a turn on an agent's message but still counts later prompts in a delegated child chat as from the person. This command leaves out the whole chat when its first prompt came from an agent.

## Tests

`tests/stats/` holds small fake logs for each host, written by the test itself, and checks the numbers, the split into "with" and "without", the left-out rows and the "too early" and "nothing to compare" messages. It never reads real chats.
