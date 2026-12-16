<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Instruction versions

What each version of the skill told the agent, what it did to replies, and how to offer a choice of length later.

All numbers come from the same [18 unseen conversations](rival-comparison.md#final-test) on four models, run twice. Word counts are averages per reply. “Repeat questions” counts replies per chat after which the reader would have to ask again.

| Version | Status | Words | Facts kept | Facts kept, hard set | Clear (1 to 5) | Repeat questions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `bare` | Until December 16, 2026 | 16 | 91.3% | 90.1% | 4.2 | 0.36 |
| `g4` | Finalist, never released | 29 | 95.7% | 94.1% | 4.8 | 0.14 |
| **`i1`** | **Current** | **33** | **96.3%** | **95.7%** | **4.8** | **0.14** |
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

## If we add a length setting

**Not built yet.** These texts are tested starting points.

| Level | Start from | Expect |
| --- | --- | --- |
| Strict | `bare` | About 16 words. Loses about 9% of needed facts, or 13% to 16% on Haiku and DeepSeek. |
| Normal (default) | `i1` | About 33 words. |

`g4` and `d14` are too close to `i1` to be worth their own level.

- **Try a better Strict first.** Keep the list in `i1` of facts that must stay and its rule for risky steps. Lower only the sizes, for example 10 words for yes or no, 6 per item and 25 for a status. This is untested. Aim for about 20 words and at least 95% of facts.
- **Give each level its own complete text.** One text with “if strict” rules makes every agent read rules it must ignore.
- **Choose the level at setup**, for example `setup --level strict`, and let a person change it in chat.
- **Never let a level drop** risks, failures, open items, deadlines or exact commands.
- **Test every level on new questions** with [the same scripts](../tests/rivals/README.md). The 18 used here have now been seen.

## Full texts

<details>
<summary>Current: i1</summary>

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
