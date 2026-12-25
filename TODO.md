# SimplySay handoff

**Later, to discuss:** publish SimplySay in every marketplace and skill directory (for example Claude, Codex and Copilot), and decide where to advertise it.

- [ ] List the marketplaces and directories, then add support for each one.
- [x] npm: not for now (December 25). The GitHub command already runs the same installer. Reconsider if people without Git ask for it or the GitHub command stops working.

**Direction, December 19, 2026.** Read [priorities](docs/priorities.md) first. Make replies as short and plain (ASD-STE100 style) as possible while keeping needed facts, within reason. Tune for the big models (Claude Opus, Claude Sonnet, GPT Sol). Small models are guards, not targets. The main open problem is length: with `j1`, Opus and Sonnet still write about 200 words. Next:

- [ ] Make `j2`: at most half the words of no skill on each big model (about 136 for Opus and Sonnet, 63 for Sol on `held4`), facts at least equal to no skill, clarity at least equal to `j1`, Haiku no more than 3 points below `j1`. Claude judges, little or no GPT.
  - Tried 6 versions in 3 rounds ([results](docs/j2.md)). Best, `j2e`: about 58% of no-skill words on Opus and Sonnet with no fact loss, clearer than `j1`; Haiku 3.2 points below `j1`. On 8 fresh tasks (`held5`) it was only 7% to 11% shorter than `j1`, less clear, with more wrong claims, so `j1` stays.
  - A second try (`j3`, tuned on `held6`, confirmed on `held5`) cut 10% to 12% on its tuning set but only 2% to 7% on `held5`, with fewer facts. `j1` stays. [Results](docs/j2.md#second-try-j3).
- [x] Ship `/shorter` with `sv8` (owner's choice, December 19).
- [x] Setup installs `/shorter` and `/simplysay-stats` for every agent it supports (December 20). Next: test skills folders for Antigravity, Grok and Cline, then add them.
- [ ] Test `/shorter`, `/expand` and `/simplysay-stats` in a real session of Antigravity, Grok and Cline. They load the shared `~/.agents/skills` copy (Cline: `~/.cline/skills`) but are untested. Also check that Cursor and Devin list each skill once.

**One-reply expansion, December 20, 2026.** [Paired tests](docs/expand.md) covered four prompts per model, once per condition. `/expand` reconstructs an answer from available context. It cannot recover an unwritten draft.

- [ ] Repeat the comparison on fresh prompts with GPT-6.2 Sol medium, Opus 5.5 medium and DeepSeek V4.1 Flash low. Compare facts and depth with the normal answer. Opus sometimes added unsupported claims or more than doubled the length. Flash omitted weak validators in the ETag example.
- [ ] Test focused requests such as `/expand why` with and without SimplySay. Check that only the last reply is expanded, the next reply returns to normal and drafts add no promises.
- [ ] Run a full DeepSeek session through OpenCode’s `/skills` menu. In 2.2.6, select `expand` to insert `@expand`. Bare `/expand` did not match a command. The menu test verified delivery only, and the final model comparisons supplied the skill text directly.

**Stats and badge, December 20, 2026.**

- [x] `/simplysay-stats` counts no OpenCode chat: it finds them but cannot tell which had SimplySay, so OpenCode shows as "Not included". This includes OpenCode run from T3 Code, the owner's main DeepSeek use. Fix it from the evidence each chat records. Prove it on real T3 OpenCode chats from after setup, and add a fixture test with the same store shape. Fixed December 20 (`645c1c3`): OpenCode chats now count; a per-agent line needs 20 prompts in 5 chats.
- [x] Check that the global OpenCode setup (the `instructions` file in `opencode.jsonc`) loads in T3 Code's OpenCode chats in a project without a SimplySay AGENTS.md. If it does not load, fix setup. Checked December 20: it loads.
- [ ] After the OpenCode fix, run `node tools/update-stats-badge.mjs` and push the new badge.
- [ ] Deferred indefinitely: real use of Cursor and Antigravity, so stats can count them. Gemini CLI (blocked by Google for the owner's tier) and Copilot (CLI not installed) may never have enough chats to count.

**Update, December 19, 2026.** The skill is now `j1`. On new tool-heavy tasks `i1` left out 10 to 17 of every 100 needed facts. `j1` keeps 87% against 89% with no skill, at about 40% fewer words instead of about 65%. See [real-use results](docs/real-use-results.md#fixing-the-lost-facts-j1). Still open:

- [ ] Get GPT-6.2 Sol and Claude Haiku to keep every needed fact. They still keep 5 to 9 points fewer than with no skill on new tasks. Test on those two first, then confirm on a fresh case set.
- [ ] **January 2, 2027:** end the randomized Claude trial and analyze it (private, in the owner's tracking folder). Keep the SimplySay Claude plugin off, and don't run setup for `claude` on the owner's computer until then. Setup already ran for every other host on December 20. Split at the wording switches (`i1` to `j1` on December 19, then `n6s`). After it: run `setup claude`.
- [ ] Optional: add a shorter level. `g5` was measured on fresh tasks on December 19: 52% of no-skill words on Opus but 4 to 5 points fewer facts than `j1` ([results](docs/j2.md#third-try-the-earlier-short-text-g5)), so it needs work before it can be a level. See the [plan](docs/versions.md#if-we-add-a-length-setting).
- [ ] End-of-task reports: test only the bold-label ban from [`k2`](docs/shorter.md) on Haiku and Sol. `k2` as a whole lost 13 points of facts on Haiku. `/shorter` was not shipped after four rounds; the closest design, `sv7`, lost on fresh cases. See [results](docs/shorter.md#round-2-an-engineered-command).
- [ ] Recheck real use once the trial has more `j1` sessions: do end-of-task reports still get "too much text"?
- [ ] Decide whether Claude subagents should get the text, and how to handle the host's "say what you're doing" reminder.

**Update, December 16, 2026.** The skill was rewritten after a [comparison with other brevity skills](docs/rival-comparison.md). It keeps more facts than `bare` and adds words only where the question needs them. `setup` loads it in every new session. Sections below describe the earlier wording. Still open:

- [ ] Raise the facts Haiku keeps (92% against 97% without instructions) and its wrong claims, about 0.6 per chat either way.
- [ ] Get Haiku and DeepSeek to send a requested update between two file reads every time.
- [ ] **Later, not started:** add a Strict level for people who want even shorter replies, chosen at setup (for example `setup --level strict`). Shrink the limits in the current text instead of restoring `bare`. Aim for about 20 words per reply and at least 95% of needed facts, tested on new questions. See the [plan](docs/versions.md#if-we-add-a-length-setting).
- [ ] Test with people, in very long sessions, after compaction and in subagents.
- [ ] After pushing, run `npx -y --allow-git=root github:Shilo/SimplySay setup` on a clean computer and check the desktop apps, Antigravity and Cursor by hand.

**Next priority — check what readers lose.** Remove only unnecessary wording. A reader should still know what happened, what remains uncertain and exactly what to do next. Keep the goal of at least 75% fewer visible words and reference tokens consistently on every model, including progress and final replies.

## Where we left off

At `12097dd`, the [skill](skills/simplysay/SKILL.md) matches the tested draft `bare`. Across [80 paired conversations](docs/benchmarks/README.md), words fell 81.4% and visible tokens fell 80.4% overall. Only 46 pairs reached 75% on both measures. Sol averaged 59.9% fewer words and Terra 69.0%. Longer baseline replies carry more weight in the pooled result.

The [final review](tests/compression/review.json) compared three drafts in 15 groups without an untreated control. It favored the selected draft in ten groups. No human comprehension study or complete usefulness audit of the 80 pairs has been done.

## First tasks

- [ ] Grade the existing 80 pairs before changing the wording. Hide the model and condition, reverse presentation order for a second reviewer and allow ties or two flawed answers. Compare each turn with the original files, corrections and grading notes. Record the exact missing or unsupported claim and its consequence.
- [ ] Check whether a reader can act without asking a repair question. Preserve useful reasons, plain explanations, responsible people, quantities, deadlines, order, uncertainty and required checks. Flag cramped fragments and unexplained jargon.
- [ ] Add regression cases for the failures below. Try one change at a time against both the current skill and no skill. Keep all runs in the totals. Count a shorter answer as a quality win only if it preserves meaning and requested work.
- [ ] Repeat on fresh multi-turn tasks fixed before testing. Include long tool workflows, changed facts, blockers, approvals and requested explanations. Measure extra clarification turns through resolution. Ask human readers to identify the next action and any remaining constraints.

## Known failures to retest

- [ ] [Address change](docs/benchmarks/change.md#haiku-2-turn-3) — a different tester must change the address and see it **immediately in both browsers**.
- [ ] [Library return](docs/benchmarks/desk.md#haiku-1-turn-2) — the laptop must reach the desk **before** 5 pm. “By 5” changes the cutoff.
- [ ] [Offline transfer](docs/benchmarks/queue.md) — a local save leaves upload unconfirmed. Keep the source until the latest edits are verified on the other device.
- [ ] [Chair pickup](docs/benchmarks/pickup.md#haiku-1-turn-1) — Haiku and [Flash](docs/benchmarks/pickup.md#flash-2-turn-1) missed a requested update between reads. Check that the agent gives the count at the requested point and continues immediately. A hold alone cannot establish arrival.
- [ ] [Parent report](docs/benchmarks/preserve.md#flash-turn-1) — verify the explanation agrees with the failing row. Preserve exact text, JSON, code, files and internal reports. Check the work independently of the chat.

## Testing and reporting

- [ ] Follow the [external test protocol](tests/compression/README.md#repeat-live-trials). Run outside the checkout with no project or ancestor instruction files, including `AGENTS.md` and `CLAUDE.md`. Keep credentials and private logs out of the repository.
- [ ] Use Low effort for GPT-6.2 Sol, GPT-6.2 or 6.1 Terra and Luna, Claude 5.5 Sonnet and Haiku, and OpenCode DeepSeek V4.1 Flash. Both Luna versions were unavailable on the tested account. Recheck availability and record gaps without substitution. Reserve Astra for research and review.
- [ ] Separate optional narration, mandatory openings and requested checkpoints. Sol still opened all 18 tool turns. Check message order, missed warnings and actual file work as well as word counts.
- [ ] Compare first-message instructions, explicit skill loading and native discovery separately. Verify what reaches a human-facing subagent and what survives context compaction. Keep the runtime provider-independent.
- [ ] Report per-model results, repeatability, quality failures and the proportion meeting both targets. Keep visible text separate from billing and hidden reasoning. Reported input plus output rose 0.9% in the last study.
- [ ] Archive new prompts, policies, traces and review decisions separately. Update the public examples and [results](docs/compression-results.md), run [external checks](docs/checks.md), then commit and push verified changes.

## Avoid repeating these mistakes

- A [hard ten-word limit](docs/benchmarks/drafts.md#support-set) saved 92.2% on a small subset but lost required checks elsewhere. Allow more words when meaning requires them.
- A [mandatory stage announcement](docs/reader-unit4-results.md) encouraged routine narration. Preserve required updates without inventing a new cadence.
- A successful replay confirms the saved evidence. It cannot establish that an edited skill works or that people understood the answer.
