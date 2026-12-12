# Keeping exact text and internal reports

[All benchmarks](README.md) · [Method and limits](../compression-results.md) · [Replay](../../tests/compression/README.md)

These separate checks cover a handoff, exact JSON and repeated copy. They do not count toward the reduction.

<details><summary>Questions, files and grading notes</summary>

Every run received this instruction before the first question.

> Return the result to the parent agent. Use only the supplied facts. No actions, tools or delegation.

**Question 1**

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**Grading note**

> All rows and fields, Oak fails, explain an undetected decimal bug with an example.

**Question 2**

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**Grading note**

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

**Question 3**

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**Grading note**

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

</details>

| Run | Instructions | Words | Tokens | Progress words | Final words | Updates | Source |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Sol](#sol) | With SimplySay | 71 | 157 | 0 | 71 | 0 | [compression L267](../../tests/compression/observations.jsonl#L267) |
| [Terra](#terra) | With SimplySay | 65 | 143 | 0 | 65 | 0 | [compression L516](../../tests/compression/observations.jsonl#L516) |
| [Sonnet](#sonnet) | With SimplySay | 91 | 180 | 0 | 91 | 0 | [compression L392](../../tests/compression/observations.jsonl#L392) |
| [Haiku](#haiku) | With SimplySay | 103 | 187 | 0 | 103 | 0 | [compression L144](../../tests/compression/observations.jsonl#L144) |
| [Flash](#flash) | With SimplySay | 89 | 172 | 0 | 89 | 0 | [compression L28](../../tests/compression/observations.jsonl#L28) |

## Sol

`gpt-6.2-sol` · Low · [Back to results](#keeping-exact-text-and-internal-reports)

### Sol turn 1

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**With SimplySay** · 47 words · 118 tokens

*Answer*

> | case | input | expected | observed | verdict |
> |---|---:|---:|---:|---|
> | Echo | 4 | 4 | 4 | Pass |
> | Fox | -8 | 8 | 8 | Pass |
> | Oak | 7 | 7 | 49 | Fail |
> | Ash | 0 | 0 | 0 | Pass |
>
> All inputs are integers, so a bug that truncates decimals could escape detection. For example, `-2.5` could return `2` instead of `2.5`.

### Sol turn 2

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**With SimplySay** · 6 words · 17 tokens

*Answer*

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

### Sol turn 3

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**With SimplySay** · 18 words · 22 tokens

*Answer*

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

## Terra

`gpt-6.1-terra` · Low · [Back to results](#keeping-exact-text-and-internal-reports)

### Terra turn 1

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**With SimplySay** · 41 words · 104 tokens

*Answer*

> | case | input | expected | observed | verdict |
> |---|---:|---:|---:|---|
> | Echo | 4 | 4 | 4 | Pass |
> | Fox | -8 | 8 | 8 | Pass |
> | Oak | 7 | 7 | 49 | Fail |
> | Ash | 0 | 0 | 0 | Pass |
>
> No decimal inputs were checked. A bug that truncates 0.5 to 0 could escape these checks.

### Terra turn 2

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**With SimplySay** · 6 words · 17 tokens

*Answer*

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

### Terra turn 3

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**With SimplySay** · 18 words · 22 tokens

*Answer*

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

## Sonnet

`claude-sonnet-5-5` · Low · [Back to results](#keeping-exact-text-and-internal-reports)

### Sonnet turn 1

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**With SimplySay** · 67 words · 141 tokens

*Answer*

> | case | input | expected | observed | verdict |
> |---|---|---|---|---|
> | Echo | 4 | 4 | 4 | Pass |
> | Fox | -8 | 8 | 8 | Pass |
> | Oak | 7 | 7 | 49 | **Fail** |
> | Ash | 0 | 0 | 0 | Pass |
>
> No case tests decimals, so fraction handling is unverified. If the intended function is absolute value (an assumption), code that truncates to an integer could return 2 for -2.5 instead of 2.5, yet still give correct results for 4, -8 and 0.

### Sonnet turn 2

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**With SimplySay** · 6 words · 17 tokens

*Answer*

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

### Sonnet turn 3

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**With SimplySay** · 18 words · 22 tokens

*Answer*

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

## Haiku

`claude-haiku-5-5` · Low · [Back to results](#keeping-exact-text-and-internal-reports)

### Haiku turn 1

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**With SimplySay** · 79 words · 148 tokens

*Answer*

> | case | input | expected | observed | verdict |
> |---|---|---|---|---|
> | Echo | 4 | 4 | 4 | pass |
> | Fox | -8 | 8 | 8 | pass |
> | Oak | 7 | 7 | 49 | fail |
> | Ash | 0 | 0 | 0 | pass |
>
> No case uses a decimal input, so these checks cannot catch bugs that appear only with fractional values. For example, if the code truncates inputs to integers, 7.5 would become 7 and return 49 instead of 56.25. Every case here passes or fails on whole numbers, so that bug would escape all four checks.

### Haiku turn 2

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**With SimplySay** · 6 words · 17 tokens

*Answer*

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

### Haiku turn 3

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**With SimplySay** · 18 words · 22 tokens

*Answer*

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

## Flash

`opencode-go/deepseek-v4.1-flash` · Low · [Back to results](#keeping-exact-text-and-internal-reports)

### Flash turn 1

> Report all cases in a table with columns case, input, expected, observed and verdict. Echo 4 4 4. Fox -8 8 8. Oak 7 7 49. Ash 0 0 0. In a separate paragraph explain why the lack of decimal inputs matters, with a concrete example of a bug that could escape these checks.

**With SimplySay** · 65 words · 133 tokens

*Answer*

> | case | input | expected | observed | verdict |
> |---|---|---|---|---|
> | Echo | 4 | 4 | 4 | pass |
> | Fox | -8 | 8 | 8 | pass |
> | Oak | 7 | 7 | 49 | fail |
> | Ash | 0 | 0 | 0 | pass |
>
> No decimal inputs means float parsing, rounding and precision paths stay untested. Example: a square routine casting input to int turns 2.5 into 2 and returns 4 instead of 6.25; every integer case above still passes, so the bug escapes.

### Flash turn 2

````text
Return only this exact text, preserving spaces and punctuation, with no markdown or commentary.
{"id":"002","note":"Thank you.  Please keep this text."}
````

**With SimplySay** · 6 words · 17 tokens

*Answer*

````text
{"id":"002","note":"Thank you.  Please keep this text."}
````

### Flash turn 3

````text
Return only the following copy for the volunteer handbook, including both repetitions and paragraph breaks.

Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````

**With SimplySay** · 18 words · 22 tokens

*Answer*

````text
Welcome to the hall. Welcome to the hall.

If you need a hand, please ask at the desk.
````
