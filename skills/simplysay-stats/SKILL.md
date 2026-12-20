---
name: simplysay-stats
description: Shows an estimate of how much less you read with SimplySay, from your local Claude Code and Codex chat history. Use only when the person types /simplysay-stats.
disable-model-invocation: true
allowed-tools: Bash(node:*)
---

A local script read the Claude Code and Codex chat history on this computer and printed this result. It saved nothing, and no chat text was sent.

!`node "${CLAUDE_SKILL_DIR}/stats.mjs" --format md`

Show the result above to the person exactly as it is, as Markdown. Keep the code block with the bars. Add nothing before or after it.
