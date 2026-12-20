"""Stage only the portable package, setup checks and saved evidence for replay."""
import shutil
import sys
from pathlib import Path

source = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Usage: python tools/stage-checks.py <new-external-directory>")
stage = Path(sys.argv[1]).resolve()
markers = (".git", "AGENTS.md", "AGENTS.override.md", "CLAUDE.md", "CLAUDE.local.md", "GEMINI.md")
if stage == source or source in stage.parents:
    raise SystemExit("Choose a directory outside the checkout.")
for parent in stage.parents:
    if any((parent / name).exists() for name in markers):
        raise SystemExit(f"Choose a directory outside the project or instruction tree at {parent}.")

# Keep unexpected package files visible as a failure, without copying them.
for folder, expected in (("skills", ["expand", "shorter", "simplysay", "simplysay-stats"]), ("skills/simplysay", ["LICENSE", "SKILL.md"]), ("skills/expand", ["LICENSE", "SKILL.md"]), ("skills/shorter", ["LICENSE", "SKILL.md"]), ("skills/simplysay-stats", ["LICENSE", "SKILL.md", "stats.mjs"])):
    path = source / folder
    if path.is_symlink() or sorted(item.name for item in path.iterdir()) != expected:
        raise SystemExit(f"Expected only {', '.join(expected)} in {folder}.")

# Never include repository instructions, model runners, profiles or live results.
files = [
    "LICENSE",
    "README.md",
    "skills/simplysay/LICENSE",
    "skills/simplysay/SKILL.md",
    "skills/expand/LICENSE",
    "skills/expand/SKILL.md",
    "skills/shorter/LICENSE",
    "skills/shorter/SKILL.md",
    "skills/simplysay-stats/LICENSE",
    "skills/simplysay-stats/SKILL.md",
    "skills/simplysay-stats/stats.mjs",
    ".claude-plugin/marketplace.json",
    ".claude-plugin/plugin.json",
    "gemini-extension.json",
    "package.json",
    "simplysay.mjs",
    "tests/setup.test.mjs",
    "tests/stats/stats.test.mjs",
    "tests/sol/report.mjs",
    "tests/sol/observations.json",
    "tests/sol/cases.json",
    "tests/sol/artifacts.json",
    "tests/isolated/report.py",
    "tests/isolated/cases.json",
    "tests/isolated/development.json",
    "tests/isolated/observations.json",
    "tests/isolated/reviews.json",
    "tests/sessions/report.py",
    "tests/sessions/measure.py",
    "tests/sessions/blind.py",
    "tests/sessions/observations.jsonl",
    "tests/sessions/scenarios.json",
    "tests/sessions/header.txt",
    "tests/sessions/policies.json",
    "tests/sessions/reviews.json",
    "tests/compression/report.py",
    "tests/compression/examples.py",
    "tests/compression/observations.jsonl",
    "tests/compression/fresh.json",
    "tests/compression/reserved.json",
    "tests/compression/policies.json",
    "tests/compression/retries.json",
    "tests/compression/review.json",
]
for page in ("change", "desk", "drafts", "export", "hall", "pickup", "preserve",
             "preview", "queue", "release", "session", "stock"):
    files.append(f"docs/benchmarks/{page}.md")
for name in files:
    path = source / name
    if path.resolve() != path or not path.is_file():
        raise SystemExit(f"Expected a regular file at {name}.")
stage.mkdir(parents=True, exist_ok=False)
for name in files:
    target = stage / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / name, target)
print(stage)
