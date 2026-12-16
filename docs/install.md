<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Set up SimplySay

Choose one method. The same [skill file](../skills/simplysay/SKILL.md) works across providers.

| I want to… | Use |
| --- | --- |
| Install it in a supported agent | [Skills installer](#cross-agent-installer) |
| Install without downloading an installer | [Folder copy or offline helper](#folder-copy-or-offline-helper) |
| Try it in one chat or use custom instructions | [Manual injection](#plain-instructions) |
| Upload a ZIP or integrate my app | [Hosted skills and APIs](#hosted-skills-and-apis) |
| Use it by default in a project | [Project instructions](#project-defaults) |

## Install an Agent Skill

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

After installation, open a fresh session and check the skills list. In Codex CLI, mention `$simplysay`. In Claude Code, type `/simplysay`. Elsewhere, ask the agent to load `simplysay` by name. Some agents decide when to load instructions based on the description. To supply the text from the first message onward, use [plain instructions](#plain-instructions) or a [project default](#project-defaults).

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
| Pasted text or hosted upload | Replace the old text or upload the new version. | Remove only the pasted text or disable the hosted skill. |
| Copied folder | Compare your copy with the new file and replace it after review. | Remove the copied `SKILL.md` and `LICENSE`, then the folder if empty. |
| skills CLI | `npx skills update -p simplysay` | `npx skills remove simplysay`. For a personal install use `-g` on both commands in place of the project scope. |
| Local skill helper | Repeat `install` with the same skills directory. | `node simplysay.mjs uninstall ../my-project/.agents/skills` |
| Project default | Repeat `enable` with the same instruction file. | `node simplysay.mjs disable ../my-project/AGENTS.md` |

**Different installed skill.** The local helper keeps the skill and its license byte-for-byte identical to the source, with no extra tracking files. If a previous copy differs, `install` stops and prints its SHA-256. Compare the files and save any edits. To replace precisely the version you reviewed, repeat the command with the printed `--replace` argument. A different hash stops the write. Removal also stops on differences. Review and remove an older copy manually if necessary.

**Edited project block.** `enable` updates an intact, marked block. `disable` removes it, deleting a helper-created file only when no other content remains. For a damaged or duplicated block, inspect the file and remove only the affected SimplySay sections manually.

**File conflicts.** Work in a trusted directory and avoid concurrent edits. The helper requires regular UTF-8 files and uses a temporary hard link to publish new files. For links, use the original location or the installer that owns them. If a `.simplysay.tmp` file remains, wait for other setup commands to finish and inspect both files before removing anything.
