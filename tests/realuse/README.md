# Real-use regression tests

[Results and limits](../../docs/real-use-results.md) · [Current skill](../../skills/simplysay/SKILL.md)

Recount any round without model calls:

```sh
node tests/realuse/report.mjs held held off,i1,c3
node tests/realuse/report.mjs dev dev3 off,i1,c1,c3,c5,c6,c7
```

Every case here is invented. The cases copy the shape of failures seen in one person's real chats, such as a status question after a long tool session, but no topic, name or wording from those chats.

| Round | Set | What it compared |
| --- | --- | --- |
| `dev2` | dev | No skill, `i1`, `c1` to `c4`, and two Claude delivery variants (`i1-ctx`, `i1-turn`) |
| `dev3` | dev | No skill, `i1`, `c1`, `c3`, `c5`, `c6`, `c7` |
| `dev4` | dev | No skill, `i1`, `c3`, `c8` |
| `held` | held | No skill, `i1` and `c3` on ten model and effort settings |

- `cases-dev.json` has ten cases used to compare wordings. The `longrun` and `chain` cases replay a reminder that some hosts send during long runs ("say in a few words what you're doing") after every few tool calls.
- `cases-held.json` has seven cases written by a separate agent that saw neither the wordings nor the real chats. No wording was tuned on them.
- `arms/` has every text tested. `diff arms/i1.md arms/c3.md` shows a change. `_ctxlead.md` is the lead line for `i1-ctx`, and `i1.turn.md` is the per-turn reminder for `i1-turn`.
- `observations.jsonl` has every reply, with tool calls marked, for every run including the ones a round didn't grade.
- `judgments.jsonl` has the grades. Two judges (GPT-6.3 Astra and Claude Opus 5.5, both at medium effort) graded every arm of one model, case and trial together, with letters shuffled per judge.
- `live.mjs`, `drive.mjs` and `judge.mjs` ran the tests. They use paid model accounts. Copy them to an empty folder outside every project, with `arms/` and the case files beside them.

## How each agent got the text

`live.mjs` delivers each text the way a real install does, in a throwaway home:

| Agent | Route |
| --- | --- |
| Claude Code | A `SessionStart` hook that prints the text, loaded with `--setting-sources ""` and `--settings`, so no user settings, plugins or `CLAUDE.md` load |
| Codex | `AGENTS.md` in a throwaway `CODEX_HOME`, with `--ignore-user-config` |
| OpenCode | A plugin in a throwaway config folder that adds the text to the system prompt |

Tools are read-only: Claude gets `Read`, `Grep` and `Glob`, Codex runs in a read-only sandbox, and OpenCode denies edits, shell and subagents.
