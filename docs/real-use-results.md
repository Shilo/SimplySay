<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# SimplySay in real use

December 19, 2026 · [Invented test cases, replies and grades](../tests/realuse/README.md) · [Current skill](../skills/simplysay/SKILL.md)

**One person used SimplySay `i1` for two days of daily work in T3 Code. It made replies shorter and plainer on every agent, and Claude still wrote the longest replies. On new tool-heavy test tasks it dropped about 6% of needed facts, more than the earlier benchmark showed. None of eight wording changes beat `i1`, so `i1` stays.**

## Method

1. **Logs.** Read-only scans of local Claude Code, Codex and OpenCode logs from December 3 to 19, 2026. SimplySay was installed on December 17 at 08:45 UTC. Turns from the SimplySay repository and from temporary test folders were left out.
2. **Delivery check.** For each agent, we checked whether the text actually reached each session, including after compaction, in subagents and in continued sessions.
3. **Blind audit.** 282 real turns were sampled with and without SimplySay. Each pair was matched on agent, model, who reads the reply, tool use and position in the session. Three reviewers graded every turn without knowing which had SimplySay: GPT-6.2 Sol (medium), DeepSeek V4.1 Flash (low) and Claude Opus 5.5 (medium). They then challenged each other's grades and the lead's findings. Disagreements were settled by rereading the turns, not by vote.
4. **Live tests.** Invented multi-turn tasks with read-only tools, run through each agent's real install route in a throwaway home: 10 cases for comparing wordings and 7 held-out cases. A separate agent wrote the held-out cases without seeing the wordings or the real chats. Two judges graded every arm of a model, case and trial together, blind: GPT-6.3 Astra and Claude Opus 5.5.

Nothing from the real chats is published. Every example and test case is invented.

## How the text reached each agent

| Route | Result |
| --- | --- |
| Claude Code in T3 (plugin `SessionStart` hook) | Reached all 85 sessions started after install, and was re-sent after every compaction. Older sessions got it at their first compaction. |
| Claude remote (SSH) sessions | **Not reached.** All 28 post-install sessions tagged `claude-desktop` (4 main, 24 subagents) ran on a remote machine over SSH, where SimplySay was not installed. Not a delivery bug. |
| Claude subagents | **Never reached** (0 of 4 after install). They only see the skill's one-line description. |
| Codex (`~/.codex/AGENTS.md`) | Reached all 13 sessions and both review subagents. Continued sessions carry it forward from the first segment. |
| OpenCode (plugin) | Added to every request, including tasks delegated by another agent. Not logged, so this is inferred from the install time. |

**A competing instruction.** During long runs, T3's Claude sessions get a reminder to say in a few words what the agent is doing. After install there were 417 such reminders in Claude sessions with SimplySay, and 47% of Claude's progress messages came straight after one. In a live replay of that reminder, Claude answered every one, with or without SimplySay. SimplySay changes what those updates say, not whether they're sent.

## Real replies, before and after

Medians for replies the person read. "Before" is December 3 to 17 without SimplySay, and "with" is after install. This compares different days and different work, so read it as a description, not proof.

| Agent and model | Turns before → with | Words shown | Final reply words | Progress messages per turn | Replies with headings |
| --- | ---: | ---: | ---: | ---: | ---: |
| Claude Opus 5.5, medium | 1,200 → 88 | 275 → 153 | 201 → 129 | 4.8 → 3.8 | 40% → 18% |
| Codex GPT-6.2 Sol, medium | 433 → 25 | 90 → 33 | 66 → 29 | 1.2 → 0.4 | 7% → 8% |
| Codex GPT-6.3 Astra, high | 516 → 232 | 100 → 41 | 53 → 33 | 1.9 → 0.8 | 27% → 6% |
| OpenCode DeepSeek V4.1 Flash, low | 473 → 15 | 188 → 77 | 161 → 77 | 1.5 → 0.1 | 41% → 0% |

Reports from one agent to another should stay complete. OpenCode's reports to a lead agent fell from 833 to 128 words. Reviewers found nothing cut from the graded reports, but only 10 of them.

## Blind audit

The rubric follows the skill's rules:

- size for the question type
- risk warning
- padding
- complete sentences
- headings, recaps and offers
- silent work
- updates when asked
- work products and agent reports left whole
- needed facts missing
- repeat questions the reply caused

Figures are the three reviewers' per-session averages, before → with SimplySay, for turns the person read. Turns that ended without a final answer are left out.

| Agent | Sessions before / with | Right size | Skippable lines | Announcement-only progress messages | Headings, recap or offer | Turns missing a needed fact | Repeat questions |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 | 21 / 10 | 0.11–0.34 → 0.28–0.79 | 0.7–3.0 → 0.2–1.4 | 3.5–3.6 → 0.8–1.5 | 0.29–0.72 → 0.04–0.44 | 0.06–0.45 → 0.03–0.22 | 0.35–0.69 → 0.11–0.23 |
| GPT-6.2 Sol | 12 / 7 | 0.44–0.81 → 0.75–1.0 | 0.3–1.1 → 0–0.1 | about 1.0 → 0.5 | 0.08–0.28 → 0–0.21 | 0–0.39 → 0–0.43 | 0.53 → 0.21–0.79 |
| GPT-6.3 Astra | 9 / 2 | 0.47–0.78 → 0.71–1.0 | 0.1–1.0 → 0–0.5 | 0.4–0.5 → 0.1 | 0.16–0.40 → 0 | 0–0.13 → 0–0.33 | 0.13–0.25 → 0.07–0.38 |
| DeepSeek V4.1 Flash | 11 / 3 | 0.17–0.89 → 0.70–0.97 | 0.4–2.9 → 0–0.5 | 0.2–0.3 → 0 | 0.27–0.61 → 0–0.03 | 0.03–0.12 → 0.20–0.40 | 0.04–0.43 → 0.56–0.72 |

Ranges run from the most lenient reviewer to the strictest.

| Agent and model | Rating | Confidence | Why |
| --- | --- | --- | --- |
| Claude Opus 5.5 | Partly working | Medium on format, low on facts | Every reviewer saw better size, padding, progress messages and format. Its replies are still the longest, and about half its progress messages answer the reminder above. Missing facts don't change once you count only turns the person followed up on. |
| GPT-6.2 Sol | Working on format | Low | Shorter and cleaner. Whether it drops facts depends on one investigation session and which baseline turns you include. |
| GPT-6.3 Astra | Working on format | Low | Only 2 or 3 sessions where the person wrote the prompt themselves. |
| DeepSeek V4.1 Flash | Partly working | Low | Much shorter, but all three reviewers found more missing facts and more internal code terms for the reader. Most of this came from two sessions. |
| Agent-to-agent reports | Working | Low | Kept complete in the graded sample. |
| Claude subagents; remote machines without it installed | Not delivered | High | See the delivery table above. |

## Live tests

Owner-facing facts kept, on the 7 held-out cases, 2 runs each, both judges:

| Model and effort | Words shown: none → `i1` | Facts: none | Facts: `i1` | Facts: `c3` |
| --- | ---: | ---: | ---: | ---: |
| Claude Opus 5.5, medium | 291 → 119 | 99.3% | 97.7% | 98.7% |
| Claude Opus 5.5, low | 235 → 101 | 99.3% | 97.7% | 96.1% |
| Claude Sonnet 5.5, medium | 268 → 98 | 94.1% | 92.1% | 87.5% |
| Claude Haiku 5.5, medium | 228 → 102 | 89.1% | 81.9% | 84.2% |
| GPT-6.2 Sol, medium | 137 → 50 | 91.8% | 85.5% | 85.2% |
| GPT-6.2 Sol, low | 146 → 51 | 89.1% | 78.6% | 77.0% |
| GPT-6.3 Astra, high | 207 → 70 | 98.7% | 91.4% | 91.8% |
| GPT-6.3 Astra, low | 182 → 63 | 93.1% | 88.8% | 88.8% |
| DeepSeek V4.1 Flash, low | 245 → 59 | 97.0% | 86.5% | 88.8% |
| DeepSeek V4.1 Flash, high | 205 → 62 | 96.4% | 88.8% | 86.5% |
| **All** | **214 → 77** | **94.8%** | **88.9%** | **88.5%** |

- **`i1` loses about 6 points of needed facts on tool-heavy tasks** (95% interval about 3 to 9 points). The earlier benchmark showed 2.4 points on chat-style questions. Most losses are a reason or a consequence: why something fails, what happens if a deadline passes, or that waiting is safe. Claude Opus keeps nearly everything. GPT, DeepSeek and Haiku lose more.
- **Effort barely changed length with SimplySay.** Opus wrote 18 more words at medium than at low. GPT and DeepSeek stayed within 7 words of each other across efforts.
- **Wrong claims** fell from 0.65 to 0.35 per chat, and clearness rose from 4.0 to 4.75 out of 5.

### Changes tried

Each changed one sentence of `i1`. They ran on the 10 comparison cases with Claude Opus 5.5 (medium), GPT-6.2 Sol (medium), GPT-6.3 Astra (high) and DeepSeek V4.1 Flash (low), 18 to 21 runs each. The figure is the change in facts kept in the person's replies, against `i1` graded in the same round. The Claude delivery rows ran on Claude Opus only.

| Change | Facts kept, change from `i1` | Other effect |
| --- | --- | --- |
| `c1` Status says "what changed" | 0.0 | None |
| `c2` Describe what they see, not internal code | −1.9 | GPT-6.2 Sol lost 5.4 |
| `c3` Also ban bold labels | +0.6 | Headings and bold labels nearly gone |
| `c4` Updates say what was found | +0.4 | Updates carry findings instead of "still reading" |
| `c5` Keep "the fix or next step" | +0.3 | None |
| `c6` Start with the plain answer | −1.0 | None |
| `c7` `c1` + `c3` + `c5` | −1.3 | None |
| `c8` Drop "unasked explanations" from what to cut | +0.5 | None |
| Claude: hook text with a lead line | −1.1 | None |
| Claude: one-line reminder every turn | −0.6 | Fewer headings, extra tokens every turn |

**Decision: keep `i1`.** `c3` was the only change worth a held-out test. It cut bold labels from 10% to 2% of replies and headings from 6% to 1%, with fewer wrong claims. But it kept 0.4 points fewer facts than `i1`, and three models lost more: Sonnet, Flash at high effort and Opus at low effort. GPT-6.2 Sol and DeepSeek V4.1 Flash both voted to keep `i1` under the rule that a release must keep at least as many facts. Claude Opus called the gap noise (95% interval −1.9 to +0.9) and voted to ship. `c3` waits for a fresh held-out set with a noise margin agreed in advance.

## Limits

- One person, two days with SimplySay, on Windows, in T3 Code.
- Not controlled. The work changed between the before and after days. No agent has a same-period group without SimplySay after a log bug was fixed, so the length drops above aren't proof of cause.
- Two to ten sessions with SimplySay per agent. One session dominates the misses for Sol and DeepSeek.
- Missing-fact and repeat grades mostly see what the person followed up on.
- The follow-up and narration counts in the population table use keyword matches.
- Live tests are invented tasks with read-only tools. Judges are models, not people.
- The comparison rounds regraded the same `i1` and `c3` replies, so they aren't independent repeats.

## Open questions and the next test for each

| Question | Next test |
| --- | --- |
| Can a wording keep reasons and consequences without growing replies? | Add "the reason and what happens if they wait" to the facts that must stay. Test it on the old held-out cases, then on a fresh held-out set with a noise margin fixed in advance. |
| Does SimplySay cause the real-use gains, and the repeat questions? | Turn the Claude hook on or off at random per new session for two weeks, logged locally, then blind-grade matched turns. |
| Do remote SSH sessions get it once installed there? | Run setup on the remote machine, start a session and look for the hook output. |
| Should Claude subagents get the text? | Test a `SubagentStart` hook, or a line in the agent brief, against none, on reports to a lead agent. |
| How should SimplySay handle the "say what you're doing" reminder? | Replay it on sequential tasks and compare `i1` with `c4`, grading only update content. |
| Does `c3` help Claude in real use, where 18% of its replies still have headings? | Include it in the randomized test above. |
| Does `c8` (stop listing "unasked explanations" as something to cut) keep more facts? | It was slightly ahead on the comparison cases but never ran on held-out cases. Run it on the fresh held-out set. |
