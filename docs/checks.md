<a href="../README.md"><img src="brand/favicon.svg" align="right" width="40" height="40" alt="SimplySay home"></a>

# Check a change without model calls

[CI](../.github/workflows/ci.yml) verifies setup on Windows and Linux. It uses read-only repository access and needs no model credentials. The portable skill itself needs neither Node.js nor Python.

## Replay the one-reply expansion tests

From the checkout root, run `node tests/realuse/report-expand.mjs`. The [saved comparisons](expand.md#final-comparison) cover `/expand` with and without SimplySay. This optional replay uses no model calls. Its files are outside the staged package.

## Stage outside the checkout

Use a new directory outside any repository or instruction tree. From this checkout, run the [staging helper](../tools/stage-checks.py) with that absolute destination. For example, on Linux or macOS, use an unused path under `/tmp`.

```sh
python tools/stage-checks.py /tmp/simplysay-check
cd /tmp/simplysay-check
```

In PowerShell, for example, use

```powershell
$stage = Join-Path ([System.IO.Path]::GetTempPath()) "simplysay-check"
python tools/stage-checks.py $stage
if ($LASTEXITCODE -eq 0) { Set-Location -LiteralPath $stage }
```

Only continue if staging succeeded and you're inside the new folder. The helper rejects an existing destination and checks ancestors for project instructions. It stages a fixed list of files, excluding repository instructions, live runners and profiles. Any instruction files created by the setup tests are synthetic fixtures inside this temporary directory.

## Run the checks

CI uses Node.js 24 and Python 3.12. From the external directory, run

```sh
node --test tests/setup.test.mjs
python -m zipfile -c simplysay.zip skills/simplysay
python -m zipfile -l simplysay.zip
node tests/sol/report.mjs
```

The [setup tests](../tests/setup.test.mjs) check the package, installation, removal, edit conflicts and upgrades. They also check that the [copyable instructions](../README.md#manual-injection), printed text and generated project-default block match the skill body. CI checks the ZIP contains just `simplysay/` with its unchanged `SKILL.md` and `LICENSE`. The [Sol replay](../tests/sol/report.mjs) checks saved responses and artifact inventories. Its version comparison is informational because the measured draft can differ from the current skill.

For the [single-prompt](../tests/isolated/README.md) and [session](../tests/sessions/README.md) replays, use an isolated Python environment with assertions enabled. CI runs these on Linux. For a local replay with `uv`, stay in the external directory and run

```sh
uv run --no-project --with tiktoken==0.14.0 python tests/isolated/report.py
uv run --no-project --with tiktoken==0.14.0 python tests/sessions/report.py
uv run --no-project --with tiktoken==0.14.0 python tests/compression/report.py --check-docs
```

The first run can fetch packages and the tokenizer vocabulary. These checks validate the archived inputs, traces and review pairings. The last command also rebuilds the [published transcripts and draft results](benchmarks/) in memory and checks them against the staged pages. Read flagged omissions and failures alongside the results. A successful replay doesn't establish the quality of new wording or prove automatic activation in any client.
