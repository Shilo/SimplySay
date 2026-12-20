# SimplySay showcase

Use Node 24 and run these commands at the repository root.

```sh
npm ci --prefix site
npm --prefix site run build
node --test site/check.test.mjs
npx serve dist
```

The build sanitizes all tracked Markdown and creates an index and one file per document. Run `git add` on new documents before building. The README and stats come from the checkout. The stats panel summarizes the published maintainer snapshot. It cannot read visitors' chats.

To publish, select **GitHub Actions** in Settings → Pages. The Showcase workflow checks pull requests and deploys the static artifact from main. No model credentials are used in CI.

## Refresh the examples

Run `npm --prefix site run record` with a signed-in Claude Code CLI. This makes 18 model calls that use your account quota. The six prompts are test questions written for the demo. The recorder runs each in two new sessions, with tools and slash command discovery disabled. The second session gets the SimplySay skill body as extra system instructions. The follow-up resumes that session with /shorter and its full skill instructions. The demo tests instruction text, not host command discovery. Claude Code may retain these sessions locally. Only the test prompts and returned text, model and date enter examples.json.

Review all replies before committing. Rebuild and run the tests. The first example has the largest proportional reduction in prose words. Results can change on the next run. The stats skill excludes fenced code from prose and estimates 238 words per minute. A shorter answer can omit facts.
