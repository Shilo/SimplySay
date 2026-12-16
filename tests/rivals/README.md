# Comparison with other brevity skills

[Results and limits](../../docs/rival-comparison.md) · [Current skill](../../skills/simplysay/SKILL.md)

Recount any round without model calls:

```sh
node tests/rivals/report.mjs u3
```

| Round | What it compared |
| --- | --- |
| `r1` | Every rival on the six practice conversations |
| `r2` to `r6` | Drafts on the practice conversations |
| `h1` | Every rival and draft `d10` on six unseen conversations |
| `h2` | A second run of no skill, `bare`, Caveman, `tldr` and `d10` |
| `r8` | Drafts `d12` and `d13` on both sets |
| `f1` | Drafts `d12` and `d13` on five more unseen conversations |
| `f2` | Earlier deciding test of draft `d14` |
| `s1` | Size limits (`e2`, `e5`) against drafts from four other models, on practice tasks |
| `s2`, `s3` | Refinements and three reviewers' versions (`g1` to `g3`) |
| `s4`, `s5` | Finalists on 14 practice tasks, twice per model |
| `u1`, `u2` | Ten unseen everyday conversations. `u2` regrades with the last two finalists |
| `u3` | Eight unseen harder conversations. The current skill is `i1` |

Trials 21 and up belong to rounds `s1` to `u3` and to three ungraded checks. In `s1`, DeepSeek is incomplete because the model was unavailable.

- `cases.json` has the files, questions and checklists. The ungraded `pickup`, `preserve` and `session` checks use [these inputs](../sessions/scenarios.json).
- `observations.jsonl` has every reply shown to a reader. For `pickup`, `order` shows which files were read before and after the first turn's messages.
- `judgments.jsonl` has the grades. Letters were shuffled for each judge.
- `policies.json` has every SimplySay draft. `bare` is the previous skill.
- `run.mjs`, `drive.mjs` and `judge.mjs` ran the tests. Copy them to an empty folder outside every project, with the instruction texts in `arms/`. They use paid model accounts.

Rival texts are not copied here. These exact versions were used, without their front matter:

| Name here | Source |
| --- | --- |
| `caveman`, `ultracave` | [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman/tree/c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97/skills) |
| `adhd` | [ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd/blob/658a9d0ff51e087300d864d8fa3569426337f997/skills/i-have-adhd/SKILL.md) |
| `concise` | [o4f6bgpac3/concise](https://github.com/o4f6bgpac3/concise/blob/f9468b0fb29aac6501b21a289e58809b271783ed/skills/concise/SKILL.md) |
| `tldr` | [rodrigooler/claude-code-tldr](https://github.com/rodrigooler/claude-code-tldr/blob/7d05cf0a244920e335a36a2b668cc6c446366f1d/skills/tldr/SKILL.md) |
| `skim` | [6/skim](https://github.com/6/skim/blob/a0443093350ed16a7084263fc1ae921686356f9d/skills/skim/SKILL.md) |
| `conciseoutput` | [NTCoding/claude-skillz](https://github.com/NTCoding/claude-skillz/blob/21c61010e6081ced1eac8e45e3f788b2c4358bcf/concise-output/SKILL.md) |
| `concisemode` | [YahyaZekry/agent-skills](https://github.com/YahyaZekry/agent-skills/blob/9cad75cbc11868b5a3544b0bda4e09382f961755/skills/concise-mode/SKILL.md) |
