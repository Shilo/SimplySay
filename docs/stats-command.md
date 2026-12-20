# Reading-saved stats command

Status: built, December 19, 2026. Code: [stats.mjs](../skills/simplysay-stats/stats.mjs), Claude Code command: [SKILL.md](../skills/simplysay-stats/SKILL.md), tests: [stats.test.mjs](../tests/stats/stats.test.mjs). The first draft of this page was an open idea. This version records what was challenged, what research found and what was chosen.

## What it is

A command the person runs: `/simplysay-stats` in Claude Code, or `npx -y github:Shilo/SimplySay stats` in any terminal. `npx` downloads SimplySay first; offline, run `node simplysay.mjs stats` in a local copy. In Claude Code, the short result (not the chats) goes to the model, which repeats it. It shows an estimate of how much less they read with SimplySay, from the chat history their agents already keep on the computer.

The script prints one of two fixed templates. In Claude Code, the skill runs it with `--format md`: a bold headline, the two bars in a small code block so they line up, a Markdown table per agent, and the footer as a short list. In a terminal (`--format text`, the default), it prints plain text at most 72 characters wide, with `#` bars when the output is not UTF-8. An example with made-up numbers:

```text
SimplySay: about 54% less to read (estimate)
About 2 h 20 min saved over 240 prompts

  Words per prompt                                 Prompts
  Without  ██████████████████████████████  260       4,000
  With     ██████████████                  120         240

  By agent       Without   With   Less   Prompts with
  Claude Code        300    150    50%            150
  Codex              190     70    63%             90

  Since November 20, 2026. Same agent, model and work type compared.
  Left out: 120 automated chats.
  Not counted: code, tool output, subagents.
  Not read yet: OpenCode.
  Local only: nothing saved, no chat text sent.
```

The same result in Claude Code:

**About 54% less to read** (estimate)  
About 2 h 20 min saved over 240 prompts

```text
Words per prompt                                 Prompts
Without  ██████████████████████████████  260       4,000
With     ██████████████                  120         240
```

| By agent | Without | With | Less | Prompts with |
| --- | ---: | ---: | ---: | ---: |
| Claude Code | 300 | 150 | 50% | 150 |
| Codex | 190 | 70 | 63% | 90 |

- Since November 20, 2026. Same agent, model and work type compared.
- Left out: 120 automated chats.
- Not counted: code, tool output, subagents.
- Not read yet: OpenCode.
- Local only: nothing saved, no chat text sent.

Template rules: the "Without" bar is always 30 cells and the "With" bar is in proportion, at least 1 cell. With one agent, there is no agent table. With more, one row per agent, most "with" prompts first, at most 5 rows (the rest merge into "Other agents"), names over 13 characters shortened, and "–" in "Less" for an agent with fewer than 20 matched prompts. Below 20 matched prompts there are no bars, no percent and no time: "Not enough data yet: N prompts with SimplySay. Try again later."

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

Left out: subagent chats; automated chats, which the result counts (SDK and `claude -p` runs, `codex exec` runs, and chats whose working folder is inside a system temp folder: `os.tmpdir()`, `TMPDIR`, `TEMP`, `TMP`, `%LOCALAPPDATA%\\Temp`, `%SystemRoot%\\Temp`, `/tmp`, `/var/tmp`, `/private/tmp`, `/var/folders`, `/private/var/folders`, `/dev/shm`); and prompts that are not from the person (tool results, compaction summaries, command output). Resumed Claude Code sessions copy old rows into a new file, so rows are counted once by their id.

Known blind spots:

- Claude Code with SimplySay in `CLAUDE.md` (the `enable` method) leaves no trace in the log. When the global `CLAUDE.md`, or a `CLAUDE.md`, `CLAUDE.local.md` or `.claude/CLAUDE.md` in a chat's folder, holds SimplySay now, that chat's unmarked prompts are left out and the result names how many. A file that held SimplySay in the past but no longer does cannot be seen.
- The skill alone (`npx skills add`) only applies when the person types `/simplysay`, so those chats count as "with" only from that point.
- In Claude Code, a host message in the prompt's place (a task notification, command output) ends the turn, and the replies after it are not counted. In Codex, context messages such as `<environment_context>` can come between the prompt and its reply, so they are skipped instead.
- Words in Chinese, Japanese, Thai and similar scripts are counted with a word splitter (`Intl.Segmenter`), because they have no spaces.
- Codex: the `# AGENTS.md` or older `<user_instructions>` message, or a `$simplysay` skill message, marks a chat. A continued or forked thread inherits from its own thread or its `history_base` thread. `archived_sessions` is read too.

### Why not OpenCode yet

- Its history is in SQLite. Reading it needs `node:sqlite` (Node 22.5 or newer), but SimplySay supports Node 18.17.
- The plugin text is not in the log, so "with" can only be guessed from the plugin file's date. Setup rewrites that file on each update, which moves the date and would count older "with" chats as "without".
- Decision: say "OpenCode: not supported yet" until OpenCode logs which instructions were used, or a reliable install date exists.

## Reading rate

Time saved = words saved ÷ 238 words per minute. The rate is fixed, so the same logs always give the same result.

- Source: Brysbaert, M. (2019). How many words do we read per minute? A review and meta-analysis of reading rate. *Journal of Memory and Language*, 109, 104047. Adults who are native English readers read non-fiction silently at 238 words per minute (fiction 260, aloud 183), from 190 studies with 18,573 participants.
- Technical text: Brysbaert shows that text difficulty follows word length, and that letters per minute stay about the same (after Miller & Coleman, 1971, and Carver, 1976). He gives the rate for a text as 238 × 4.6 ÷ its mean word length in letters. His own example: easy passages of 4.2 letters per word give 261 wpm, difficult passages of 5.4 letters give 203 wpm (182 measured).
- Checked once with a throwaway script on one real history (numbers not recorded here, by rule). Agent replies had longer words than average non-fiction, so the letter rule would give somewhat more time. But the words that SimplySay removed were not plainer than the words it kept: about the same letters per word, and fewer paths, code and names. So the saved words do not need a different rate from the rest.
- Skimming works the other way. Brysbaert finds no separate skimming speed: people skip parts and read the rest at the normal rate. Cut filler that a person would have skipped saved them no time. This can cancel the slower rate for long words.
- So: no technical slowdown and no range. Both corrections are small, they point in opposite directions, and neither can be measured per person without reading the chats. 238 wpm is the published middle value.
- Effort: dense text also costs effort, not only time. Minutes cannot show effort. That is why the headline is the percent of words, which is measured, and the time is the second line, which is a model: the time to read the cut words in full.
- The rate assumes a native English reader. There is no adjustment for second-language readers.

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

Idea: compare only a capped sample on each side, to bound the run time. Tested twice; neither held, so the command reads every file. A full read is already a few seconds.

**First test: newest files first, stop when each side has enough.** On a synthetic history where replies slowly got shorter as the work changed, the full estimate was 57% and caps of 100 to 300 prompts per side gave 45% to 49%. On one real history, 50% full against 42% with a 200-prompt cap. Most people have only a few hundred "with" prompts, so the cap is rarely reached.

**Second test: cap per matched group (agent, model, kind of work).** In each group, take the newest "with" prompts and the "without" prompts nearest to the group's first "with" prompt (the most similar work). Swept on six synthetic history shapes and three sizes (small: 300 without, 60 with; medium: 3,000 and 400; large: 20,000 and 3,000), 20 random histories each. Script: [cap-sweep.mjs](../tests/stats/cap-sweep.mjs). Distance from the full-scan estimate, in percentage points, mean / 90th percentile:

| Shape | Size | Cap 25 | Cap 50 | Cap 100 | Cap 200 | Cap 400 |
| --- | --- | --- | --- | --- | --- | --- |
| Stable work | medium | 7.4 / 17.4 | 6.2 / 11.5 | 4.3 / 10.9 | 3.7 / 6.5 | 1.7 / 3.0 |
| Stable work | large | 9.3 / 25.6 | 7.4 / 15.5 | 5.3 / 11.5 | 2.8 / 7.9 | 1.7 / 3.4 |
| Slow drift in work | large | 9.6 / 19.2 | 9.3 / 17.7 | 9.6 / 17.5 | 8.9 / 13.3 | 8.7 / 12.3 |
| One step change in work | large | 8.7 / 15.3 | 7.2 / 21.5 | 9.1 / 19.8 | 7.8 / 11.9 | 8.4 / 11.4 |
| Some very long replies | large | 16.8 / 33.2 | 13.4 / 26.6 | 8.7 / 17.0 | 5.0 / 13.4 | 4.2 / 11.0 |
| Three groups | large | 7.5 / 18.0 | 4.3 / 10.4 | 5.1 / 11.1 | 4.4 / 9.8 | 3.9 / 6.1 |
| Three groups with drift | large | 10.3 / 17.0 | 10.9 / 19.6 | 10.4 / 16.6 | 10.6 / 15.1 | 10.3 / 12.5 |

Small histories reach 0 at cap 400 only because the cap then takes everything.

- No cap stays within about 2 points. Even with stable work, cap 400 is 1.7 points off on average and 3 points off in one history of ten: that is sampling noise.
- When the work changes over time, any cap is about 9 to 10 points off, because the prompts just before the install are not like the whole history. That shift is not noise, and a cap cannot remove it.
- One real history, as an example only: full 50.2%; cap 25: 46.0%, cap 50: 39.7%, cap 100: 50.8%, cap 200: 51.6%, cap 400: 50.0%. It held there from cap 100 up, but the synthetic shapes show it will not hold for everyone.

## Second review by GPT Sol 6.2

Fixed:

- A resumed Claude Code file that repeats a prompt and adds the rest of the answer now adds those replies to the same turn. Before, they were lost, depending on file order.
- Reply text is counted while the file is read, so only word counts and the first 2,000 characters of each prompt stay in memory. A line is judged from its first 4 KB, and a huge tool output on one line is passed over without being kept.
- A file that cannot be read is counted and named in the result, the same way with or without worker threads. If a worker stops, the remaining files are read in the main thread.
- Codex: only a `subagent` source is left out as a subagent; other object sources such as `custom` count. A source of `exec` is automated. A fork of a fork inherits SimplySay through every base thread.
- The repeated-prompt filter is gone. The automated-chat check finds scripts, and the filter dropped questions a person asks every week. On one real history it changed the result by under 1 point.
- `~~~` code blocks are not counted. More agents are named as not read (Copilot, Grok, Cline, Amp). The footer says no chat text was sent, because in Claude Code the result itself goes to the model.
- Tests pass on Node 18.17 (the oldest supported version), including the worker threads.

Not changed:

- Text after a long tool call in the same row, and tool calls inside `progress` rows: on one real history, 0 of 70,228 assistant rows had more than one content block, and no `progress` row had a tool call in its first 4 KB.
- JSON with spaces after colons: Claude Code and Codex write compact JSON.
- A change in the kind of work over time: no comparison of averages can remove it. The result says it is an estimate and that different work changes the numbers.
- A Codex fork made before its parent turned SimplySay on: the instructions message comes at the start of a thread, before any fork point.
- A prompt that starts with a lowercase tag such as `<my-widget>`, and real work in a system temp folder: rare, and the general rules for host text and test runs are worth more.
- Other Claude Code or Codex profiles: only the active `CLAUDE_CONFIG_DIR` and `CODEX_HOME` can be known.

## Owner's private tracking, compared

- `trial/hook.mjs` logs only the session id and the arm. `report.mjs` keeps per-prompt numbers without text in `turns.json`.
- `review/turns.jsonl` (about 38 MB) and `review/sessions.json` hold full prompt and reply text, a copy of real chats. That is fine for private analysis, but delete it when the trial analysis is done. The command in this package keeps no copy of anything.
- `report.mjs` closes a turn on an agent's message but still counts later prompts in a delegated child chat as from the person. This command leaves out the whole chat when its first prompt came from an agent.

## Tests

`tests/stats/` holds small fake logs for each host, written by the test itself, and checks the numbers, the split into "with" and "without", the left-out rows and the "too early" and "nothing to compare" messages. It never reads real chats.
