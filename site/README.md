# SimplySay showcase

Use Node 24 and run these commands at the repository root.

```sh
npm ci --prefix site
npm --prefix site run build
node --test site/check.test.mjs
npx serve dist
```

The build reads the install prompt from the first fenced block under Install in the root README. It sanitizes the 12 documents listed in guides.json and builds a text index for search. Include new guide paths in the Showcase workflow too. Other repository links open on GitHub.

The stats replay uses the maintainer's unedited Markdown output from `node skills/simplysay-stats/stats.mjs --format md`. To refresh it, review the output for privacy, save it as site/stats-YYYY-MM-DD.md and update statsDate in build.mjs. No visitor chats are accessed.

GitHub Pages uses Actions. The Showcase workflow checks site changes on pull requests and deploys on pushes to main that change a site input. The manual trigger can redeploy main. No model credentials are used in CI.

## Refresh the examples

Run `npm --prefix site run record` with a signed-in Claude Code CLI. This makes 42 model calls that use your account quota. The seven prompts are test questions written for the demo. The recorder runs each in two new sessions, with tools and slash command discovery disabled. The second session gets the SimplySay skill body as extra system instructions. Each session forks twice, once for /shorter and once for /expand. The six recorded replies are Original, SimplySay, the two SimplySay rewrites, then the two Original rewrites. The demo tests instruction text, not host command discovery. Claude Code may retain these sessions locally. Only the test prompts and returned text, model and date enter examples.json.

Review all replies before committing. The introductory Original /shorter recording was rerun once from its unchanged parent because the first reply described the recorder's disabled command discovery. Rebuild and run the tests. The first example uses the README’s Use it section as context in both sessions. Refresh only this example with `npm --prefix site run record -- --intro`. The other examples are sorted by their proportional reduction in prose words. Results can change on the next run. The stats skill excludes fenced code from prose and estimates 238 words per minute. A shorter answer can omit facts.
