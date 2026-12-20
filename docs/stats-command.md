# /simplysay-stats — Estimate reading time saved

Type `/simplysay-stats` to compare similar prompts with and without SimplySay. The report uses local chat history. It needs older chats from before setup and enough comparable prompts across at least five chats with SimplySay.

The percentage shows how much reading time **remains**. For example, 60% reading time means about 40% less reading. The estimate assumes you read every word at 238 words per minute.

[How SimplySay works](simplysay.md) · [How results are calculated](real-use-results.md#how-we-counted)

## Command reference

Status: built, December 19, 2026. Code: [stats.mjs](../skills/simplysay-stats/stats.mjs), Claude Code command: [SKILL.md](../skills/simplysay-stats/SKILL.md), tests: [stats.test.mjs](../tests/stats/stats.test.mjs). The first draft of this page was an open idea. This version records what was challenged, what research found and what was chosen.

## What it is

A command the person runs: `/simplysay-stats` in Claude Code, or `npx -y github:Shilo/SimplySay stats` in any terminal. `npx` downloads SimplySay first; offline, run `node simplysay.mjs stats` in a local copy. In Claude Code, the short result (not the chats) goes to the model, which repeats it. It shows an estimate of how much less they read with SimplySay, from the chat history their agents already keep on the computer.

The script prints a bar, the reading time, the time saved and the prompts it counted, each part separated by a blank line so every Markdown renderer keeps them apart. In Claude Code, the skill runs it with `--format md`: every number and the titles are bold, the ranges in brackets are not, the notes are italic, and the bar sits in a code block with no language tag. In a terminal (`--format text`, the default), it prints the same lines without `**`, `*` and the fences, wrapped at 72 characters. Markdown is not wrapped, because the reader wraps it.

### Example with made-up numbers

---

```
[█████████████████████████               ]
```

**62% reading time** (51–84%)
- Claude: **66%** (59–84%)
- Codex: **54%** (31–104%)

**Time saved**
- **2 hours 30 minutes**
- **35,700** fewer words
- Enough time to **watch a movie**.

**Prompts calculated**
- With SimplySay: **432**
- Without SimplySay: **2,737**
- *Not included: OpenCode, Devin*

---

What the lines mean:

- When the shown reading time is 100% or more (exactly 100% and 100.1% included, and "More reading time"), one Markdown quote line comes first, then a blank line, then the bar: "> Replies were not shorter with SimplySay. This often improves with more chats." Text mode keeps the "> " prefix, and a wrapped line starts with "> " again. Agent lines still show, between the header and Time lost. It shows in no other case: not at 99.9%, not with a saving, and not with "No clear change", which shows no percent.
- The bar comes first, in a code block, with no label. It is 40 cells in brackets, 2.5% each, so the line is 42 characters. Its filled part is the reading time that remains: round(40 × remaining ÷ 100) cells, at most 40, of `█`, where remaining = 100 − the percent of words saved. The rest are spaces, which keep the width of a full cell in every monospace font. With more words than before, the bar is full. With no clear change, it still shows the point estimate. Without UTF-8, the fill is `#`.
- The header is the reading time that remains, bold: "62% reading time", then the 95% range from the session bootstrap in brackets, not bold, lowest first: 100 − the upper and lower bounds of the saving. Each bound rounds like the point: a bound just under or over 100 shows 99.9 or 100.1, never 100. With more words, it keeps the true percent ("112% reading time"), or says "More reading time" when there were no words before. When the range crosses 100%, it is "No clear change in reading time". With no range (every chat gives the same number, or the bootstrap gives none), the brackets say "(estimate)"; when the total uses install times, they end with ", estimated": "(51–84%, estimated)". So the result is always labeled as an estimate.
- "Time saved" is its own section after the agent lines. The words line ("**35,700** fewer words") is the estimated reply words saved: the words saved per prompt times the prompts with SimplySay, rounded down to 3 significant figures from 1,000 on (35,749 shows 35,700; 845 and 99 stay whole), with thousands separators; one word is "1 fewer word". Only the number is bold. The time line above it is those shown words read at 238 words per minute, so the two lines always agree: the adult mean for English non-fiction (see "Reading rate"), as one number in full words, rounded down so it never claims more: whole minutes below an hour ("45 minutes"), steps of 10 minutes above ("2 hours 20 minutes", "1 hour"; 479 minutes is "7 hours 50 minutes"). It assumes the person reads every word. With no range in the header, the first line ends with "(estimate)". The second line compares the time with something everyday (see "Time saved comparison"). With clearly more words, the section is "**Time lost**", its opposite: the time and "**N** more words", with the same rounding and "(estimate)" rule, and no comparison line. There is no section when the change is not clear or with too little data. When most words are in Chinese, Japanese, Thai or similar scripts, the section shows the words line only: the reading rate and the comparison are for English.
- The percent comes from words per answer. "Words per answer" is all the words the agent wrote for one prompt, including its progress messages before the final reply and its code blocks. Tool output and subagents are not counted.
- Every bullet is "Label: value", with no final period. Claude Code is shown as "Claude".
- Agent lines show only with two or more agents that add matched prompts (an agent that adds none gets no line and is under "Not included"): one line for every such agent, with no cap, most prompts first, and "too few prompts yet" for an agent with fewer than 20 matched prompts. With one agent, the header is that agent's result. Each line is the point value, then its range in brackets: "Codex: **54%** (31–104%)". Each agent's range uses exactly the same bootstrap as the total (the same function: same seed, 400 rounds, 95%, whole chats resampled), over that agent's own groups. There is no weaker method: when the bootstrap returns no range (fewer than half the rounds usable), when the agent has fewer than 5 chats with SimplySay, or when every chat gives the same number, the line shows only the point value. An agent with turns split by install times ends its brackets with ", estimated" ("(40–60%, estimated)"), or shows "(estimate)" when it has no range.
- "Prompts calculated" counts the matched prompts with SimplySay and the baseline: prompts without SimplySay from the same agent, model and kind of work (tool-call count), mostly from the 30 days before the first prompt with it, plus any later ones. See "Baseline window".
- Code-block words count in every number (the header, the bar, the ranges and the agents), because people read commands and code too. Then no line is needed to explain an exclusion. On one real history, more words moved into code blocks with SimplySay, so code now counts (numbers not recorded here, by rule).
- Notes follow the prompt counts, one italic line each, only when they apply, with no icon. "Not included: …" lists every agent found that adds no matched prompt to the result, whatever the reason: its chats cannot be split ("Unknown" under "How it finds the replies"), it has no reader (an agent under "Not read" whose chat store exists), its store could not be read (damaged or of an unknown shape), or it has chats but none that match (only prompts without SimplySay, for example). An agent that adds matched prompts is not listed, even when some of its chats could not be split. Without a result ("Not enough data yet"), only agents left out for one of the reasons above are listed. An agent with a note of its own is named only there, never also under "Not included": busy ("Kiro was busy; try again later"), a read that hung ("OpenCode did not finish reading and is not counted") or a Node too old ("OpenCode needs Node 22.15 or later"). Names come in a fixed order: Claude, Codex, then OpenCode, Cursor, Gemini CLI, Copilot, Grok, Antigravity, Cline, Kiro, then the agents without a reader. When one part of an agent could not be read while another part counts (the Cursor IDE store while the Cursor CLI chats count), the agent is not listed, and a note names the part: "Cursor IDE chats could not be read". The other notes: "Replies were already changing before SimplySay, so treat this with care" (the placebo check below), "Not counted: **N** prompts with SimplySay in CLAUDE.md", and the notes in "Bad input".
- With too little data, there is no bar: "**Not enough data yet**", then "So far: **N** comparable prompts in **N** chats with SimplySay. It needs **20** prompts in **5** chats", or "There are no chats without SimplySay left to compare with". With no chats at all, it is "**No chat history found**".
- A prompt with no text (an image only) is still the person's turn, for every agent: the replies after it are not added to the prompt before it, and it has no words to compare, so it is not counted. Text that is only context (Codex's `<environment_context>`) is not a prompt.
- An agent is found only by its chat store, never by a config, rules or skills folder: setup writes those for every agent it supports, installed or not (`~/.grok/rules`, `~/.cline/rules`, `~/.kiro/steering`, `~/.config/amp`, `~/.copilot/instructions`, `~/.cursor/plugins`). The stores: OpenCode `opencode.db`; Gemini CLI its `tmp` folder (`~/.gemini/tmp` or `~/.cache/.gemini/tmp`), because Antigravity also makes `~/.gemini`; Antigravity the `brain` folder of any of its folders (`antigravity`, `antigravity-cli`, `antigravity-ide`, `antigravity-backup`); Cursor `~/.cursor/chats`, `~/.cursor/acp-sessions` or the IDE's `state.vscdb`; Copilot `session-state`; Grok `sessions`; Cline its sessions folder or the older `tasks` folders; Kiro its `data.sqlite3`; Devin its `sessions.db`. Amp keeps no chats on the computer, so it is never listed. A test checks that a home with only the folders setup writes lists no agents.
- Not shown, but still applied: tool output, subagents, automated chats and prompts with nothing similar to compare are left out of the numbers.
- No "Since <date>": it looked like the install date. No "Local only": the command text and the README say it.
- Below 20 matched prompts in 5 chats: "Not enough data yet" (no bar), then "So far: N comparable prompts in M chats with SimplySay. It needs 20 prompts in 5 chats."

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

- Decision: group prompts by host, model and kind of work. The kind of work is the number of tool calls in the turn: none (a question), 1–5, 6–20 or more than 20. Compare "with" and "without" inside each group, and weight each group by its "with" prompts, so "without" has the same mix of work as "with". A group needs at least 5 "with" prompts and 10 "without" prompts. The result names the prompts that had nothing similar to compare.
- Show a result only when at least 20 "with" prompts matched, in at least 5 chats. Below that, say "Not enough data yet" with the counts.
- Averages, not medians: time saved is a total, and only the mean adds up to it. The range below shows how much one long reply or one chat can move it.
- The result is "fewer reply words per similar prompt". It does not prove that SimplySay caused all of it: other changes at the same time also count. The baseline window, the range and the placebo check below limit that, and the wording says "compared with", not "caused".

### Count what the person reads

The first draft counted one reply per prompt. Agents also send progress messages before the final reply, and SimplySay shortens both. The owner's report shows progress messages fall by about 40%.

- Decision: one prompt's reading is every text message the agent showed between that prompt and the next one. Code blocks count too. Tool calls, tool results and subagent messages are not counted.
- A word is a run of text between spaces or dashes with at least one letter or digit, as a reader sees it. `src/file.ts:42`, `C:\Users\pat\notes.md`, a URL and `1,234` are one word each. Link targets in `[text](url)` are not shown, so they are not counted. List numbers (`1.`, `2)`) and bullets are not words. Table lines and heading marks have no letters.
- A code block starts only with `````` or `~~~` at the start of a line. One that is never closed runs to the end of the message, as Markdown shows it. `````` inside a sentence is not a code block.
- Code-block words are part of the count, so a move from prose into code blocks cannot hide words. The script still counts them apart, but shows no line for them.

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
| Claude Code | `~/.claude/projects/<project>/<session>.jsonl` (`CLAUDE_CONFIG_DIR`), and every other `~/.claude*` profile with a `projects` folder | A `SessionStart` hook attachment whose output holds a SimplySay text, or the `/simplysay` skill text in a meta message | `type: "assistant"` rows, `message.content[].type == "text"`, joined by `message.id` |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` (`CODEX_HOME`) | The `# AGENTS.md instructions` user message holds a SimplySay text. Continued threads inherit it from the thread's first file | `response_item` with `payload.type == "message"`, `role: "assistant"` |
| OpenCode | `~/.local/share/opencode/opencode.db` (`XDG_DATA_HOME`) | SimplySay text, or the exact `<config>/opencode/simplysay.md` path, in `instruction_state` / `instruction_blob`; the plugin text is not recorded, so a recorded chat without SimplySay is unknown while the plugin file exists, and before setup's first install for OpenCode when that install is not `fresh` (an older plugin may have come before it), even after another chat recorded SimplySay from a project file. A chat from before `OPENCODE_PLUGIN_FIRST` (2026-12-16 10:12 UTC, the first code that wrote the plugin; released in 4820bd4) could not have had the plugin, so its record decides: without SimplySay there means "without". Only its prompts from before that time count; a prompt after it (a resumed chat) is unknown. Chats that T3 Code starts through OpenCode are in the same store; one that another agent started (`[T3 Code: the agent …`) is left out | Read; see "Other agents" |
| Copilot CLI | `~/.copilot/session-state/<id>/events.jsonl` (`COPILOT_HOME`) | SimplySay text, or the exact `<COPILOT_HOME>/instructions/simplysay.instructions.md` path, in `system.message` | Read; see "Other agents" |
| Cursor CLI | `~/.cursor/chats/<hash>/<id>/store.db` | The marker in the recorded `<rules>` | Read; see "Other agents" |
| Cursor IDE | `<Cursor user folder>/globalStorage/state.vscdb` | The marker in the `<rules>` of the chat's linked blobs | Read; see "Other agents" |
| Grok Build | `~/.grok/sessions/<folder>/<id>/` (`GROK_HOME`) | The marker in `system_prompt.txt` | Read; see "Other agents" |
| Antigravity | `~/.gemini/antigravity*/brain/<id>/.system_generated/logs/transcript_full.jsonl` | Install times only | Read; see "Other agents" |
| Cline | `~/.cline/data/sessions/<id>/<id>.messages.json` (`CLINE_DIR`, `CLINE_DATA_DIR`, `CLINE_SESSION_DATA_DIR`), older `saoudrizwan.claude-dev/tasks` | The marker in `system_prompt` (on only), else install times | Read; see "Other agents" |
| Gemini CLI | `~/.gemini/tmp/<project>/chats/session-*.json(l)` (`GEMINI_CLI_HOME`) | Install times only: the global `GEMINI.md` is not recorded | Read; see "Other agents" |
| Kiro CLI | `kiro-cli/data.sqlite3` in the local data folder | Install times only | Read; see "Other agents" |
| Devin, Amp, Copilot in VS Code | | | Not read; see "Other agents" |

A SimplySay text is found by the first line of every released text (see [versions](versions.md)), plus the first line of the text in this package, so a new release is found without a code change.

Left out: subagent chats; automated chats, which the result counts (SDK and `claude -p` runs, `codex exec` runs, and chats whose working folder is inside a standard system temp folder: `<home>\AppData\Local\Temp`, `C:\Windows\Temp`, `/tmp`, `/var/tmp`, `/private/tmp`, `/var/folders`, `/private/var/folders`, `/dev/shm`. The list never comes from `TMP`, `TEMP`, `TMPDIR` or `os.tmpdir()`: those belong to the process that runs the command, and one run with `TMP` set to a project folder moved thousands of chats into "automated" and changed the percent. A custom temp folder elsewhere is not found); and prompts that are not from the person (tool results, compaction summaries, command output). Resumed Claude Code sessions copy old rows into a new file, so rows are counted once by their id.

Known blind spots:

- Claude Code with SimplySay in `CLAUDE.md` (the `enable` method) leaves no trace in the log. When the global `CLAUDE.md`, or a `CLAUDE.md`, `CLAUDE.local.md` or `.claude/CLAUDE.md` in a chat's folder, holds SimplySay now, that chat's unmarked prompts are left out and the result names how many. A file that held SimplySay in the past but no longer does cannot be seen.
- The skill alone (`npx skills add`) only applies when the person types `/simplysay`, so those chats count as "with" only from that point.
- In Claude Code, a host message in the prompt's place (a task notification, command output) ends the turn, and the replies after it are not counted. In Codex, context messages such as `<environment_context>` can come between the prompt and its reply, so they are skipped instead.
- Words in Chinese, Japanese, Thai and similar scripts are counted with a word splitter (`Intl.Segmenter`), because they have no spaces.
- Codex: the `# AGENTS.md` or older `<user_instructions>` message, or a `$simplysay` skill message, marks a chat. The instructions message counts only in the exact shape Codex writes: its first content part is `# AGENTS.md instructions` (newer versions add ` for <folder>`), a blank line, and the files inside `<INSTRUCTIONS>…</INSTRUCTIONS>` (often followed by an `<environment_context>` part), or `<user_instructions>…</user_instructions>`. A prompt the person typed that only starts with `# AGENTS.md` is a prompt. On one real machine, every one of about 6,000 instruction messages in about 8,500 Codex files had this shape. A Claude Code or Codex file with lines but not one JSON record is counted as unreadable; a torn last line in a file with records is normal for a live log and is not. A continued or forked thread inherits from its own thread or its `history_base` thread. `archived_sessions` is read too.
- Codex continuation files do not copy the base thread's rows: checked on one real continuation file (with `history_base`), none of its messages were in the base file, and its first message came after the base file's last one. So those turns are not counted twice.
- Codex compresses older rollouts to `.jsonl.zst`. On one real machine, most Codex files were compressed. They are read with zstd in Node (`zlib`, Node 22.15 and newer). On older Node they are skipped and the result says "Older Codex chats need Node 22.15 or later".
- Compressed chats are read in stages, to keep the run short:
  1. The start of each one: zstd can decompress the first bytes of a file on their own, so the command reads 16 KB (then 4 times more, as needed) up to the first prompt. That shows a subagent, a script, a chat another agent started, or SimplySay, and those are done. A chat without SimplySay waits.
  2. A waiting chat is read in full if its file changed inside the baseline window (30 days before the first prompt with SimplySay) or later. A file's modified time is at or after every row in it, so an older file holds only older prompts.
  3. Older waiting chats are read newest first, only while a Codex group still has fewer than 30 baseline prompts newer than every unread file.
  - Step 2 starts early, in the same queue as step 1. Whole files go first; once they are all read, their prompts with SimplySay give a guess of the first one, and each waiting chat that changed since 30 days before the guess is read in full while the other starts are still being read. Steps 2 and 3 use such a result only for a file they ask for; a file they ask for that was not read early is read then. So the guess changes only the speed, never the result.
  - Blind spot: an old compressed chat without SimplySay at its start that turned it on later with `$simplysay` is read only in step 3. A chat that step 3 does not read is not counted at all, on either side, so it cannot put prompts on the wrong side; the result only has fewer prompts with SimplySay, and its baseline window may start later. Finding every such chat would mean reading every old compressed chat in full (on one real machine, most Codex files were compressed), which the 5-second goal does not allow. When no chat at all has SimplySay after step 1, the waiting chats are read newest first until one turns it on, so such a person still gets a result.
  - Up to 32 MB a compressed file is decompressed at once; a larger one goes through a stream, so memory stays bounded.
  - On one real machine with many compressed Codex chats, reading them made the run slower, but it stayed under the 5 s goal. The result moved by about 1 point: a few more prompts with SimplySay, many more baseline prompts, and more automated chats left out (numbers not recorded here, by rule).

### Other agents

The owner wants every agent supported for every user. Each reader turns an agent's stored chats into the same prompts and replies as for Claude Code and Codex, and decides per chat whether SimplySay was on, in this order:

1. Recorded: the agent stored the instruction text the chat used. SimplySay there (a marker sentence, setup's block, setup's signature line, or the exact file path setup writes for that agent) means on. Only text the agent loaded as instructions counts: a marker the person typed, pasted or attached never does. Recorded text without SimplySay means off, but only from that agent's first recorded chat with SimplySay on. Before that chat, SimplySay may have come by a route the agent does not record (an older plugin, a hand copy), so the chat falls to rule 2 or 3. This date comes from the records, not from the receipt, so it also works for a person who never ran setup. Claude Code and Codex keep the older rule (their records hold every route), so their results do not change.
2. Estimated: otherwise, the setup receipt's install and removal times for that agent (`installs` in `<XDG_CONFIG_HOME or ~/.config>/simplysay/setup.json`: per agent, periods of `enabled` and `removed`, local ISO times with the zone). A chat that started inside a period was on; a chat that started after a removal and before the next install was off. The agent's brackets end with ", estimated", and so do the header's when the total has such turns. Two guards keep this accurate:
   - Before the first recorded install, a chat is off only when setup marked that first period `fresh: true` (no SimplySay for that agent before it). Otherwise it is unknown: setup versions before 0.2.11 kept no times, so on an upgrade the first period starts at the upgrade, not at the real install, and a person may have added SimplySay by hand.
   - Gemini CLI and Antigravity share `~/.gemini/GEMINI.md`. Removing one keeps the file for the other (the receipt lists the removed agent under `kept`), and the removed agent still loads SimplySay from it. So after its last removal, while that shared file still holds SimplySay, its chats are unknown, not "without". An open period also counts when the agent is listed under `kept` for a file that still holds SimplySay (newer setup keeps the period open then), not only under `hosts`.
   - A chat with an install or removal after its start and up to its last event or last change (replies included) had SimplySay for only part of it, so it is unknown. This also catches a chat that spans a whole install and removal with no prompt inside.
   - A period that is still open counts only while a file that setup wrote for that agent (from the receipt's `files`) still holds SimplySay. A person may have taken it out by hand, and the receipt would not know. Turning SimplySay off inside the agent (a setting that ignores the file) cannot be seen; that is why these chats are labeled estimated.
3. Unknown: otherwise (a manual install, or chats from before receipts recorded times), the chat is left out of both sides and is not read at all. The result names the agent under "Not included".

More rules for the other agents:

- Project files: the agents also load project instruction files they do not record. An estimated chat whose folder, or a parent folder, has an `AGENTS.md`, `AGENTS.override.md`, `GEMINI.md`, `CLAUDE.md` (the Copilot CLI and OpenCode read it too), `.github/copilot-instructions.md` or `.clinerules` file, or a rule folder (`.clinerules/`, `.kiro/steering/`, `.cursor/rules/`, `.github/instructions/`; two levels, at most 200 files, links not followed) with a file that holds SimplySay now is unknown: the receipt's times cannot see that file. Rule folders in the home folder itself (`~/.kiro/steering`, where setup adds SimplySay for Kiro, or `~/.cursor/rules`) are the agents' global settings, which the receipt's times cover, so only folders below home count.
- Matching: turns are compared per client, not per agent. The Copilot CLI and sessions VS Code's agent host wrote there (`workspace.yaml` `client_name: vscode-agent-host`), the Cursor CLI and the Cursor IDE, Cline 4 and older Cline, and OpenCode's newer and older tables are separate clients, because they shape replies differently. Recorded turns are never matched with estimated turns. Each agent with an estimated turn in its groups ends its brackets with ", estimated", and so does the header when any group in the total is estimated. Estimated turns stay in the total, because leaving them out would hide agents that can only be estimated; the label says so.
- Copies: a forked or copied chat repeats its source's turns with the same time and text in another chat; each such turn is counted once. Copies are found by the chat they come from, not by the chat id the range uses, because an OpenCode or Grok fork shares its parent's id for the range. The same prompt twice in one chat counts twice.
- SQLite stores (OpenCode, Cursor, Kiro) are read without writing anything. While the agent runs, it keeps a non-empty `-wal` file and its `-shm` file, and its newest chats are in the `-wal` file: then a read-only connection reads them too, with SQLite's shared read lock, which never blocks the agent. This matters because T3 Code keeps OpenCode running for days, so most new chats stay in the `-wal` file. Otherwise the open is `immutable`: SQLite creates no file and takes no lock (a read-only connection creates the `-wal` and `-shm` files when they are missing; round 5 reproduced both writes; see https://www.sqlite.org/wal.html#readonly). That read writes only what SQLite's normal reader protocol writes to the agent's existing `-shm` file (read marks, or a rebuilt index after the agent crashed); it never checkpoints, never deletes the `-wal` file and never creates a `-wal` or `-shm` file, except in one small window: if the agent deletes both files between the check and the open, SQLite may create them again. SQLite may recreate the -wal/-shm files if OpenCode closes during the read. Changes left in a `-wal` file without its `-shm` file (an agent that did not close cleanly) are not seen, and the result says "OpenCode: the newest chats are not saved to disk yet, so they are not counted". A database that is broken or of an unknown shape leaves the agent out ("Not included").
- Speed: a chat's replies are read only when they can change the result. Chats with SimplySay are read first. For OpenCode, whose store can hold thousands of chats, only a group with 5 or more prompts with SimplySay (the minimum to be compared) gets a baseline read: with none, no chat without SimplySay is read, and OpenCode is "Not included" like any agent with too few prompts. OpenCode also keeps the model a chat started with. A chat without SimplySay whose model is in no such group is not read, because it cannot change the result. A chat with no saved model, a recorded model switch, or a fork (it can hold copied replies of another model) is always read. On a test store of 1,715 chats, where 9 of 10 older chats used another model, this read 185 chats in about 0.05 s instead of 1,715 chats in about 0.27 s. OpenCode also reads a chat's user texts alone (small rows) before its replies: when the first prompt, by the same rule as for every chat, came from an agent, the chat gives no turns, so its replies are not read. On one real store this skipped about a third of the chats and most of the bytes. Chats without it are only the baseline of a group (client, model, kind of work) that has prompts with SimplySay: with no such group, none are read; otherwise every chat that changed inside a group's 30-day window, or the 30 days before it, is read, then older ones, newest last change first, only while a group still lacks, among prompts newer than every unread chat, 30 baseline prompts, or (when it has 5 or more prompts in its 30-day window) 30 prompts from before that window. The second rule is for the "already changing" check, which treats the window's prompts as "with" and the ones before as its baseline. A prompt with a time more than a day in the future is left out of the result, so it never counts here either. A chat of a forked family, or without a last-change time, is always read. This gives the same result as reading every chat. Codex compressed chats follow the same idea for the baseline only: the "already changing" check uses the Codex chats read for the result, because reading older compressed chats for it as well took about 5 s more on one large real history, with the same result.
- How much is read: every chat, up to 30 GB of each agent's Claude Code and Codex files (`BUDGET`), newest files first by modified time; older files are never opened. The budget is a safety net that normal heavy users never reach. When it is hit, one note says so: "Read the newest 30 GB of Claude chats. Run with --all to read everything." `--all` lifts the budget; `--days N` reads only the last N days. There is no default date window: the "already changing" check compares the 30 days before each group's baseline window, so a result needs history from 60 days before the first prompt with SimplySay, and a 45-day window would always have to read everything again.
- Threads: the other agents are read in up to 3 threads of their own, one agent at a time each, largest stores first, while the workers read Claude Code and Codex. A slow agent holds up only its own thread. Every agent is waited for. A cap of 60 seconds from the start guards only against a read that hangs; an agent not read by then is named in one note, "<agent> did not finish reading and is not counted". A thread that stops while reading an agent is replaced, and that agent is tried once more in the new thread; if it stops the thread again, the agent is under "Not included". Only when threads cannot run at all (one fails to start, or stops before it is ready) are the agents not yet given to a thread read in the main thread; the agents other threads are reading are still waited for, up to the same cap. Every SQLite store is checked to be a regular file before it is opened. The results are used in a fixed order, not the order the threads finish, so the same logs always give the same range.

A chat that is never off by mistake matters more than a bigger count: counting "with" chats as "without" pulls the result toward zero.

- OpenCode (reader built; source: anomalyco/opencode `packages/core/src/session/sql.ts`, `projector.ts`, `database-path.ts`). Chats are in `<XDG_DATA_HOME or ~/.local/share>/opencode/opencode.db`, or the database `OPENCODE_DB` names (a file name in that folder, or a full path). Builds on other release channels use `opencode-<channel>.db`; those are not read. SQLite, read with `node:sqlite` (Node 22.15 or later on 22.x, 23.10 or later on 23.x, because the store is opened by a `file:` URL; older Node shows "OpenCode needs Node 22.15 or later"). The reader needs the newer tables: `session_v2` (one row per chat; `parent_id` marks a subagent, `fork_session_id` a fork) and `session_message` (`type` user or assistant, `seq`, JSON `data`: a user's `text`; an assistant step's `content` parts, of which only `text` is read, not `reasoning` or `tool`; `model.id`). One turn is a user message and the assistant steps after it. Tool parts count as tool calls. Subagent chats are left out, chats in a system temp folder are automated, and a fork is the same chat as its source for the range. Since version 2.4 an assistant step's parts can live in `session_part` (one row per part, by `ordinal`, the same shape as a `content` item), and the step's own `content` is then empty; the reader uses `session_part` rows when a step has any, else `content`. A chat that is only in the older `session`, `message` and `part` tables (the v1 to v2 import can leave some behind) is read from there: a user message's text parts, an assistant message's text parts (not `synthetic` or `ignored` ones), tool parts as tool calls, and `modelID`. A chat in both is read once, from the newer tables. The older tables record no instructions, so those chats count only by install times. Newer versions record each chat's instruction texts: `instruction_state` maps sources such as `core/instructions` (AGENTS.md and the `instructions` setting) to hashes of texts in `instruction_blob`. A text with the marker means on. A hash whose `instruction_blob` row is missing may have held SimplySay, so it can show on through another hash but never off: such a chat falls to install times, or is unknown. The `core/instructions` value is a JSON array of `{ path, content }` with each file's full text; setup 0.2.12 and later adds SimplySay as `<OpenCode config folder>/simplysay.md`, so an item whose `path` is exactly that file in this person's config folder (either slash, any case) also means on, even for a SimplySay text newer than the script; another path that only contains the name (`notopencode/simplysay.md`, `simplysay.md.bak`) does not. Only the `{ path, content }` items count. SimplySay's OpenCode plugin adds its text to the system prompt without a record, so recorded texts without SimplySay do not prove "off" while a SimplySay plugin file exists, or before the first recorded chat with SimplySay (rule 1). Those chats fall to install times, or are unknown. Setup now adds SimplySay through opencode.json `instructions`, which OpenCode records. A fork's copied turns are counted once (see "Copies"). Reading every chat of a 1.7 GB store (121,000 messages, about 5,800 chats with a known status) took about 4 seconds, in the agents' own thread; the instruction tables themselves take under 0.1 s.
- Cursor CLI (reader built; undocumented format, followed as found and checked on one machine). Each chat is `~/.cursor/chats/<folder hash>/<chat id>/store.db` (ACP chats: `~/.cursor/acp-sessions/<id>/store.db`), with `meta.json` beside it (`createdAtMs`, `updatedAtMs`, `cwd`). `store.db` has `meta` (key "0": hex of JSON with `latestRootBlobId`, `createdAt`, and `subagentInfo` for a subagent) and `blobs` (content-addressed). The root blob is protobuf; its repeated field 1 lists the chat's message blobs in order (32-byte ids), so the reader parses only that field and reads nothing else of the protobuf. A message blob is JSON `{ role, content }`. The first user message holds the rules (`<rules>`, `<user_rules>`, `<always_applied_workspace_rules>`), so the rules are recorded evidence. A prompt is the text inside `<user_query>`; a user message that is only context is skipped. Replies are the assistant's `text` parts (not `reasoning`); `tool-call` parts are tool calls. Messages have no times and no model, so every turn takes the chat's start time and the model is "unknown". Whether rules from the SimplySay Cursor plugin (`~/.cursor/plugins/local/simplysay`) are inlined in `<rules>` is not known yet: while that folder exists or the receipt lists Cursor, rules without the marker do not prove off, and those chats fall to install times or are unknown. Subagent chats are left out, and chats in a system temp folder are automated. A root blob that does not parse counts as unreadable. `~/.cursor/projects/<p>/agent-transcripts/*.jsonl` (role and content only, no times, no rules) is not read, so no chat counts twice.
- Cursor IDE (reader built; undocumented, followed as found and checked on one machine). Chats are in `<Cursor user folder>/globalStorage/state.vscdb` (Windows `%APPDATA%\Cursor\User`, macOS `~/Library/Application Support/Cursor/User`, Linux `~/.config/Cursor/User`), table `cursorDiskKV`. Only key ranges are read (`composerData:` and one chat's `bubbleId:<chat>:`), because a full scan of a large store took about 11 seconds. `composerData:<id>` is one chat: `createdAt`, `fullConversationHeadersOnly` (its bubbles in order), `subagentComposerIds` and `subComposerIds` (child chats, left out), `createdFromBackgroundAgent` (counted as automated) and `conversationState`: "~" and base64 of the same protobuf list as the Cursor CLI root, pointing to `agentKv:blob:<id>` messages in the CLI's JSON form. A `composerData` row with no value is a deleted chat and is skipped quietly. So the IDE records rules too: the first user message's `<rules>` decides, under the same plugin rule as the CLI. A chat whose blobs are gone has no record and counts as unknown. Turns come from the bubbles: type 1 is the person (`text`, `modelInfo.modelName`, `workspaceUris` for the temp-folder check), type 2 the agent (`text`; a bubble with `toolFormerData` is a tool call), `createdAt` an ISO time; simulated bubbles (`isSimulatedMsg`) are skipped. The CLI and the IDE both count as "Cursor".
- Gemini CLI (reader built; sources: Gemini CLI `chatRecordingService.ts`, `chatRecordingTypes.ts`, `sessionUtils.ts`). Chats are in `<GEMINI_CLI_HOME or home>/.gemini/tmp/<project>/chats/` (`.cache/.gemini` under the macOS sandbox): `session-*.json` before version 0.39, `session-*.jsonl` after. A `.jsonl` file has a metadata line (`sessionId`, `startTime`, `kind`), message lines (`type` user, gemini, info, warning or error; a message written again with the same id replaces it in place), `$set` updates (an old `$set.messages` holds the whole chat), `$rewindTo` cuts (that message and all after it go) and `$patch` edits (since 0.64). The reader follows Gemini CLI's own loader. A prompt is a user message (`displayContent` when present, else `content` parts); like Gemini CLI, it skips text that starts with `/` or `?`, and user messages that carry a `functionResponse` part (tool results); a tool result is the agent's own work in the same turn, so the turn stays open and the reply after it still counts. Replies are `gemini` messages: `content` (thoughts are separate and not read), `model`, and `toolCalls` as tool calls. Subagent chats (`kind: "subagent"`, in a folder named after the parent) are left out; chats whose project folder (`projects.json`) or `directories` lie in a system temp folder are automated; one copy per `sessionId`. Setup puts SimplySay in the global `GEMINI.md`, which goes into the system prompt and is never recorded in the chat file. User messages that are injected context (`<session_context>`, `<hook_context>`) are not prompts and end the open turn; a marker in them, or in what the person typed, does not show on. So Gemini CLI chats are split only by install times, else they are not split ("Not included").
- Copilot CLI (reader built; sources: GitHub's Copilot CLI config-folder docs, and the shipped VS Code Copilot extension, which reads the same files). Each chat is `<COPILOT_HOME or ~/.copilot>/session-state/<id>/events.jsonl`: one event a line, `{ type, data, id, timestamp }`. `session.start` gives the start time, the folder (`context.cwd`) and the model; "auto" is replaced by `session.auto_mode_resolved.chosenModel`. `system.message` holds the full system prompt, with personal and repository instructions inlined in `<custom_instruction>` blocks, so it is recorded evidence: SimplySay text, or the exact path setup writes (`<COPILOT_HOME>/instructions/simplysay.instructions.md`, not a longer path that contains it), means on; a recorded prompt without it means off (rule 1). A user or assistant message whose `messageId` was seen before in the chat is a copy and is skipped. A prompt is `user.message` `data.content` (what the person typed; `transformedContent` adds hook text and is not read). Replies are `assistant.message` `content`, with `toolRequests` as tool calls and `model`. Messages with `parentToolCallId` belong to a subagent and are left out. `parentAgentTaskId` is not used: on the machine checked it was set on a person's own prompt. Chats in a system temp folder are automated; a file without `session.start` counts as unreadable. How `copilot -p` runs are marked is not documented, so they count as the person's chats. Sessions that VS Code's agent host started (`workspace.yaml` `client_name: vscode-agent-host`) are read here.
- Grok Build (reader built; source: xai-org/grok-build, its sessions guide and its own session search, `session/storage/search_content.rs` and `mod.rs`; no Grok data on the machine checked, so fixtures only). Each chat is `<GROK_HOME or ~/.grok>/sessions/<URL-encoded folder>/<id>/` (a long folder name is a slug and a hash, with the real path in `.cwd`). `system_prompt.txt` is the rendered system prompt and includes the rule files (`$GROK_HOME/rules`, where setup adds SimplySay), so it is recorded evidence. `summary.json` gives `created_at` and `parent_session_id` (a fork or restore: the same chat for the range). `updates.jsonl` is read like Grok's own search: each line is `{ method, params }` or bare params; `update.sessionUpdate` is `user_message_chunk` (chunks of one prompt; a new `_meta.promptIndex`, or a chunk after other updates, starts the next prompt; `_meta.hostTurn` or `content._meta.bashCommand` is not the person and ends the open turn), `agent_message_chunk` (visible text, joined until the next tool call or prompt), `tool_call`, or other updates. A `_x.ai/session/update` line with `rewind_marker` drops every prompt from `target_prompt_index` on. Lines have no times, so turns take the chat's start time. A fork or restore starts with a copy of its parent's turns, which the time cannot match: the prompts it shares with its parent from the start, in order and with the same text, are dropped with their replies, so each counts once. Lines name no model either; `current_model_id` is the model now, not the model of each turn, so the model is "unknown". Child sessions named in a chat's `subagents/` folder are left out, and chats in a system temp folder are automated. The other tool that installs a `grok` command (superagent grok-cli, `~/.grok/grok.db`) records no instructions and is not read.
- Antigravity (reader built; checked on one machine; undocumented). Chats are in `~/.gemini/antigravity`, `antigravity-cli` and `antigravity-ide` (`antigravity-backup` too). One copy per chat id: of the copies changed inside the period asked for, the longest. The conversation files are encrypted (`.pb`) or protobuf without a published schema (`.db`), so the reader uses `brain/<id>/.system_generated/logs/transcript_full.jsonl`: `{ type, source, created_at, content, tool_calls }`. A prompt is `USER_INPUT`, the text inside `<USER_REQUEST>`; replies are `PLANNER_RESPONSE` `content` (thinking is separate and not read); `tool_calls` are tool calls; system steps are skipped. Not every chat has a transcript (on the machine checked, about 6 in 10 did). The rules (`~/.gemini/GEMINI.md`, where setup adds SimplySay) are not in the transcript and no model is recorded, so chats split only by install times and the model is "unknown". Lines that do not parse are skipped.
- Cline (reader built; source: cline/cline, `messages-contract-v1.md` and `storage/paths.ts`; no Cline data on the machine checked, so fixtures only). Cline 4 and later: `<CLINE_SESSION_DATA_DIR, or CLINE_DATA_DIR/sessions, or CLINE_DIR/data/sessions, or ~/.cline/data/sessions>/<id>/<id>.messages.json`: `agent` (only `lead` is read; `subagent` and `teammate` are left out), `messages[]` (user text, inside `<user_input>` when present; a user message with a `tool_result` block, or with only tagged context, is not a prompt and the turn stays open, so the agent's final answer after its tools counts for the person's prompt; a file with another `version` than 1 is not read; assistant `text` blocks, `tool_use` blocks as tool calls, `thinking` not read, `modelInfo.id`, `ts`) and an optional `system_prompt`. Older Cline: `<editor user folder>/globalStorage/saoudrizwan.claude-dev/tasks/<id>/ui_messages.json` for VS Code, Insiders, VSCodium, Cursor and Windsurf, and a portable VS Code (`VSCODE_PORTABLE/user-data/User`): say `task` and `user_feedback` are the person, say `text` and `completion_result` the agent's text, `tool` and `command` tool calls. A chat in both is read once, from the newer file. Rule files are added when Cline sends a request, so the saved system prompt may not hold them: the marker there means on, but its absence proves nothing, so most chats split by install times.
- Kiro CLI (reader built; schema from the open-source Amazon Q Developer CLI, which the Kiro CLI continues; no Kiro chats on the machine checked, so fixtures only). Chats are in `kiro-cli/data.sqlite3` in the local data folder (Windows `%LOCALAPPDATA%`, macOS `~/Library/Application Support`, Linux `XDG_DATA_HOME` or `~/.local/share`), table `conversations`: `key` is the folder, `value` the chat state as JSON with `model` and `history[]`. Each history entry has `user` (`content.Prompt.prompt` is the person's prompt; `ToolUseResults` and `CancelledToolUses` are not prompts) with a `timestamp`, and `assistant` (`Response` or `ToolUse`, each with `content`; `ToolUse.tool_uses` are tool calls). Kiro keeps rules in steering files that are not recorded, so chats split only by install times. Chats whose folder is in a system temp folder are automated. The Kiro IDE is not read.
- T3 Code has no reader of its own: it runs Claude Code (through the Agent SDK, which still writes Claude Code's `projects` folder with entrypoint `t3-code`), Codex (rollouts with originator "T3 Code") and OpenCode, and each writes its own history, which the readers above read. Its own store (`~/.t3/userdata/statev2.sqlite`, many GB) is never read. Checked on one machine against T3 Code's thread list (ids only): of the Claude threads changed in 30 days, all but a few had a file in `~/.claude`; 3 had theirs in `~/.claude_api`, a second profile T3 Code uses for another account, which is why every `~/.claude*` folder with `projects` is read now; 8 never started a Claude session, so there is nothing to count. A global `CLAUDE.md` with SimplySay hides only the chats of its own profile.
- Not read, named under "Not included" when their chat store exists (Amp has none, so it is never named):
  - Devin CLI: `sessions.db` (`%APPDATA%\devin\cli`, `~/.local/share/devin/cli`, `~/Library/Application Support/devin/cli`) has no published schema, and no Devin chats existed on the machine checked to confirm one. `devin --export` writes a documented format (ATIF), but this command never runs other programs.
  - Amp: no local chat files were found on the machine checked, and Amp's manual (rendered in the browser) did not confirm a local store; Amp keeps threads on its servers. This command makes no network calls.
  - Copilot Chat in VS Code: the chats are stored, but the instruction text is not, only the instruction files applied to some requests. Nothing can show off, and it is not known whether VS Code loads the file setup writes, so these chats could never be split. The reader was removed.

## Bad input

The command never stops on bad input. It skips only the broken part (one file, one chat or one store), keeps the rest of that agent and every other agent, and names what it skipped in one short note. It exits 0 with a result when anything is readable, and writes nothing. The person never sees chat text or a stack trace: `--debug` (or `SIMPLYSAY_STATS_DEBUG=1`) prints what was skipped and why to stderr, by file path and error code; a JSON error is shown only as "invalid JSON", because its message can quote the text. Each case has a fault-injection test in `tests/stats/stats.test.mjs` (the "Faults:" tests).

| Case | What happens | Note |
| --- | --- | --- |
| Missing folders, or folder settings that point nowhere | That agent has nothing to read | none ("No chat history found" when no agent has chats) |
| A file without read permission | That file or chat is skipped | "Skipped: 1 Claude file and 1 Gemini CLI chat that could not be read" |
| Locked or busy SQLite | Read anyway: a running agent's `-wal` file is read with a shared read lock that never blocks it; otherwise an `immutable` open takes no lock and never waits, and changes left in a `-wal` file are not seen. A store that still cannot open is skipped | "OpenCode: the newest chats are not saved to disk yet, so they are not counted", or Kiro under "Not included" and "Kiro was busy; try again later" |
| Corrupt or truncated JSONL | Lines that do not parse are skipped (a live log can end in half a line); whole lines count. A file with lines but not one record (a line that parses as JSON to an object with a "type"; a line that only looks like one does not count) is skipped | none, or the skipped count |
| Corrupt or truncated JSON, zst or a chat inside a store | That file or chat is skipped. A zst file is skipped whole: a damaged frame gives no trustworthy rows | "Skipped: …" |
| A SQLite file that is not a database, or is damaged | That store is skipped | OpenCode under "Not included" |
| Unknown schema versions | Not guessed at: a store of another shape, or a Cline file with another `version`, is skipped | OpenCode under "Not included", or the skipped count |
| Compressed files that hold far more (zip bombs) | The probe of a compressed Codex chat's start stops at 16 MB decompressed and hands the file to the stream; a whole chat is decompressed at once only up to 64 MB, else as a stream, which stops at 1 GB decompressed. Above that the chat is skipped | the skipped count |
| Fields of an unexpected type | A folder (cwd) that is not text is ignored, never used as a path; a file or chat whose data still cannot be replayed is skipped alone, and the other files and agents count | the skipped count |
| Text built to be slow | Link targets are removed by a scan in linear time, not a regular expression ("](" repeated thousands of times took 2 s) | none |
| Huge files | Claude Code and Codex files are streamed with bounded memory (a 5 MB line is passed over, not kept). A file another reader must load whole is skipped above 256 MB | the skipped count |
| Pipes, devices and other special files | Only regular files are read: a chat folder entry that is not a plain file (a pipe named `x.jsonl`, a link to `/dev/zero`) is passed over, and every single file the readers open is checked first, so nothing can block or run without end | the skipped count, or none |
| Huge lists | A chat with any number of rows is read; the largest time is found with a loop, not by spreading a list into `Math.max` (which fails above about 120,000 items) | none |
| Symlink loops | Links are never followed in chat folders (folder entries are read without following links), so a loop cannot repeat. A chat folder reached only through a link is not read | none |
| Odd encodings and BOMs | UTF-8 with or without a BOM, and UTF-16 with a BOM, are decoded; other bytes become replacement characters and only that text is affected | none |
| Clock skew and timestamps in the future | A prompt without a time, or more than a day after now, cannot be placed in the baseline window, so it is left out | "Not counted: 2 prompts with a missing or future time" |
| A worker thread that crashes | The files it had not finished are read in the main thread; the result is the same, only slower. If an other-agents thread stops while reading an agent, a new thread takes the rest and tries that agent once more; a second stop leaves it out. Agents are read in the main thread only when threads cannot run at all | none, or the agent under "Not included" |
| An agent whose read hangs | Every agent is waited for, up to 60 s after the start | "Cursor did not finish reading and is not counted" (not also under "Not included") |
| An agent reader that fails in a way no guard expected | That agent is skipped; the others count. In the Cursor IDE store, one chat of another shape is skipped alone | Grok under "Not included" |
| node:sqlite missing or too old (Node before 22.15, or 23.0 to 23.9) | OpenCode, Cursor and Kiro are skipped | "OpenCode needs Node 22.15 or later" (not also under "Not included") |
| zstd missing (Node before 22.15) | Compressed Codex chats are skipped | "Older Codex chats need Node 22.15 or later" |
| A corrupt setup receipt | No install times are used, so chats that need them are unknown ("Not included"). When only one agent's periods are damaged (a date that does not parse, a removal before its install, an open period that is not the newest), only that agent loses its install times | "Setup record damaged, so install times were not used", or "Setup record damaged for Kiro, so its install times were not used" |
| An interrupted run (Ctrl+C, a killed process) | Nothing to clean up: the command writes no file, keeps no cache and prints only at the end | none |
| A wrong flag | The usage line on stderr, exit code 2 | — |
| Anything else that stops the whole run | One line: "The chat history could not be read. Run the command again with --debug for details.", exit code 1 | — |

Not covered: a file on a network drive that never answers can hold up the Claude Code and Codex readers, which have no deadline.

## Time saved comparison

The second line of "Time saved" says what the time is enough for. It uses the time as shown above it, which comes from the words as shown, both rounded down, so the three lines always agree and none claims more: "7 hours 50 minutes" gives 4 movies and "8 hours" a full night's sleep. So a row starts a little after its own length: above an hour at the first 10-minute step at or after it, and later still when 3 significant figures drop words (a movie from 26,200 words, 8 hours from 115,000, the Moon from 1,470,000). Counts are whole and rounded down: "2 movies" until there are 3 full movies. One is "a" ("a movie"), two or more are digits. The same time always gives the same line; nothing is random. The owner chose the rows and wording; no distances, running or driving, and no emoji. In Markdown the part that changes is bold: everything after "Enough time to" or "Enough time for", up to the period ("Enough time to **watch 2 episodes of a show**.", "Enough time to **fly to the Moon**."). Text mode has no asterisks.

| Minutes | Line | Constant and source |
| --- | --- | --- |
| under 5 | none | |
| 5 to under 10 | "Enough time to brew a cup of tea." | 5 min: the usual steeping time for black tea (3 to 5 minutes) |
| 10 to under 20 | "Enough time to take a short walk." | 10 min: the NHS "Active 10" brisk walk |
| 20 to under 44 | "Enough time to take a power nap." | 20 min: Mayo Clinic, "Napping: Do's and don'ts for healthy adults" (10 to 20 minutes) |
| 44 to under 105 | "Enough time to watch N episodes of a show." (2 to 4) | 22 min: a half-hour sitcom episode without ads; N = floor(minutes ÷ 22) |
| 105 to under 480 | "Enough time to watch a movie." or "… N movies." (1 to 4) | 105 min: the 2024 worldwide mean film length, 103.6 minutes (Stephen Follows, stephenfollows.com), rounded up |
| 480 to under 6,165 | "Enough time for a full night's sleep." or "Enough time for N full nights of sleep." (1 to 12) | 480 min: 8 hours, the middle of the 7 to 9 hours the National Sleep Foundation recommends for adults (the AASM says 7 or more) |
| 6,165 to under 11,718 | "Enough time to fly to the Moon." | 6,165 min: Apollo 11 launch (16 July 1969, 13:32 UTC) to landing (20 July, 20:17 UTC), NASA SP-4029 |
| 11,718 and more | "Enough time to fly to the Moon and back.", or "… and back N times." for 2 or more | 11,718 min: launch to splashdown (24 July 1969, 16:50 UTC), 195 h 18 min, NASA SP-4029 and SP-4012 |

The constants are `TIME_SCALE` in `stats.mjs`. A test checks each row at its start and just below it, every count, and the Apollo 11 minutes from the UTC times.

## Reading rate

Time saved is one number: words saved ÷ 238 words per minute, "if you read every word". The rate is fixed, so the same logs always give the same result. The owner chose one number over a range, because a range was harder to read. The spread for slow and fast readers is 175 to 300 words per minute: the real time can be about 20% shorter or 35% longer than the number shown.

- Source: Brysbaert, M. (2019). How many words do we read per minute? A review and meta-analysis of reading rate. *Journal of Memory and Language*, 109, 104047. Adults who are native English readers read non-fiction silently at 238 words per minute on average (fiction 260, aloud 183), from 190 studies with 18,573 participants, and most adults read non-fiction at 175 to 300 words per minute.
- No reviewer found a measured rate for technical or coding-agent text. Brysbaert shows that text difficulty follows word length, and that letters per minute stay about the same (after Miller & Coleman, 1971, and Carver, 1976). He gives the rate for a text as 238 × 4.6 ÷ its mean word length in letters. His own example: easy passages of 4.2 letters per word give 261 wpm, difficult passages of 5.4 letters give 203 wpm (182 measured).
- Checked once with a throwaway script on one real history (numbers not recorded here, by rule). Agent replies had longer words than average non-fiction, so the letter rule gives a slower rate. But the words that SimplySay removed were not plainer than the words it kept: about the same letters per word, and fewer paths, code and names. So the saved words need no rate of their own.
- Skimming works the other way. Brysbaert finds no separate skimming speed: people skip parts and read the rest at the normal rate. Cut filler that a person would have skipped saved them no time.
- Dense words slow reading, skimming speeds it up, and readers differ. No single rate is right; the mean is the honest middle, and the spread stays here. The percent of words is measured, so it leads; the time is a model.
- Effort: dense text also costs effort, not only time. Minutes cannot show effort.
- The rates assume a native English reader. There is no adjustment for second-language readers.
- For chats mostly in Chinese, Japanese, Thai or similar scripts there is no time line: the rates are for English words.

## Similar tools

- `ccusage` and similar tools read the same Claude Code and Codex JSON-lines logs for token and cost totals. They prove the formats are stable enough to read, and they read only, like this command.
- `/caveman-stats` reports tokens for the current session, writes a lifetime total to a file, and showed a saving from an assumed baseline. This command does neither.

## Checked on real logs

Run once on the owner's own logs (results not recorded here, by rule):

- `/simplysay-stats` and `/simplysay:simplysay-stats` both ran in Claude Code 2.1.353 on Windows from `--plugin-dir`, also in the default permission mode. The script ran before the model, and the model only repeated the result.
- Under the 5 s goal on a large Claude Code and Codex history (one example machine, files in the disk cache). The first version took more than a minute.
- Chats that another agent started (T3 Code delegated tasks and follow-ups) were a large share of all "with" prompts on both hosts. Their replies go to an agent, not a person, so they are now left out, together with host messages such as "[T3 Code: the agent …]" and "Background command …". The saving changed by only a few points, so the estimate is stable, but the counts are now honest.
- The owner's private report also leaves out the SimplySay repository and temp folders. This command does not, because those are owner-specific.

## Speed

General techniques, not tuned to one machine:

- Files are skipped by modified time before they are opened (`--days`). So with `--days`, the first recorded chat with SimplySay (rule 1) is the first inside the window: recorded "off" chats in the window before it fall to install times, or are unknown. This can only leave chats out, never put them on the wrong side; finding the true first chat would mean reading every older chat, which the 5-second goal does not allow.
- Files are read in 4 MB pieces with bounded memory, and each line stays as bytes until it is needed.
- Most bytes are tool output. Each line is classified from its first 4 KB as bytes (tool result, tool call, reply text), so only the few lines that can hold a prompt or a reply are decoded and parsed. A tool call only sets a flag.
- Automated chats stop at their first row that names an SDK entry point or a temp folder.
- With 16 or more files and more than two cores, files are read in parallel worker threads (at most 8), largest first. Results are replayed in a fixed order, so the result is the same as a single-thread read.
- A Codex chat that another agent started stops at its first prompt.
- A test reads a synthetic 200 MB history and checks the result and the time.

### Baseline window

The "without" side is the newest history without SimplySay, not all of it. Per group, it takes the prompts without SimplySay from the 30 days before the group's first prompt with it, and any later ones (the closest in time). If that gives fewer than 30, older prompts are added, newest first, until there are 30. The same window keeps the run fast enough without a cap: the command still reads every file, in a few seconds.

An earlier version of this page compared sample caps with the full-scan result, and so treated the full scan as the truth. Opus 5.5 reran the test against the true effect, and the full scan was the biased one. Script: [baseline-sweep.mjs](../tests/stats/baseline-sweep.mjs). True effect: 50% fewer words against the level just before the start date. 40 random histories per row, sessions of 8 prompts:

| Shape | Without / with | Full scan | This command | Range covers 50 | Range width | Placebo warns |
| --- | --- | --- | --- | --- | --- | --- |
| Stable work | 300 / 60 | 50.6 | 50.1 | 95% | 22.7 | 8% |
| Stable work | 3,000 / 400 | 49.7 | 49.6 | 98% | 9.0 | 0% |
| Slow drift | 300 / 60 | 58.9 | 53.6 | 83% | 22.9 | 33% |
| Slow drift | 3,000 / 400 | 60.3 | 54.5 | 50% | 8.3 | 80% |
| Step change at 45 days | 300 / 60 | 59.2 | 49.4 | 93% | 21.9 | 65% |
| Step change at 45 days | 3,000 / 400 | 58.7 | 49.4 | 95% | 9.6 | 100% |
| Some very long replies | 300 / 60 | 48.1 | 47.0 | 98% | 51.5 | 3% |
| Some very long replies | 3,000 / 400 | 50.4 | 50.3 | 88% | 19.1 | 10% |
| Step change at 9 days | 300 / 60 | 62.9 | 61.4 | 40% | 19.1 | 10% |
| Step change at 9 days | 3,000 / 400 | 63.1 | 61.1 | 0% | 7.4 | 28% |

- The window removes most of the drift that a full scan carries in, and all of a step change older than the window.
- No window can separate a change a few days before the start from SimplySay. That case stays wrong; the placebo check sometimes warns.
- On one real history the window changed the result by under 1 point, because Claude Code keeps only 30 days.

### Range

The ranges in brackets are 95% ranges from a bootstrap that resamples whole chats (sessions), because prompts in one chat are not independent. A chat is one log file, except that a Codex thread with its continuations and forks (`history_base`) is one chat, and a resumed Claude Code file joins the chat it resumes. So the 5-chat minimum counts real chats. A resampled draw whose baseline has no words counts as more reading; if that makes a range unbounded, the line shows only the point value. A group that misses one of its two arms in a draw is left out of that draw: this is the usual limit of resampling chats across groups, and the group minimums keep it rare. It uses 400 rounds and a fixed seed, so the same logs give the same range. On synthetic histories the range covers the true effect in 88–98% of histories when the work does not change (table above).

### Placebo check

The check moves the start date back to the start of the baseline window, and compares the window with the history before it, both without SimplySay. If that fake start shows a change of 10 points or more, and its own range does not include zero, the result warns: "Replies were already changing before SimplySay, so treat this with care." On stable synthetic histories it warns in 0–10% of them.

The check needs at least 10 prompts per Codex group from before the baseline window. Old compressed Codex chats are read only while the baseline needs them; reading them all for this check took more than twice the 5 s limit on a large history. So the check covers only the chats that were read: when old compressed chats stay unread, it can miss a change and show no warning. No line says this, because it would show on almost every run for a person with a long Codex history. The warning shows only when the check runs and finds a change.

### Math review by Opus 5.5, GPT Sol 6.2 and DeepSeek 4.1 Flash

Each point the three agreed on was checked on synthetic data and on one real history (numbers not recorded here, by rule).

Kept:

- Baseline window, placebo check, session bootstrap range, at least 5 chats with SimplySay and at least 5 "with" prompts per group: see above.
- Time as one number at 238 words per minute (the 175–300 spread stays in these docs), "if you read every word"; no time for mostly Chinese, Japanese or Thai chats.
- Wording: "Compared with your N prompts without SimplySay, for the same agent, model and kind of work", and per-agent lines that show the matched averages.
- Word counting: paths, URLs, identifiers and `1,234` are one word; list numbers are not words; link targets are not counted; a fence opens only at the start of a line. Code-block words were first shown as a share and left out of the numbers; they are now counted, because people read them too (see the template).
- 0 words against 0 words now reads "About the same".
- Kind of work by tool-call count (none, 1–5, 6–20, more than 20). On one real history this lowered the result by several points, because tasks with many tool calls have long replies and their mix changed. That is the matching working.

Rejected or changed:

- "The too-early message shows a raw unmatched average": it did not; it showed only counts. It now also says how many chats it needs.
- "An unclosed code fence must not remove the rest of the message": Markdown shows an unclosed fence as code to the end, so it stays code. The real bug was a fence in the middle of a sentence, now fixed.
- Characters ÷ 5.7 as words: the space-separated count already gives a path or URL one word, as a reader sees it.
- A winsorized mean in the result: the total time needs the plain mean. Checked once instead: on one real history, capping each group at its 95th percentile lowered the result by a few points, inside the range.
- Prompts per chat, before and after: checked once with a matched check, not shown. Shorter replies could cause more follow-up prompts, which would eat part of the saving. On one real history (numbers not recorded here, by rule), the raw words per chat fell only a little, because chats with SimplySay were longer on average and used other models. Matched by agent, model and chat length (1, 2, 3–4, 5–8, 9–16, 17–32, 33+ prompts), words per chat fell by about as much as words per prompt (within about 2 points, with or without the 30-day window). The median chat length was the same with and without SimplySay for each agent and model; only a few long working chats with SimplySay raised the mean. So the small raw drop came from different chat lengths and models, not from extra follow-ups, and the result shows no line about it. With few chats with SimplySay, this is a weak check: matching by length cannot show whether SimplySay itself makes chats longer.
- A range that also includes the uncertainty of the percent in the time: the time is one number at the mean rate; the header and agent lines already show the percent ranges.

## Second review by GPT Sol 6.2

Fixed:

- A resumed Claude Code file that repeats a prompt and adds the rest of the answer now adds those replies to the same turn. Before, they were lost, depending on file order.
- Reply text is counted while the file is read, so only word counts and the first 2,000 characters of each prompt stay in memory. A line is judged from its first 4 KB, and a huge tool output on one line is passed over without being kept.
- A file that cannot be read is counted and named in the result, the same way with or without worker threads. If a worker stops, the remaining files are read in the main thread.
- Codex: only a `subagent` source is left out as a subagent; other object sources such as `custom` count. A source of `exec` is automated. A fork of a fork inherits SimplySay through every base thread. A continued file inherits only from other files of its threads that started no later than it (by the start time in the file name): a file that turns SimplySay on partway, or a later file of the same thread, never puts the prompts before that on the "with" side. A fork or continuation inherits a file's SimplySay only when that file's `# AGENTS.md` message came no later than the fork began (the `session_meta` time of the forking file). A base file that is not read (over the budget, or outside `--days`) is probed only up to its first prompt; SimplySay turned on later in such a file is not seen.
- The repeated-prompt filter is gone. The automated-chat check finds scripts, and the filter dropped questions a person asks every week. On one real history it changed the result by under 1 point.
- `~~~` code blocks are code too. More agents are named as not read (Copilot, Grok, Cline, Amp). The footer says no chat text was sent, because in Claude Code the result itself goes to the model.
- Tests pass on Node 18.17 (the oldest supported version), including the worker threads.

Not changed:

- Text after a long tool call in the same row, and tool calls inside `progress` rows: on one real history, no assistant row had more than one content block, and no `progress` row had a tool call in its first 4 KB.
- JSON with spaces after colons: Claude Code and Codex write compact JSON.
- A change in the kind of work over time: no comparison of averages can remove it. The result says it is an estimate and that different work changes the numbers.
- A Codex fork made before its parent turned SimplySay on: the instructions message comes at the start of a thread, before any fork point.
- A prompt that starts with a lowercase tag such as `<my-widget>`, and real work in a system temp folder: rare, and the general rules for host text and test runs are worth more.
- Other Codex profiles: only the active `CODEX_HOME` can be known. (Claude Code profiles are read since review 4: `CLAUDE_CONFIG_DIR` and every `~/.claude*` folder with `projects`.)

## Third review by GPT Sol 6.2

The owner asked for a full review of the calculation and the display. Kept and fixed:

- Decisions use raw values; only the display rounds. A range of −0.05% to +0.05% is "No clear change in reading time", not "100% reading time". A small clear saving keeps its time, and the percent shows one decimal when rounding would hide the change ("99.6% reading time").
- The bar and the percent come from the raw ratio: 1 word against 40 leaves 2.5%, which fills 1 of 40 cells.
- The language share (no time for mostly Chinese, Japanese or Thai) comes from the matched replies, not from every reply, and code blocks count toward it.
- A resumed Claude Code file can repeat a tool call. The tool call's own id is near the start of the row, so the copy is found and counted once; before, it could move a turn into another kind of work.
- In Codex, a host message that starts separate work (`<task-notification>`, `<turn_aborted>`, `<subagent_notification>`) ends the open turn, so the agent's reply to it is not added to the person's prompt. Other Codex host text is context and is still skipped.
- Bootstrap: draws whose baseline has no words count as more reading, and continued or forked Codex threads and resumed Claude Code files count as one chat (see "Range").
- A compressed chat that turns SimplySay on later is read when nothing else has SimplySay (see the staged reading).
- The change check's coverage limit is documented (see "Placebo check"). A line in the output for it was tried and dropped: it showed on almost every run.

Rejected:

- Two independent Codex chats with the same prompt text in the same millisecond: one is dropped as a copy. Forks copy rows exactly, and a real collision is not worth tracking chat lineage.
- "(estimate)" with a range: the range is the estimate label, by the owner's rule.
- Fences inside block quotes or list items indented 4 spaces: code counts as read words now, so the only error is one fence label word.
- A group missing one arm in a bootstrap draw: documented under "Range".

Confirmed correct by the review: the matched estimator, the group minimums and weights, one bootstrap for the total and each agent, the percentile indices, the time formula and its rounding, and the one-agent, "All agents", "Other agents" and not-enough-data output.

## Owner's private tracking, compared

- `trial/hook.mjs` logs only the session id and the arm. `report.mjs` keeps per-prompt numbers without text in `turns.json`.
- `review/turns.jsonl` (about 38 MB) and `review/sessions.json` hold full prompt and reply text, a copy of real chats. That is fine for private analysis, but delete it when the trial analysis is done. The command in this package keeps no copy of anything.
- `report.mjs` closes a turn on an agent's message but still counts later prompts in a delegated child chat as from the person. This command leaves out the whole chat when its first prompt came from an agent.

## Tests

Run them with `node --test tests/stats/stats.test.mjs` (name the file: newer Node reads a bare folder name as a file). `tests/stats/` holds small fake logs for each host, written by the test itself, and checks the numbers, the split into "with" and "without", the left-out rows, the word rules, the baseline window, the minimums, the range, the placebo warning, the exact layout in both formats and the "not enough data" and "nothing to compare" messages. It never reads real chats. `baseline-sweep.mjs` prints the synthetic baseline table above.
