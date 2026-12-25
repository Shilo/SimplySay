<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Set up SimplySay

Choose one method. The same [skill file](../skills/simplysay/SKILL.md) works across providers.

| I want to… | Use |
| --- | --- |
| Have my agent set it up | [Copy the prompt](../README.md#install) |
| Use it in every new session | [Automatic setup](#automatic-setup) |
| Keep my usual settings and change one reply at a time | [Install just `/shorter` or `/expand`](#install-one-rewrite-skill) |
| Install it in a supported agent | [Skills installer](#cross-agent-installer) |
| Install without downloading an installer | [Folder copy or offline helper](#folder-copy-or-offline-helper) |
| Try it in one chat or use custom instructions | [Manual injection](#plain-instructions) |
| Upload a ZIP or integrate my app | [Hosted skills and APIs](#hosted-skills-and-apis) |
| Use it by default in a project | [Project instructions](#project-defaults) |

## Automatic setup

An installed skill loads when the agent or you choose it. Setup configures the host to load the full text automatically where its active profile and settings allow. With [Node.js](https://nodejs.org) and Git installed, run

```sh
npx -y --allow-git=root github:Shilo/SimplySay setup
```

npm 12 needs `--allow-git=root` to run a package from GitHub. Some older versions warn that they don't know this option. You can ignore that warning. The command uses the repository's default branch. To use your checkout, run `node simplysay.mjs setup`.

Setup looks for the agents on your computer and prints one line for each: done, needs an action or skipped. It then lists where to paste the text in chat apps. To choose agents yourself, add their names.

```sh
npx -y --allow-git=root github:Shilo/SimplySay setup codex grok
```

Start a new session afterward. Open sessions may keep their old instructions.

To see whether each agent is set up, run `status`. It changes nothing and names any file that is out of date, hidden, edited or damaged.

```sh
npx -y --allow-git=root github:Shilo/SimplySay status
```

### Steps for agents

Follow these if a person asked you to set up SimplySay.

1. **Check where you are running.** Setup changes only the computer it runs on. In a cloud or web session, offer a [project default](#project-defaults) instead. On a remote machine or in WSL, tell the person that only agents there are covered.
2. **Check for Node.js and Git** with `node --version` and `git --version`. If one is missing, ask before installing it.
3. **Run `npx -y --allow-git=root github:Shilo/SimplySay setup`.** It writes to the home folder and needs network access, so request permission to run it outside your sandbox. An error such as `EPERM` or a connection reset usually means the sandbox blocked it. Run it once, without names, unless the person chose specific agents.
4. **Read each line it prints.**
   - `done` is finished.
   - `skipped, not found` needs nothing.
   - `needs an action` says what to do. Do it if you can. If it names a file the person edited, show them the file and ask before changing or deleting it. Pass on commands only they can type, such as `/plugin`.
5. **Don't add the text anywhere else.** A second copy makes the agent read it twice. Don't write your own version of the instructions.
6. **Report briefly.** Say which agents are ready, what the person still has to do and that they need a new session. If they use a chat app, give them the place setup printed for it. Mention that `npx -y --allow-git=root github:Shilo/SimplySay remove` undoes it.

### Host support

**Tested** means the real program sent the full text to a stand-in model in a new session on Windows. **From documentation** means the host documents the route and it still needs a SimplySay session test.

| Host | Name | What you do | Where the text goes | Evidence |
| --- | --- | --- | --- | --- |
| Claude Code CLI | `claude` | Make Node.js available on Claude Code's PATH | SimplySay plugin, which adds the text when a session starts | Tested the SessionStart route in 2.1.348 with a locally installed plugin and its earlier shell hook |
| Claude desktop, local Code sessions | `claude` | Nothing if the `claude` command is installed. Otherwise run the printed `/plugin` command once | Same plugin | [From documentation](https://code.claude.com/docs/en/desktop) |
| Codex CLI | `codex` | Nothing | Marked block in `~/.codex/AGENTS.md`, or in `AGENTS.override.md` if that has text | Tested, 0.178.0 |
| Codex desktop and IDE, local sessions | `codex` | Nothing | Same file | [From documentation](https://learn.chatgpt.com/docs/agent-configuration/agents-md) |
| Gemini CLI | `gemini` | Nothing | Marked block in `~/.gemini/GEMINI.md` | Tested, 0.52.0 |
| Antigravity | `antigravity` | Nothing | Same file as Gemini CLI | [From documentation](https://antigravity.google/docs/rules/) |
| Grok Build CLI | `grok` | Nothing | `~/.grok/rules/simplysay.md` | Tested, 2.0.21 |
| Cursor and Grok Build Agents Window | `cursor` | Reload the window once | Local plugin in `~/.cursor/plugins/local/simplysay` | [From documentation](https://docs.grok.com/build/agents-window/plugins) |
| OpenCode | `opencode` | Nothing | `~/.config/opencode/simplysay.md`, named in `instructions` in `opencode.json` or `opencode.jsonc` | Tested, 2.2.6 |
| GitHub Copilot CLI | `copilot` | Nothing | `~/.copilot/instructions/simplysay.instructions.md` | Tested, 1.0.127 |
| Copilot sessions in VS Code | `copilot` | Nothing | Same file | [From documentation](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference). VS Code's separate Local agent doesn't read it |
| Devin Local and CLI | `devin` | Nothing | `~/.devin/rules/simplysay.md` | [From documentation](https://docs.devin.ai/desktop/devin-local/customizations#rule-files) |
| Kiro | `kiro` | Nothing | `~/.kiro/steering/simplysay.md` | [From documentation](https://kiro.dev/docs/steering/) |
| Cline | `cline` | Nothing | `~/.cline/rules/simplysay.md` | [From documentation](https://docs.cline.bot/customization/cline-rules) |
| Amp | `amp` | Nothing | Marked block in `~/.config/amp/AGENTS.md` | [From documentation](https://ampcode.com/docs/customize/agents-md) |
| T3 Code | None | Set up the agents it runs | Uses the normal Claude Code and Codex settings | From its source. A custom Claude home is not covered |
| Claude chat and Cowork, ChatGPT, Gemini app, Grok app | None | Paste the text yourself | Setup prints the place for each | No local setup exists |

Cloud sessions, remote machines and WSL don't see files on this computer. Run setup there, or use a [project default](#project-defaults).

Good to know:

- Setup keeps your existing text. It stops on a hand-edited SimplySay file or block and tells you which one. Save and close these files first, because a change saved by another program at the same moment can be lost.
- It follows `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME`, `GROK_HOME`, `XDG_CONFIG_HOME`, `COPILOT_HOME` and `CLINE_DIR` when they're set.
- If you start using a Codex `AGENTS.override.md` later, run setup again. Codex then ignores `AGENTS.md`, and `status` reports the text as hidden.
- Codex gets a block in `AGENTS.md` instead of a plugin hook, because Codex skips a new or changed hook until you review and trust it. See [why, and how the plugin would work](codex-plugin-hook.md).
- For OpenCode it adds `~/.config/opencode/simplysay.md` and one entry for it in the `instructions` list of your global config, because a new global `AGENTS.md` could hide your `~/.claude/CLAUDE.md`. OpenCode then records the text in each chat, so `/simplysay-stats` can tell when it was on. Setup edits the config as text, so your comments and layout stay, and `remove` takes out only its entry. If both `opencode.json` and `opencode.jsonc` exist, or setup cannot read the layout, it uses a plugin file (`plugins/simplysay.js`) instead and says so. Restart OpenCode after a change.
- Claude Code adds the text at startup, after `/clear` and after compaction. Disabling hooks or using a managed policy can stop this.
- If a project already has a SimplySay block, the agent may receive the text twice there.
- Subagents and scripted runs can also receive the text on the file routes. The text asks agents to leave reports and structured output alone.

You can also install directly through Claude Code or Gemini CLI. The Claude hook still needs Node.js. Choose one installation route per host.

```sh
claude plugin install simplysay --marketplace Shilo/SimplySay
gemini extensions install https://github.com/Shilo/SimplySay
```

### Update or remove automatic setup

Run setup again to update. This replaces the SimplySay text with the current version and leaves the rest alone.

```sh
npx -y --allow-git=root github:Shilo/SimplySay setup
npx -y --allow-git=root github:Shilo/SimplySay remove
```

Setup keeps a list of the files and folders it made in `~/.config/simplysay/setup.json`. If you set `XDG_CONFIG_HOME`, the list is in `$XDG_CONFIG_HOME/simplysay/` instead. Without names, `remove` checks every supported local route. It removes intact SimplySay blocks, and only the files and folders on that list, so folders you had before setup stay. A folder that you deleted and made again, or that is now a link, stays too. The list also keeps, for each agent, when setup turned SimplySay on and when `remove` turned it off. If setup found no SimplySay for an agent before its first setup, the list marks that first time as fresh, so `/simplysay-stats` can count earlier chats as without SimplySay. Otherwise it treats them as unknown. `/simplysay-stats` uses these times. The list holds no chat text. Setup adds each file to the list before it writes it. If you changed a folder setting such as `CODEX_HOME` after setup, `remove` still uses the paths on the list. A file with the same text that setup did not write stays, and `remove` names it. When nothing is left, `remove` deletes the list too. Only one setup or `remove` runs at a time. If one stopped, the next run cleans up after it: the old `setup.lock`, staging files, and empty folders in their place. A folder with files in it stays and is named. If the list is damaged, the next run saves it aside as `setup.json.simplysay-backup` and starts a new one. You never need to delete anything for setup to work. `status` also names SimplySay files that are not on the list, such as files from version 0.2.4, folders setup cannot prove it made, and a Claude Code profile that `CLAUDE_CONFIG_DIR` no longer points to. A list from version 0.2.5 names no Claude Code profile and no folder identity, so `remove` keeps that plugin and those folders, and names them. If you edited the text between the markers, it first saves the whole file next to the original as `.simplysay-backup`, then removes the block. The backup stays. If a marker is missing or repeated, it changes nothing and names the file and line to fix. If `remove` stops halfway, for example because Windows locked a file, `status` names the half-removed copy. Run `remove` again to finish. In Claude Code, `remove` takes away only what setup added in that profile: the marketplace, the plugin or both. If you added them yourself, `remove` tells you the command to run. Gemini CLI and Antigravity share one file when Gemini uses its default home, so removing that block affects both. Delete pasted text yourself. If you used the Gemini extension, use `gemini extensions update simplysay` or `gemini extensions uninstall simplysay`.

### The on-demand skills: `/shorter`, `/expand` and `/simplysay-stats`

Setup also installs the three on-demand skills. Claude Code gets them from its plugin. Every other agent gets one shared copy:

| Folder | Read by |
| --- | --- |
| `~/.agents/skills` | Codex, Gemini CLI, Copilot, OpenCode, Devin, Cursor, Kiro, Amp, Antigravity, Grok |
| `~/.cline/skills` | Cline |

The shared copy stays until you remove the last agent that uses it. For example, `remove codex` keeps it while Copilot still uses it. The same applies to `~/.gemini/GEMINI.md`, which Gemini CLI and Antigravity share.

- **How to call them:** type `/shorter`, `/expand` or `/simplysay-stats`. In Codex, type `$shorter`, `$expand` or `$simplysay-stats`. In Claude Code, use the plugin name if needed, for example `/simplysay:expand`. In OpenCode 2.2.6, type `/skills`, select `expand`, then submit the inserted `@expand` with any focus you want. In Gemini CLI, ask by name, for example "use the expand skill". Each copy tells the agent to run it only when you ask.
- **More detail once:** `/expand` rewrites only the last reply. With SimplySay active, it asks for the answer the agent would normally give without SimplySay. Used alone, it asks for more detail. Words after the command focus the rewrite on part of that reply. The command leaves your session settings unchanged.
- **Same text everywhere:** `/shorter` has no focus line, so it needs no `$ARGUMENTS`. Both `/shorter` and `/expand` use the words after the command as a focus ([`/shorter` test](shorter.md#one-text-for-every-agent-no-focus-line)). The `/simplysay-stats` copy asks the agent to run its own `stats.mjs` by full path. Your agent may ask before it runs. The script reads only the chat history on this computer. [Which agents it reads](stats-command.md). On Windows, setup skips the stats copy if its folder path has `$`, `` ` ``, `%`, `!` or `"`, because cmd.exe or PowerShell would change the path. Then run `npx -y --allow-git=root github:Shilo/SimplySay stats` instead.
- **Safety:** each file setup writes ends with a signature, so a later setup or `remove` can tell its own files from yours. If a folder holds a skill with the same name that setup did not write, or a copy you edited, setup and `remove` leave that folder alone, name it and carry on. Setup does not write through a link or junction.
- **Duplicates:** `status` lists same-name skills in other folders, such as `~/.claude/skills`, `~/.cursor/skills` or an OpenCode command file. Your agent may show both. Delete the copy you don't want. Version 0.2.3 also wrote `~/.cursor/skills`, `~/.kiro/skills` and `~/.config/agents/skills`. `remove` takes the signed files out of those old copies, and the folders it empties. It keeps an unsigned `LICENSE` that is not on its list, because it cannot tell who wrote it, and names it. Delete that file if you do not need it.
- **Not yet tested:** Antigravity, Grok and Cline load their copy, but no test has called the skills there yet. Kiro reads `~/.agents/skills` from version 3.7.1, so update an older Kiro. The Cursor command line program has a [known bug](https://forum.cursor.com/t/skills-in-agents-skills-are-not-loaded-by-the-cli/155358): its `/` menu does not list skills in `~/.agents/skills`. There, ask for the skill by name, for example "use the shorter skill". The Cursor app lists them.

## Install an Agent Skill

### Install one rewrite skill

If you already ran automatic setup, both commands are included. Skip this step to avoid duplicate copies.

To keep your usual session settings, copy just [`skills/expand`](../skills/expand/) or [`skills/shorter`](../skills/shorter/) from this checkout into your agent’s [skills directory](#folder-copy-or-offline-helper). Keep the folder name. For example, the project copy for Codex should contain `.agents/skills/expand/SKILL.md` and `.agents/skills/expand/LICENSE`. The local `node simplysay.mjs install` helper installs only the main skill.

Start a fresh session and ask a question. After the reply, use `$expand` in Codex or `/expand` in Claude Code. In OpenCode 2.2.6, use `/skills` and select `expand`. See the [example](expand.md#example) and [how to update or remove a copied folder](#update-or-remove).

### Cross-agent installer

From the target project, the optional [skills CLI](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) can discover the skill from GitHub and prompt for agents. The first command lists what it finds. The second installs your selection.

```sh
npx skills add Shilo/SimplySay --list
npx skills add Shilo/SimplySay --skill simplysay
```

This runs third-party software, requires repository access and can create links and a lock file. Review destinations before confirming. Add `-g` for a personal install. The CLI offers a [telemetry opt-out](https://skills.sh/docs/cli) via `DISABLE_TELEMETRY=1`. The local helper works independently of this installer.

### Folder copy or offline helper

The [Agent Skills format](https://agentskills.io/specification) keeps the metadata and instructions together at `simplysay/SKILL.md`. You can copy [that folder](../skills/simplysay/) by hand. For the optional local helper, use Node.js and run this from the SimplySay checkout. Replace the path with the **skills directory** of the destination project.

```sh
node simplysay.mjs install ../my-project/.agents/skills
```

This creates `SKILL.md` and `LICENSE` in `../my-project/.agents/skills/simplysay/`. It needs no package install, network connection or provider credentials. Pass a personal directory instead if you want the skill available across projects.

| Agent | Project directory | Personal directory |
| --- | --- | --- |
| [Codex CLI and IDE](https://learn.chatgpt.com/docs/build-skills) | `.agents/skills` | `~/.agents/skills` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills` | `~/.claude/skills` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `.agents/skills` or `.gemini/skills` | `~/.agents/skills` or `~/.gemini/skills` |
| [OpenCode](https://opencode.ai/docs/skills/) | `.agents/skills` or `.opencode/skills` | `~/.agents/skills` or `~/.config/opencode/skills` |
| [GitHub Copilot](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) | `.agents/skills` or `.github/skills` | `~/.agents/skills` or `~/.copilot/skills` |
| [Cursor / Grok Build Agents Window](https://docs.grok.com/build/agents-window/skills) | `.agents/skills` or `.cursor/skills` | `~/.agents/skills` or `~/.cursor/skills` |
| [OpenClaw](https://docs.openclaw.ai/tools/skills) | `skills` inside the agent's workspace | See the host's scope settings |

These are documented locations. Availability depends on the client, version and workspace settings. Install one copy when multiple agents share a directory. For a personal path, pass an absolute path or use `"$HOME/.agents/skills"` in PowerShell, Bash or zsh. Cloud agents may have their own filesystem or require a separate import.

### Start using the skill

After installation, open a fresh session and check the skills list. In Codex CLI, mention `$simplysay`. In Claude Code, type `/simplysay`. Elsewhere, ask the agent to load `simplysay` by name. Some agents decide when to load instructions based on the description. To supply the text from the first message onward, use [automatic setup](#automatic-setup), [plain instructions](#plain-instructions) or a [project default](#project-defaults).

## Plain instructions

Copy [the manual injection block](../README.md#manual-injection) or everything from `# SimplySay` to the end of [SKILL.md](../skills/simplysay/SKILL.md). From a local checkout, `node simplysay.mjs print` prints the body without the skill metadata.

- **One conversation** — paste it before your first request.
- **Future conversations** — add it to custom instructions or the project's prompt if that feature is available. Preserve your other instructions. Start a fresh chat to pick up changes.
- **Subagents** — a child can start with an independent context. Supply the body to a child that speaks to a person. Let an internal reviewer give its full report to the parent.

The host can impose its own message format, progress updates, instruction budget and permissions. A service with no way to supply instructions can't use this method. If you can only upload a reference document, check that the host actually reads it.

## Hosted skills and APIs

When signed in to GitHub, open a successful [main build](https://github.com/Shilo/SimplySay/actions/workflows/ci.yml?query=branch%3Amain) for the revision you want. Under **Artifacts**, choose `simplysay.zip`. The [workflow](../.github/workflows/ci.yml) attaches the checked file [without a second ZIP wrapper](https://github.com/actions/upload-artifact#upload-an-individual-file-unzipped). If the download is unavailable, build it locally.

For hosts that accept a skill ZIP with a single top-level folder, such as [Claude](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills) and the [OpenAI Skills API](https://developers.openai.com/api/docs/guides/tools-skills), zip only the clean `skills/simplysay` folder. With Python, run from this checkout and use an unused destination filename.

```sh
python -m zipfile -c simplysay.zip skills/simplysay
python -m zipfile -l simplysay.zip
```

The only files should be `simplysay/LICENSE` and `simplysay/SKILL.md`. Check the listing before uploading. Use the host's skill settings or API to add and enable it. Account permissions, tool requirements and provider charges still apply.

For any API or local model that accepts instructions, use the [body](#plain-instructions) in your application's existing instruction field. Keep it with the conversation state. When each request is independent, include it once in each request. Use a supported message role and preserve your existing application instructions. A local install alone cannot change remote requests.

## Project defaults

From this checkout, select the instruction file the host actually reads. For example, to add the body to an existing project, run

```sh
node simplysay.mjs enable ../my-project/AGENTS.md
```

| File relative to the target project | Host behavior to check |
| --- | --- |
| `AGENTS.md` | [Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md) checks `AGENTS.override.md` first in each directory. [OpenCode](https://opencode.ai/docs/instructions/) supports project instructions unless disabled. |
| `CLAUDE.md` | [Claude Code](https://code.claude.com/docs/en/memory) can also read `AGENTS.md`, depending on settings and other files. To share an existing `AGENTS.md`, import it with `@AGENTS.md` in a sibling `CLAUDE.md` if needed. |
| `GEMINI.md` | [Gemini CLI](https://geminicli.com/docs/cli/gemini-md/) allows a different context filename. Check the active configuration. |
| `.github/copilot-instructions.md` | [Copilot repository instructions](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions) apply across supported surfaces. The helper creates `.github` if necessary. |

The helper adds a marked block and preserves surrounding UTF-8 text. Review the diff and start a fresh session. For another filename or a host-specific rules format, add the body manually in that host's editor.

## Update or remove

Use the same route and scope you installed with. Save local edits before updating. Start a fresh session afterward.

| Method | Update | Remove |
| --- | --- | --- |
| Automatic setup | Run `setup` again. | Run `remove`. See [automatic setup](#update-or-remove-automatic-setup). |
| Pasted text or hosted upload | Replace the old text or upload the new version. | Remove only the pasted text or disable the hosted skill. |
| Copied folder | Compare your copy with the new file and replace it after review. | Remove the copied `SKILL.md` and `LICENSE`, then the folder if empty. |
| skills CLI | `npx skills update -p simplysay` | `npx skills remove simplysay`. For a personal install use `-g` on both commands in place of the project scope. |
| Local skill helper | Repeat `install` with the same skills directory. | `node simplysay.mjs uninstall ../my-project/.agents/skills` |
| Project default | Repeat `enable` with the same instruction file. | `node simplysay.mjs disable ../my-project/AGENTS.md` |

**Different installed skill.** The local helper keeps the skill and its license byte-for-byte identical to the source, with no extra tracking files. If a previous copy differs, `install` stops and prints its SHA-256. Compare the files and save any edits. To replace precisely the version you reviewed, repeat the command with the printed `--replace` argument. A different hash stops the write. Removal also stops on differences. Review and remove an older copy manually if necessary.

**Edited project block.** `enable` updates an intact, marked block. `disable` removes it, deleting a helper-created file only when no other content remains. For a damaged or duplicated block, inspect the file and remove only the affected SimplySay sections manually.

**File conflicts.** Work in a trusted directory and avoid concurrent edits. The helper requires regular UTF-8 files and uses a temporary hard link to publish new files. For links, use the original location or the installer that owns them. If a `.simplysay.tmp` file remains, wait for other setup commands to finish and inspect both files before removing anything.
