"""Offline replay. Run with Python and tiktoken in an external evidence copy."""

import json
import re
from collections import Counter
from itertools import product

from blind import base, canonical, cases, runs, sha
from measure import measure, models, word_count

policies = json.loads((base / "policies.json").read_text(encoding="utf8"))
wrapper = (base / "header.txt").read_text(encoding="utf8").rstrip() + "\n\n"
dev = ("hall", "stock")
repeat = ("release", "pickup")
by_key, metrics, anomalies, missed, protections = measure(runs, cases, policies, wrapper)


# Only the first Flash eight-turn control did not produce a completed trace.
# Keep the actual retry number in the archive and pair it explicitly.
def key_for(host, task, trial, arm):
    if (host, task, arm) == ("flash", "session", "off"):
        trial = "2"
    return host, task, trial, arm


def compare(tasks, arm, trials=("1",), verbose=True):
    def pairs(hosts):
        return [
            (metrics[key_for(h, t, n, "off")], metrics[h, t, n, arm])
            for h, t, n in product(hosts, tasks, trials)
            if n == "1" or t in repeat
        ]

    def line(label, comparisons):
        a, b = (sum(side, Counter()) for side in zip(*comparisons))
        x = [
            f"{a[m]}->{b[m]}"
            + (f" ({1 - b[m] / a[m]:.1%})" if a[m] and m in ("words", "tokens") else "")
            for m in [
                "words",
                "tokens",
                "final",
                "progress",
                "updates",
                "openings",
                "opening_words",
                "checkpoint",
                "input",
                "output",
                "reasoning",
                "teaching",
            ]
        ]
        n = sum(y["words"] < z["words"] for z, y in comparisons)
        print(label, f"{n}/{len(comparisons)}", *x, sep=" | ")

    if verbose:
        for host in models:
            line(host, pairs([host]))
    line(arm + " " + "+".join(tasks), pairs(models))


assert policies["off"] == ""
assert policies["file"] == policies["focus"] and policies["loaded"] == policies["final"]
assert policies["package"] == policies["minimal"]
assert len(runs) == 340, len(runs)
for h, p in product(models, ("compact", "clear", "focus", "plain", "final", "minimal")):
    assert (h, "preserve", "1", p) in metrics
print(len(runs), "sessions,", sum(len(r["turns"]) for r in runs), "turns")
print(
    "Shorter sessions | words | reference tokens | final words | progress words | updates | openings | opening words | checkpoints | input | output | reasoning (if reported) | teaching"
)
for policy in sorted(set(policies) - {"file", "loaded", "package", "off"}):
    compare(dev, policy, verbose=False)
for policy in ("compact", "clear", "focus", "plain", "final", "minimal"):
    compare(repeat, policy, ("1",) if policy in {"clear", "plain"} else ("1", "2"), verbose=False)
compare(("gallery",), "file", verbose=False)
compare(dev + repeat, "final", ("1", "2"), verbose=False)
compare(("export",), "final", verbose=False)
compare(("export",), "loaded", verbose=False)
compare(("export",), "minimal", verbose=False)
compare(("export",), "package")
compare(dev + repeat + ("export",), "minimal", ("1", "2"))
chosen = [
    (k, v) for k, v in metrics.items() if k[3] == "minimal" and k[1] not in {"preserve", "session"}
]
for m in ("words", "tokens"):
    changes = sorted(1 - v[m] / metrics[k[:3] + ("off",)][m] for k, v in chosen)
    print(
        m,
        "median %.1f%%" % (100 * changes[len(changes) // 2]),
        "at least 50%, 75%:",
        [sum(x >= t for x in changes) for t in (0.5, 0.75)],
    )
for label, total in (("first six", dev + repeat), ("all", dev + repeat + ("export",))):
    pairs = [(metrics[k[:3] + ("off",)], v) for k, v in chosen if k[1] in total]
    print(
        label,
        "total reported input plus output",
        [sum(c["input"] + c["output"] for c in side) for side in zip(*pairs)],
    )
print("Separate eight-turn session")
for arm in ("off", "minimal", "package"):
    if arm != "off":
        compare(("session",), arm)
    halves = [0, 0]
    for host in models:
        for i, turn in enumerate(by_key[key_for(host, "session", "1", arm)]["turns"]):
            halves[i // 4] += sum(word_count(e["text"])[0] for e in turn["trace"] if "text" in e)
    print(arm, "words for turns 1-4 and 5-8", halves)
compare(dev + repeat + ("export", "session"), "minimal", ("1", "2"))
compare(("export", "session"), "package")
print("Tool anomalies", anomalies)
print("Missing requested checkpoint", missed)
print("Protection flags", protections)
review = json.loads((base / "reviews.json").read_text(encoding="utf8"))
assert sha(canonical(runs)) == review["traceHash"], "Transcript archive changed"
for name, records in review["groups"].items():
    for verdict in review["assessments"][name]:
        assert verdict["version"] in (0, 1) and len(verdict["preferred"]) == len(records)
        assert all(re.fullmatch(r"A?B?C?", x) and x for x in verdict["preferred"])
    for item in records:
        task, host, trial = item["key"]
        rows = [by_key[host, task, trial, arm] for arm in item["arms"]]
        assert sha(canonical([cases[task], rows])) == item["digest"], (name, item["no"])
print("Review inputs match. Inspect messages for meaning, correctness and clarity.")
