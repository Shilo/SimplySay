<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# SimplySay — Get short, plain replies automatically

After [automatic setup](install.md#automatic-setup), start a new session. Ask your question as usual. You do not need to type a command. Setup adds the [SimplySay instructions](../skills/simplysay/SKILL.md) to the instructions your agent reads for each session.

Installing a skill alone can leave it available only on request. If replies do not change, check the setup report for any steps marked **needs an action**.

## What changes

The agent puts the answer first. It aims for about 50 words and keeps the actions, deadlines and risks that affect your decision. It gives more detail when you ask. The instructions apply to messages you read. They leave code, documents and quoted text in the format you requested.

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
