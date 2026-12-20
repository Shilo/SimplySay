# Real-use regression tests

[Results and limits](../../docs/real-use-results.md) · [Current skill](../../skills/simplysay/SKILL.md)

For [`/expand` with and without SimplySay](../../docs/expand.md#final-comparison), run `node tests/realuse/report-expand.mjs` from the checkout root. It reads [saved synthetic conversations](expand.json) and makes no model calls. It checks reply length, selected terms and whether the unrelated museum topic carried over. Review the replies themselves for unsupported claims.

Recount any round without model calls:

```sh
node tests/realuse/report.mjs held held off,i1,c3
node tests/realuse/report.mjs dev dev3 off,i1,c1,c3,c5,c6,c7
node tests/realuse/report.mjs held4 h4 off,i1,g13
```

Every case here is invented. The cases copy the shape of failures seen in one person's real chats, such as a status question after a long tool session, but no topic, name or wording from those chats.

| Round | Set | What it compared |
| --- | --- | --- |
| `dev2` | dev | No skill, `i1`, `c1` to `c4`, and two Claude delivery variants (`i1-ctx`, `i1-turn`) |
| `dev3` | dev | No skill, `i1`, `c1`, `c3`, `c5`, `c6`, `c7` |
| `dev4` | dev | No skill, `i1`, `c3`, `c8` |
| `held` | held | No skill, `i1` and `c3` on ten model and effort settings |
| `fh7`, `fd7` | held, dev | No skill, `i1` and the fact-keeping rewrites `g1` to `g5` |
| `fh10`, `fd10`, `h2c` | held, dev, held2 | No skill, `i1`, `g8`, `g10`, `g11`, `g12` |
| `h3b`, `h2d` | held3, held2 | No skill, `i1`, `g10`, `g13`, `g14` |
| `h4` | held4 | Final check on 10 new tasks: no skill, `i1`, `g10`, `g13`, `g14`. `g13` shipped as `j1` |

- `cases-dev.json` has ten cases used to compare wordings. The `longrun` and `chain` cases replay a reminder that some hosts send during long runs ("say in a few words what you're doing") after every few tool calls.
- `cases-held.json` has seven cases written by a separate agent that saw neither the wordings nor the real chats. It was used to tune the `g` wordings.
- `cases-held2.json`, `cases-held3.json` and `cases-held4.json` were each written later by a separate agent that saw no wording. `held2` and `held3` were used while tuning `g6` to `g14`. `held4` was used only for the final check.
- `arms/` has every text tested. `diff arms/i1.md arms/c3.md` shows a change. `_ctxlead.md` is the lead line for `i1-ctx`, and `i1.turn.md` is the per-turn reminder for `i1-turn`.
- `observations.jsonl` has every reply, with tool calls marked, for every run including the ones a round didn't grade.
- `judgments.jsonl` has the grades. Two judges (GPT-6.3 Astra and Claude Opus 5.5, both at medium effort) graded every arm of one model, case and trial together, with letters shuffled per judge.
- `live.mjs`, `drive.mjs` and `judge.mjs` ran the tests. They use paid model accounts. Copy them to an empty folder outside every project, with `arms/` and the case files beside them.

## Shorter and end-of-task reports

[Results](../../docs/shorter.md). `cases-shorter.json` has five invented end-of-task cases; `cases-shorter-t1.json` and `cases-shorter-fu.json` hold the checklists for the first reply and the follow-ups. `branch.mjs` runs one `j1` first reply, then forks the session into a plain "too much text" follow-up (`j1plain`) and a `/shorter` follow-up (`j1short`). The judges were Claude Opus 5.5 and Claude Sonnet 5.5 (`judge.mjs sonnet`).

```sh
node tests/realuse/report.mjs shorter-t1 sh-t1 off,k1,j1plain
node tests/realuse/report.mjs shorter-t1 sh-t2 k2,j1plain
node tests/realuse/report.mjs shorter-fu sh-fu2 j1plain,j1short
node tests/realuse/report.mjs held4 sh-h4 j1,k2
node tests/realuse/score-shorter.mjs sh2-r1 j1plain,sv1,sv2,sv3
node tests/realuse/score-shorter.mjs sh2-r2 j1plain,sv4,sv5
node tests/realuse/score-shorter.mjs sh2-r3 j1plain,sv6,sv7
node tests/realuse/score-shorter.mjs sh2-fresh j1plain,hand,sv7
```

Round 2 (`sh2-*`) passed several skill arms to `branch.mjs` at once (`sv1,sv2,sv3`), each forked from the same first reply. `hand` is a long hand-written request sent as plain text. `cases-shorter2.json` and `cases-shorter3.json` have the 7 fresh cases. The final round is `sh3-practice`, `sh3-fresh2` and `sh3-fresh3`; its ship rule is in `shorter-ship-rule.md`:

```sh
node tests/realuse/score-shorter.mjs sh3-fresh2,sh3-fresh3 j1plain,hand,sv8,sv9,sv10
```

The neutral focus line (`sv8n`) ran on the same fresh cases as trials 21 and 22, tags `sn-fresh2` and `sn-fresh3`. The texts without a focus line (`sva`, shipped, and `svb`) ran as trials 23 and 24 with `SHORTER_DELIVERY=real`, tags `sf-fresh2` and `sf-fresh3`.

The report counts words over all turns of a conversation; [the results page](../../docs/shorter.md) gives words per reply.

## Rivals against `n6s` on held4 and held5

[Results](../../docs/rival-comparison.md#current-text-on-tool-heavy-tasks). 2 runs on Opus, Sonnet and Sol, 1 run on Haiku and DeepSeek Flash. Claude Opus 5.5 and DeepSeek V4.1 Flash graded all six arms of a task together. No skill and `n6s` reuse earlier replies; all six arms were graded again under these tags. Rival texts are not stored here.

```sh
node tests/realuse/score-practical.mjs rv-n6s-held4,rv-n6s-held5 off,n6s,brief,tldr0p9b,concisemode,caveman
```

## `j2` and the rival check on held4

[`j2` results](../../docs/j2.md) · [Rival check](../../docs/rival-comparison.md#earlier-tool-heavy-check-j1-on-held4). One run per model, judged by Claude Opus 5.5 only. No skill and `j1` (`g13`) reuse the earlier trial-1 replies.

```sh
node tests/realuse/score-held.mjs j2-r1 off,g13,j2a,j2b
node tests/realuse/score-held.mjs j2-r2 off,g13,j2c,j2d
node tests/realuse/score-held.mjs j2-r3 off,g13,j2e,j2f
node tests/realuse/score-held.mjs rv-held4 off,g13,tldr0p9b,concisemode,caveman
node tests/realuse/score-held.mjs j2-held5 off,j1,j2e
node tests/realuse/score-held.mjs j3-r2 off,j1,j3b,j3c,j3d
node tests/realuse/score-held.mjs j3-held5 off,j1,j3b
```

`cases-held6.json` has 8 tasks used only to tune `j3`. `j1-word-labels.json` sorts the words of `j1` replies into needed facts and other kinds.

`cases-held5.json` has 8 fresh tasks written by a separate agent after the `j2` rounds, used only to confirm `j2e`.

## How each agent got the text

`live.mjs` delivers each text the way a real install does, in a throwaway home:

| Agent | Route |
| --- | --- |
| Claude Code | A `SessionStart` hook that prints the text, loaded with `--setting-sources ""` and `--settings`, so no user settings, plugins or `CLAUDE.md` load |
| Codex | `AGENTS.md` in a throwaway `CODEX_HOME`, with `--ignore-user-config` |
| OpenCode | A plugin in a throwaway config folder that adds the text to the system prompt |

Tools are read-only: Claude gets `Read`, `Grep` and `Glob`, Codex runs in a read-only sandbox, and OpenCode denies edits, shell and subagents.
