<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Codex plugin hook: the route we didn't take

SimplySay reaches Codex as a marked block in `~/.codex/AGENTS.md`. A plugin with a startup hook also works. This page records why we chose the block, and how to build the plugin if that changes.

Decided December 17, 2026. Everything marked **tested** was run that day with Codex CLI 0.178.0 on Windows, in a throwaway `CODEX_HOME` with a stand-in model that recorded each request.

## Why we use the block

**The hook stops working until the user approves it, and again after every update.** The block works as soon as setup finishes.

| | Block in `AGENTS.md` (current) | Plugin hook |
| --- | --- | --- |
| Works right after setup | Yes | No. Each user must review and trust the hook first |
| After a SimplySay update | Works | Off until the user trusts it again |
| If it isn't loading | `status` says why | `codex exec` printed nothing for a hook that was never trusted |
| Files it touches | Adds a block to a file the user owns | Its own folder, plus entries in `config.toml` |
| Removal | Takes out the block. Saves a backup first if it was edited | Clean, but the trust entry stays in `config.toml` |
| Needs Node.js at startup | No | Yes |

The case for the plugin is real. It keeps SimplySay out of a shared file, as the Claude Code and OpenCode routes do. We put reliability first, because a reply style that silently turns off looks broken. `remove` and `status` now cover the block's main weak spots.

Setup must not work around the approval. Writing the trust hashes itself, or passing `--dangerously-bypass-hook-trust`, would defeat a security check that belongs to the user.

### Other routes we ruled out

- **User hook in `hooks.json` or `config.toml`** needs the same approval and still edits a shared file.
- **`model_instructions_file`** replaces Codex's built-in instructions.
- **`developer_instructions`** is a single setting in `config.toml` that the user may already use.
- **A skill** loads only when Codex or the user picks it, so it isn't always on.
- **An `@file` line in `AGENTS.md`** isn't expanded into the file's text.
- **A rules folder** controls which commands may run. It doesn't hold instructions.

## When to reconsider

Switch, or offer the plugin as a choice, if any of these becomes true.

- Codex lets a user approve a plugin's hook while installing it, and keeps that approval across updates.
- Codex adds a folder for personal instruction files, which would beat both routes.
- Codex stops reading the global `AGENTS.md`, or users report that the block causes problems.

## How to build it

### 1. Add the Codex manifest

Create `.codex-plugin/plugin.json`. Codex already accepts the existing `.claude-plugin/marketplace.json` as a catalog, so it needs no second one. **Tested:** without this file the published repository installs in Codex, but no hook is found.

```json
{
  "name": "simplysay",
  "version": "0.1.0",
  "description": "Short, plain replies in every session.",
  "hooks": {
    "hooks": {
      "SessionStart": [
        {
          "matcher": "startup|clear|compact",
          "hooks": [
            { "type": "command", "command": "node \"${PLUGIN_ROOT}/simplysay.mjs\" print", "timeout": 10 }
          ]
        }
      ]
    }
  }
}
```

- **Keep the doubled `hooks`.** With only one level, Codex found no hook and gave no warning.
- **Don't use `hooks/hooks.json`.** Claude Code loads that path too, so it could add the text twice there.
- **Keep the version equal** to `package.json` and the other manifests. The setup tests should check it.
- **The command above works on Windows.** `%PLUGIN_ROOT%` fails there. macOS and Linux are untested.

### 2. Install and approve it

```sh
codex plugin marketplace add Shilo/SimplySay
codex plugin add simplysay@simplysay
```

The user then opens Codex, runs `/hooks`, reviews the SimplySay hook and trusts it. In the desktop app this is under **Settings > Hooks**. New sessions get the text after that.

### 3. What to expect

| State | Text in the request | Evidence |
| --- | --- | --- |
| Installed, not approved | None, with no message from `codex exec` | Tested |
| Approved | Once, as a developer message | Tested |
| Reinstalled without changes | Once | Tested |
| `SKILL.md` or only `package.json` changed | None, and the hook is shown as failed | Tested |
| Plugin and `AGENTS.md` block together | Twice | Tested |
| Plugin removed | None | Tested |

The tests recorded the approval in the throwaway `config.toml` directly. The `/hooks` screen itself comes from the documentation.

Codex trusts the hook command and the plugin's files separately. The catalog points at the whole repository, so a change to an unrelated file can also turn the hook off. Put the manifest, script and skill in a small folder of their own to limit this.

### 4. Change setup

1. Make it a choice, such as `setup codex-plugin`. Keep the block as the default.
2. Run the two install commands, then report `needs an action` with the `/hooks` step. Never report it as done.
3. Keep the block until the plugin is trusted. Remove it then, because both together send the text twice.
4. In `status`, read the hook's `trustStatus` from the app server's `hooks/list`. Only `trusted` counts as active.
5. In `remove`, run `codex plugin remove simplysay@simplysay` and `codex plugin marketplace remove simplysay`.
6. Fall back to the block if hooks are off. That is `hooks = false`, or the older `codex_hooks = false`, under `[features]`.

### 5. Check before release

- CLI, desktop app, IDE and T3 Code, including whether each one shows the approval step.
- New, resumed, cleared and compacted sessions, and subagents.
- macOS and Linux.
- An update while the hook is trusted.

OpenAI's public plugin directory doesn't accept plugins with lifecycle hooks, so this would stay a direct install from GitHub.

## Sources

[Codex hooks](https://learn.chatgpt.com/docs/hooks) · [Build plugins](https://developers.openai.com/plugins/build/plugins) · [`AGENTS.md`](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Configuration](https://learn.chatgpt.com/docs/config-file/config-reference) · [Setup guide](install.md#automatic-setup)
