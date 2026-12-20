<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# SimplySay — Get short, plain replies automatically

After [automatic setup](install.md#automatic-setup), start a new session. Ask your question as usual. You do not need to type a command. Setup adds the [SimplySay instructions](../skills/simplysay/SKILL.md) to the instructions your agent reads for each session.

Installing a skill alone can leave it available only on request. If replies do not change, check the setup report for any steps marked **needs an action**.

## What changes

The agent puts the answer first so you can understand it quickly and get back to work. It aims for about 50 words and uses more when you need them. It keeps the facts that change what you do, decide, or watch for, such as deadlines, failures, risks, and exact commands.

The writing style draws on [ASD-STE100 Simplified Technical English](https://www.asd-ste100.org/about_STE.html). For chat, this means short, complete sentences, familiar words, active voice, and one instruction per sentence. SimplySay keeps technical terms when they add precision. Code, documents, and quoted text keep the format you requested.

For example, if you ask “Can we release today?”, a reply might say:

> No. The payment test failed. Fix the refund calculation and run the test again before you release.

Short replies can omit details. Check the source before acting on an important decision. See [recorded examples](examples.md) and [test results](real-use-results.md).

## Change one reply

- [`/shorter`](shorter.md) makes the last reply shorter. Try `/shorter next steps` for the actions.
- [`/expand`](expand.md) restores normal detail for one reply. Try `/expand why` for the reasons.

The next answer uses SimplySay again.

## Check the effect

[`/simplysay-stats`](stats-command.md) estimates reading time from comparable chats on your computer. It needs history from before and after setup. It does not measure whether an answer is correct.

See [Use it](../README.md#use-it) for command syntax in different agents.
