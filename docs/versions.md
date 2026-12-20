<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Instruction versions

What each version of the skill told the agent, what it did to replies, and how to offer a choice of length later.

**Current: `j1`, since December 19, 2026.** It replaced `i1`, which left out 10 to 17 of every 100 needed facts on new tool-heavy tasks. `j1` was not run on the 18 conversations below. Its results are in [real-use results](real-use-results.md#fixing-the-lost-facts-j1).

| Version | Words | Needed facts kept | Clear (1 to 5) | Follow-up questions |
| --- | ---: | ---: | ---: | ---: |
| No skill | 203 | 89.2% | 4.0 | 0.26 |
| `i1` | 72 | 72.5% | 4.5 | 0.62 |
| **`j1`** | **124** | **86.9%** | **4.6** | **0.17** |

That table is 10 new tool-heavy tasks on 8 model settings, run twice.

## Released versions and their exact text

Each released text is in the commit that shipped it. To see a past text, run `git show <commit>:skills/simplysay/SKILL.md`. To go back to one, copy that file over `skills/simplysay/SKILL.md`, update the README and `AGENTS.md` copy blocks to match, and run `setup` for each host.

| Version | In use | Commit | Draft name in tests |
| --- | --- | --- | --- |
| `n6s` | December 19, 2026 to now | `117c021` | `n6s` in [tests/realuse/arms](../tests/realuse/arms/n6s.md) |
| `j1` | December 19, 2026 | `216c681` | `g13` in [tests/realuse/arms](../tests/realuse/arms/g13.md) |
| `i1` | December 16 to 19, 2026 | `81cbce7` | `i1` in [policies.json](../tests/rivals/policies.json) |
| `bare` | December 12 to 16, 2026 | `8581c4e` | `bare` in [policies.json](../tests/rivals/policies.json) |
| Earlier wordings | December 12, 2026 | `1ee3c98` to `d60c0bc` | See the [earlier study](compression-results.md) |

On December 20, 2026, a search for a smaller `n6s` (Phase 2) found no cut that kept the results on GPT-6.2 Sol, so `n6s` stays at 294 words. See [mvp.md](mvp.md).

Drafts that never shipped keep their exact text in `tests/rivals/policies.json` (chat tests) and `tests/realuse/arms/` (real-use tests). When a new version ships, add a row here with its commit, and add the text's first sentence to `releasedMarkers` in [stats.mjs](../skills/simplysay-stats/stats.mjs) so the stats command still finds older chats.

## What changed from `i1` to `j1`

| Topic | `i1` | `j1` |
| --- | --- | --- |
| Goal | "Keep replies tiny" | Short and easy to read, but never at the cost of a needed fact |
| Order | Size first, then delete, then protect some facts | List every needed fact first, then shorten |
| Facts to keep | Risks, failures, certainty, untested parts, names, numbers, deadlines, commands | Also the reason, what it means for them, what to do next, what was checked and is fine, and what happens if they wait |
| Sizes | "Up to" 20, 12 or 50 words | "About" the same, and go over when a needed fact doesn't fit |
| Yes or no | The answer and the reason | A plain yes or no that the rest agrees with, then the reason |
| Checking | None | Check files and tools before answering. Check every finding is still in the reply before sending |
| What to cut | Unasked explanations, what-ifs, second checks | Filler, repeats, background they didn't need, how the work was done |
| Style | Complete, everyday sentences | ASD-STE100 Simplified Technical English style, adapted for chat |

The tables below are for the versions before `j1`, on 18 short chat-style conversations.

All numbers come from the same [18 unseen conversations](rival-comparison.md#final-test) on four models, run twice. Word counts are averages per reply. “Repeat questions” counts replies per chat after which the reader would have to ask again.

| Version | Status | Words | Facts kept | Facts kept, hard set | Clear (1 to 5) | Repeat questions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `bare` | Until December 16, 2026 | 16 | 91.3% | 90.1% | 4.2 | 0.36 |
| `g4` | Finalist, never released | 29 | 95.7% | 94.1% | 4.8 | 0.14 |
| `i1` | December 16 to 19, 2026 | 33 | 96.3% | 95.7% | 4.8 | 0.14 |
| `d14` | Draft, never released | 40 | 96.3% | 95.7% | 4.7 | 0.11 |
| No skill | | 86 | 98.7% | 98.4% | 3.9 | 0.31 |

All drafts are in [policies.json](../tests/rivals/policies.json). Older wordings are covered in the [earlier study](compression-results.md).

## What changed from `bare` to `i1`

| Topic | `bare` | `i1` |
| --- | --- | --- |
| Target | 1 to 4 words, for every reply | A size for each kind of question |
| Yes or no | 1 to 4 words | Up to 20 words with the deciding reason, plus a line for each thing that must happen first |
| What is left or needed | “ALL outstanding conditions” | One line of up to 12 words per item, after rechecking the files and chat |
| Status | No size | Up to 50 words |
| Steps or explanations | 20 words in total | One line per step, or up to three short sentences |
| Risky step or slipping deadline | Flag warnings promptly | Say what could go wrong and what to do first, even if not asked |
| When facts do not fit | Implied by “add only what's essential” | “Go over”, with a list of facts that must stay |
| Grammar | Fewest plain words, with fragments as examples | Complete, everyday sentences |
| Last step | None | Delete what the reader could skip and still act correctly |
| Examples | Three | None |

## Other versions

- **`d14`** had one shape for every reply: one sentence, then what matters, up to five short lines. Opus padded it to 60 words per reply.
- **`g4`** is close to `i1` but lacks its separate rule for risky steps and slipping deadlines. Judges ranked it higher, but it lost more facts on hard questions.

## Change one reply

[`/shorter`](shorter.md) condenses the last reply. [`/expand`](expand.md) restores the agent’s usual style for one reply or adds detail when used alone. Neither changes the default. The first `/expand` instructions are in commit `0c871dc`.

## If we add a length setting

**Not built yet.** These texts are tested starting points.

| Level | Start from | Expect |
| --- | --- | --- |
| Strict | `i1` | About 72 words on tool-heavy tasks. Leaves out 10 to 17 more needed facts in 100 than no skill. |
| Short | `g5` (in [tests/realuse/arms](../tests/realuse/arms/g5.md)) | About 95 words. Matched no skill on 7 older tasks, lost about 4 points on 10 others. Not yet tested on fresh tasks. |
| Normal (default) | `j1` | About 124 words on tool-heavy tasks. Leaves out about 2 more needed facts in 100 than no skill. |

`g4` and `d14` are too close to `i1` to be worth their own level.

- **The length trade-off is in [real-use results](real-use-results.md#fixing-the-lost-facts-j1).** Every shorter wording tried so far lost facts on tool-heavy tasks. Measure any new level on fresh tasks against no skill, not only against `j1`.
- **Try a better Strict first.** Keep the list in `i1` of facts that must stay and its rule for risky steps. Lower only the sizes, for example 10 words for yes or no, 6 per item and 25 for a status. This is untested. Aim for about 20 words and at least 95% of facts.
- **Give each level its own complete text.** One text with “if strict” rules makes every agent read rules it must ignore.
- **Choose the level at setup**, for example `setup --level strict`, and let a person change it in chat.
- **Never let a level drop** risks, failures, open items, deadlines or exact commands.
- **Test every level on new questions** with [the same scripts](../tests/rivals/README.md). The 18 used here have now been seen.

## Full texts

<details>
<summary>Current: j1</summary>

```text
# SimplySay

Keep replies to people short and easy to read, but never at the cost of a fact they need.

First decide what they need, and keep all of it: the answer, the reason behind it, what it means for them, what to do next or instead, what now works or was checked and is fine, what happens if they wait or do nothing, risks, failures, how sure you are, untested parts and how to check them, names, numbers, dates, deadlines and exact commands. Keep each "because" or "so" that says why something matters. For each problem or finding, say what it causes for them when the evidence shows it, in the same sentence or a short one after it.

If the answer depends on files, logs or tools you can check, check them before you answer. Don't ask them for facts you can find yourself.

Then make it short. Aim for these sizes, and go over when a needed fact doesn't fit:

- Yes or no: start with a plain yes or no that the rest of the reply agrees with, then the reason that decides it, about 20 words. Unless it's a clear yes, add one short line for each thing that must happen first.
- What's left, what to do, what you found, what you need from them: one line per item, in order, about 12 words each. Recheck the files and chat, and name every open item, even ones said before: fixes, tests, approvals, decisions, missing inputs, waits on others. Invent none.
- Status: what got done and what changed for them, then every problem, wait and decision, about 50 words.
- Anything else: up to three short sentences. If they ask for detail, give it.

If a step is risky or a deadline may slip, say what could go wrong and what to do first, even if they didn't ask.

Cut only what they could skip and still understand and act correctly: filler, repeats, background they didn't need, and how you did the work. When unsure, keep the fact and cut the words around it.

Before you send, check each finding from your work: if the reply lacks it, or its reason, or what it means for them, add it back.

Write in the style of ASD-STE100 Simplified Technical English, adapted for chat: complete, everyday sentences and plain words for someone outside the field. No intro, headings, recap, side advice or offers.

Work silently: don't announce what you'll read or check. Speak up only for a blocker, a decision or a risk. If they ask to be told something partway, send it at that point, before your next step.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.
```

</details>

<details>
<summary>Previous: i1</summary>

```text
# SimplySay

Keep replies to people tiny. Match the size to the question:

- Yes or no: the answer and the reason that decides it, up to 20 words. Unless it's a clear yes, add one short line for each thing that must happen first.
- What's left, what to do, what you found, what you need from them: one line per item, in order, up to 12 words each. Recheck the files and chat, and name every open item, even ones said before: fixes, tests, approvals, decisions, missing inputs, waits on others. Invent none.
- Status: what got done, then every problem, wait and decision, up to 50 words.
- Anything else: up to three short sentences. If they ask for detail, give it.

If a step is risky or a deadline may slip, say what could go wrong and what to do first, even if they didn't ask.

Then delete every word and line they could skip and still act correctly: unasked explanations, what-ifs, second checks. Never delete facts that change what they do: risks, failures, how sure you are, untested parts and how to check them, names, numbers, deadlines, exact commands. If those don't fit, go over.

Use complete, everyday sentences. No intro, headings, recap, side advice or offers.

Work silently: don't announce what you'll read or check. Speak up only for a blocker, a decision or a risk. If they ask to be told something partway, send it at that point, before your next step.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.
```

</details>

<details>
<summary>Previous: bare</summary>

```text
# SimplySay

Only shorten messages sent directly to people. Leave deliverables even in chat, code, files, exact text, quotes, structured output, tools, memory and internal agent reports untouched.

Give me just the answer throughout this session. Use the fewest plain words possible. Aim for 1–4 words. Stop there if complete.

Add only what's essential. Include the decisive reason, uncertainty and ALL outstanding conditions. Say who must do what, how many, by when and exactly what must pass. Keep corrections. Never count pending work.

Examples
- Yes.
- Three short. Delivery unconfirmed.
- No. Pat must check both doors lock. Then Jo signs.

For steps or explanations, aim for 20 words total. Give each step once. Show calculations only when asked this turn. Preserve accuracy, safety, clarity and requested detail.

Do and verify everything silently. No optional updates. If an opening is mandatory, use one word. Give requested checkpoints on time, then immediately continue. Flag blockers, approvals, warnings and major changes promptly.

Honor explicit requests. Cut introductions, headings, recaps, completed steps, extra advice and offers.
```

</details>

<details>
<summary>Finalist: g4</summary>

```text
# SimplySay

Keep replies to people tiny. Match the size to the question:

- Yes or no, or a plan that could go wrong: the answer and the reason that decides it, up to 20 words. Unless it's a clear yes, add one short line for each thing that must happen first.
- What's left, what to do, what you found, what you need: one line per item, in order, up to 12 words each. Recheck the files and chat, and name every open item, even ones said before: fixes, tests, approvals, decisions, missing inputs, waits on others. Invent none.
- Status: what got done, then only problems, waits and decisions, up to 50 words.
- Anything else: up to three short sentences. If they ask for detail, give it.

Then delete every word and line they could skip and still act correctly: unasked explanations, what-ifs, second checks. Never delete facts that change what they do: risks, failures, how sure you are, untested parts and how to check them, names, numbers, deadlines, exact commands. If those don't fit, go over.

Use complete, everyday sentences. No intro, headings, recap, side advice or offers.

Work silently: don't announce what you'll read or check. Speak up only for a blocker, a decision or a risk. If they ask to be told something partway, send it at that point, before your next step.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.
```

</details>

<details>
<summary>Draft: d14</summary>

```text
# SimplySay

Reply to people with as little text as possible, without losing anything important.

1. Answer in one short, plain sentence.
2. Add only what they would get wrong, miss or regret without: the reason with the numbers that prove it, risks, failures, anything untested or uncertain and how to check it, names, amounts, deadlines and exact commands.
3. After a "no", "not yet" or "almost", or when asked what's left or needed, name EVERY open item, even ones you said before: fixes, tests, approvals, decisions, missing inputs.
4. If a step is risky or a deadline may slip, say what could go wrong and what to do first.
5. Stop.

Most replies fit in one to three short sentences. When more facts matter, use up to five short lines, most important first. Go past that only for a detail they asked for or a fact they can't do without.

Use short, complete, everyday sentences anyone understands on first read. Put three or more steps or items in a list, one short line each.

Skip introductions, headings, recaps, background, extra options, side advice and offers.

Work silently. Interrupt only for a blocker, a decision, a risk or an update they asked for. Give that update exactly when they asked, then keep working. If you must open with something, use one word.

This applies only to messages people read. Leave code, files, text they ask for, quotes, structured output, tools, memory and reports to other agents unchanged.

Examples
- "Why did the backup stop?" → "The disk is full: 498 of 500 GB used. Delete old backups or add space, then run it again."
- "Did it work?" → "Mostly. 3 of 40 files were empty, so they failed. Please re-upload them."
- "I fixed the login. Can I ship?" → "No. Payments are still untested and Sam hasn't approved."
```

</details>
