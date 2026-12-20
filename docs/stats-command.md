# Reading-saved stats command (design, not built)

Status: idea, December 19, 2026. Not started. Everything below is a starting point, not a decision. The next agent should challenge it, research it, test it, and build what is best, including a different design or a recommendation not to build it. Only the rules under "Rules" come from the owner and must hold.

## What it is

A command the person runs, for example `/simplysay-stats`. It shows an estimate of how much reading SimplySay saved them:

```
Before SimplySay: 230 words per reply on average
With SimplySay:   105 words per reply
Saved: about 54% less reading, about 3 hours over 1,400 replies
(estimate, based on your own chats before you installed it)
```

The numbers above are an example, not real results.

## Rules

- **Read only what the host already keeps.** Never save its own logs, history, counts or cache. Compute when run, show the result, keep nothing. This is separate from the owner's private developer logging.
- **Nothing leaves the computer.** No network calls.
- **No model reads the chats.** A local script counts words, so reading the history costs no model tokens. Only the short result enters the chat.
- **No instruction text in every session.** The command must not add to the always-loaded skill text. Use a user-invoked command (`disable-model-invocation: true`) that runs a script.
- **Reading saved comes first.** Tokens are a footnote at most. SimplySay is about less reading, simpler text and practical facts, never about saving tokens.
- **Always label the result as an estimate.**

## How it estimates

There is no "without the skill" copy of each reply, so it compares averages.

1. **Main baseline: the person's own replies from before SimplySay.** Real data, but their tasks may differ.
2. **Fallback: the published benchmark ratio** (for example, replies at about 44% of no-skill length on big models, see [real-use results](real-use-results.md)), when there is too little history from before.
3. Not used: turning the skill off at random. It is the most accurate, but it gives people long replies. The owner's private trial does this until January 2, 2027.

Reading time: about 240 words per minute.

## How it finds the replies

Split each chat into "with SimplySay" or "without" by whether the SimplySay text appears in it (a marker phrase from the skill text), not by date alone. Count only the agent's replies to the person, not tool calls, code blocks or subagent messages.

| Host | Where chats are | Format | Agent reply shape |
| --- | --- | --- | --- |
| Claude Code | `~/.claude/projects/<project>/<session>.jsonl` | JSON lines | `{"type":"assistant","message":{"content":[{"type":"text","text":"…"}]}}` |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-<id>.jsonl` | JSON lines | `{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"…"}]}}` |
| OpenCode | `~/.local/share/opencode/opencode.db` | SQLite | to be checked |
| Others (Cursor, Gemini CLI, …) | to be checked | | |

It must work with any agent: one small reader per host format, and a plain "not supported yet" for hosts it can't read.

## Risk and reward

- Risk is low: read-only, local, nothing saved.
- Reward is medium: it shows the skill works and helps new users try it. It does not improve replies.
- Cost: one reader per host. Claude Code and Codex are simple JSON lines. OpenCode's SQLite needs `node:sqlite` (Node 22 or newer), but `setup` supports Node 18.17, so OpenCode needs a fallback or a "needs Node 22" message.
- Known pitfalls: host log formats change without notice; compacted or resumed sessions can double count; the marker must match every released skill text (see [versions](versions.md)).

## Suggested first version (open to change)

- Claude Code and Codex only. Other hosts say "not supported yet".
- Another session may be changing the skill texts (the `n`-series and the instruction-size phase in [priorities](priorities.md)). Don't edit `skills/simplysay/SKILL.md` or `AGENTS.md`. Pull before each commit.

## For the next agent

- Read [priorities](priorities.md) first for the project's goal and rules.
- Challenge this design: is it worth building, is the estimate honest, is there a simpler or better way to show value, how do similar tools show savings?
- Research host log formats and existing tools before you write code.
- Test with fake log files. Build what you judge best, or recommend not building it, with reasons.
- Commit and push each meaningful step and doc update. Keep replies to the owner short and plain.
- Tests: small fake log files for each host in the test folder, never real chats.
- Never commit real chat text, paths from real logs, or results from the owner's logs.
