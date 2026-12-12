"""Recount all assistant messages using the same rules as the previous study."""

import json
import sys
from collections import Counter
from itertools import product
from pathlib import Path
from statistics import median

base = Path(__file__).resolve().parent
previous = base.parent / "sessions"
sys.path.insert(0, str(previous))
from measure import measure, models, sha, word_count

chosen = "bare"
contenders = ("bare", "trim")
archive_hash = "42c3e38abedc0fbbdfc9aa5caa9c7e63016c0313b3a2b1b1a535a07b9815b1b6"
development = ["release", "stock", "session"]
repeated = ["release", "pickup"]
other = ["hall", "pickup", "export"]


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def read(folder):
    archive = (folder / "observations.jsonl").read_text(encoding="utf8")
    if folder == base:
        assert sha(archive) == archive_hash, "The transcript archive changed"
    return [json.loads(line) for line in archive.splitlines()]


prior_cases = load(previous / "scenarios.json")
fresh = load(base / "fresh.json")
reserved = load(base / "reserved.json")
policies = load(base / "policies.json")
header = (previous / "header.txt").read_text(encoding="utf8").rstrip() + "\n\n"
assert policies["off"] == ""
assert policies["package"] == policies["bare"] and policies["loaded"] == policies["trim"]
assert not prior_cases.keys() & (fresh.keys() | reserved.keys())
assert not fresh.keys() & reserved.keys()
prior_runs = read(previous)
prior_hash = sha(json.dumps(prior_runs, ensure_ascii=False, separators=(",", ":"), sort_keys=True))
assert prior_hash == load(previous / "reviews.json")["traceHash"]
prior_rows, old, *_ = measure(prior_runs, prior_cases, load(previous / "policies.json"), header)
runs = read(base)
rows, counts, anomalies, missed, protections = measure(runs, prior_cases | fresh | reserved, policies, header)
# Keep the archived trial IDs intact. Normalize only the lookup used for pairing.
for interrupted, replacement in load(base / "retries.json").items():
    h, c, p, t = interrupted.split("-")
    original = h, c, t, p
    retry = h, c, replacement, p
    assert original not in rows
    rows[original] = rows.pop(retry)
    counts[original] = counts.pop(retry)

review = load(base / "review.json")
assert review["archive"] == archive_hash
votes = Counter()
groups = set()
for item in review["groups"]:
    h, c, t = item["host"], item["scenario"], item["trial"]
    assert (h, c) not in groups and t == ("2" if c == "change" else "1")
    groups.add((h, c))
    arms = item["arms"]
    assert len(arms) == 3 and set(arms) == {"bare", "trim", "strict"}
    assert all((h, c, t, p) in rows for p in arms)
    assert item["pick"] in ("A", "B", "C")
    votes[arms["ABC".index(item["pick"])]] += 1
assert groups == set(product(models, ["release", "change", "queue"]))
print("Reviewer preferences", dict(votes))
print(len(rows), "sessions,", sum(len(r["turns"]) for r in runs), "turns")
print("Current skill matches recorded policy:", (header + policies[chosen] + "\n") ==
      (base.parents[1] / "skills/simplysay/SKILL.md").read_text(encoding="utf8"))


def key(host, case, trial, arm):
    # Keep the original trial numbers of replacements for interrupted runs.
    if (host, case, arm) in {("flash", "session", "off"), ("flash", "stock", "telegram"), ("flash", "session", "direct")}:
        trial = "2"
    return host, case, trial, arm


# Declare the design independently of the observed answers. Different draft
# screens used different model sets. Keep the two original control repeats.
gpt = ("sol", "terra")
screen = ("brief", "budget", "core", "crisp", "direct", "lean", "limit", "micro", "nano",
          "plain", "pulse", "short", "small", "snap", "telegram", "tight", "bare", "line", "strict", "direct10", "trim")
expected = {key(h, c, "1", p) for h, c, p in product(models, development, screen)}
expected.update(product(gpt, development, ["1"], ["sms"]))
expected.update(product(["sonnet", "haiku", "terra"], development, ["1"], ["one"]))


def support(hosts, arms):
    for h, p in product(hosts, arms):
        expected.add((h, "queue", "1", p))
        expected.add((h, "change", "2", p))


support(models, ("cap", "swift", "strict", "line", "direct10"))
support(gpt, ("mini", "tiny", "note", "tenplus"))
expected.update(product(gpt, ["release", "stock"], ["1"], ["tenplus"]))
support(("sonnet", "haiku", "terra"), ["one"])
expected.update(product(models, ["release"], ["1"], ["cap", "swift"]))
expected.update(product(models, fresh, ("1", "2"), ("off", *contenders)))
expected.update(product(models, other + ["preserve"], ["1"], contenders))
expected.update(product(models, repeated, ["2"], contenders))
expected.update(product(models, fresh, ["1"], ["package", "loaded"]))
expected.update(product(models, reserved, ("1", "2"), ("off", *contenders)))
assert rows.keys() == expected, rows.keys() ^ expected
assert set(policies) == {k[3] for k in expected}


# Share controls across drafts only within the same host, task and repetition.
# Report file loads and protected copy separately.
def control(host, case, trial, arm):
    if case in fresh or case in reserved:
        k = host, case, trial, "off"
        return rows[k], counts[k]
    k = key(host, case, trial if case in repeated else "1", "off")
    return prior_rows[k], old[k]


def report(label, pairs, detail=True):
    def line(name, group):
        a, b = (sum(column, Counter()) for column in zip(*group))
        results = []
        for field in ("words", "tokens", "final", "progress", "updates", "openings",
                      "opening_words", "checkpoint", "input", "output", "reasoning"):
            delta = f" ({1 - b[field] / a[field]:.1%})" if field in ("words", "tokens") else ""
            results.append(f"{a[field]}->{b[field]}{delta}")
        wins = [sum(y[field] * 4 <= x[field] for x, y in group) for field in ("words", "tokens")]
        fewer = sum(y["words"] < x["words"] for x, y in group)
        print(name, f"{fewer}/{len(group)}", *wins, *results, sep=" | ")

    groups = {}
    for h, c, t, arm in pairs:
        _, before = control(h, c, t, arm)
        after = (old if arm == "minimal" else counts)[h, c, t, arm]
        groups.setdefault(h, []).append((before, after))
    if detail:
        for host, group in groups.items():
            line(host, group)
    line(label, [p for group in groups.values() for p in group])


print("Words shorter | 75% words | 75% tokens | words | tokens | final | progress | updates | "
      "openings | opening words | checkpoints | input | output | reasoning where reported")
screens = {}
for arm in sorted(policies.keys() - {"package", "loaded", "off"}):
    for cases, label in ((development, "screen"), (fresh, "support")):
        group = []
        for k in sorted(rows):
            h, c, t, p = k
            if c in cases and p == arm and key(h, c, "2" if c == "change" else "1", p) == k:
                group.append(k)
        if group:
            screens[arm, label] = group
            report(label + " / " + arm, group, False)

def original_pairs(arm):
    return list(product(models, development + other, ["1"], [arm])) + list(
        product(models, repeated, ["2"], [arm])
    )


def initial_pairs(arm):
    return original_pairs(arm) + list(product(models, fresh | reserved, ["1", "2"], [arm]))


def compare_turns(pairs):
    def totals(turn):
        blocks = (word_count(e["text"]) for e in turn["trace"] if "text" in e)
        return tuple(map(sum, zip(*blocks)))

    changes = Counter()
    both = 0
    for k in pairs:
        run, before = control(*k)
        both += all(counts[k][field] * 4 <= before[field] for field in ("words", "tokens"))
        for i, (a, b) in enumerate(zip(run["turns"], rows[k]["turns"], strict=True), 1):
            left, right = totals(a), totals(b)
            if right[0] >= left[0]:
                print("Turn without word savings", k, i, left, "->", right)
            for name, x, y in zip(("words", "tokens"), left, right, strict=True):
                changes[name, "shorter" if y < x else "longer" if y > x else "equal"] += 1
    print("Matched turns", dict(changes))
    print("Conversations saving at least 75% in both measures:", both)


for arm in ("minimal", *contenders):
    report("Original tasks / " + arm, original_pairs(arm))
for arm in ("package", "loaded"):
    report("File load / " + arm, product(models, fresh, ["1"], [arm]))
report("Same tasks as file load / " + chosen, product(models, fresh, ["1"], [chosen]))
for arm in contenders:
    report("Support / " + arm, product(models, fresh, ["1", "2"], [arm]))
for arm in contenders:
    for trials in (["1"], ["2"], ["1", "2"]):
        report("Reserved / " + arm + " / " + "+".join(trials),
               product(models, reserved, trials, [arm]), len(trials) == 2)
    combined = initial_pairs(arm)
    report("All initial instructions / " + arm, combined)
    if arm == chosen:
        print("User turns per condition:", sum(len(rows[k]["turns"]) for k in combined))
        compare_turns(combined)
        for case in dict.fromkeys(k[1] for k in combined):
            report("Task / " + case, [k for k in combined if k[1] == case], False)
        for metric in ("words", "tokens"):
            changes = []
            for h, c, t, p in combined:
                before = control(h, c, t, p)[1][metric]
                changes.append(1 - counts[h, c, t, p][metric] / before)
            print(metric, f"median {median(changes):.1%}, min {min(changes):.1%}, max {max(changes):.1%}",
                  "at least 50%:", sum(x >= 0.5 for x in changes))
print("Unexpected tools or reads", anomalies)
print("Missing or misplaced checkpoints", missed)
print("Protected output flags", protections)
print("Check transcripts against each task's requirements before interpreting reductions.")

if sys.argv[1:]:
    if sys.argv[1:] not in (["--write-docs"], ["--check-docs"]):
        raise SystemExit("Usage: report.py [--write-docs | --check-docs]")
    from examples import publish

    publish(base.parents[1] / "docs/benchmarks", sys.argv[1] == "--write-docs",
            prior_cases | fresh | reserved, initial_pairs(chosen), control, rows, counts,
            screens, prior_runs, runs)
