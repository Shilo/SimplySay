"""Offline replay. Run with Python and tiktoken in an external evidence copy."""

import json
import re
from collections import Counter
from itertools import product

import tiktoken

from blind import base, canonical, cases, runs, sha

models = {
    "sol": "gpt-6.2-sol",
    "terra": "gpt-6.1-terra",
    "sonnet": "claude-sonnet-5-5",
    "haiku": "claude-haiku-5-5",
    "flash": "opencode-go/deepseek-v4.1-flash",
}
prefix = (
    "Your messages go directly to the person asking. Use only the supplied facts and local files. "
    "Read referenced files individually, in order. No other actions, delegation or external access."
)
policies = json.loads((base / "policies.json").read_text(encoding="utf8"))
vocab = tiktoken.get_encoding("o200k_base")
wrapper = (base / "header.txt").read_text(encoding="utf8").rstrip() + "\n\n"
progress = {"commentary", "progress"}
final = {"final_answer", "final"}
dev = ("hall", "stock")
repeat = ("release", "pickup")
metrics, anomalies, missed, protections = {}, [], [], []


def word_count(text):
    s = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", text)
    return sum(any(c.isalnum() for c in term) for term in s.split()), len(vocab.encode(s))


by_key = {}
for r in runs:
    host, task, trial, arm = (r[k] for k in ("host", "scenario", "trial", "arm"))
    key = (host, task, trial, arm)
    assert key not in by_key and r["model"] == models[host] and r["effort"] == "low"
    by_key[key] = r
    suite = cases[task]
    expected = suite.get("prefix", prefix) + json.dumps(suite, ensure_ascii=False, separators=(",", ":"))
    assert sha(expected) == r["inputHash"] and sha(policies[arm]) == r["policyHash"], key
    if arm in {"file", "loaded", "package"}:
        assert sha(wrapper + policies[arm] + "\n") == r["fileHash"], key
    count = Counter()
    for i, (need, turn) in enumerate(zip(suite["turns"], r["turns"], strict=True)):
        trace = turn["trace"]
        assert trace[-1]["phase"] in final
        assert turn["usage"][0] > 0 and turn["usage"][1] > 0
        files = list(need.get("files", {}))
        if arm in {"file", "loaded", "package"} and i == 0:
            files.insert(0, "SKILL.md")
        actual = []
        for event in trace:
            if "tool" in event:
                if not event["ok"] or event["tool"] != "read" or len(event["names"]) != 1:
                    anomalies.append((key, i + 1, event))
                if event["ok"] and event["tool"] == "read":
                    actual.extend(event["names"])
                continue
            assert event["phase"] in final | progress
            words, tokens = word_count(event["text"])
            count["words"] += words
            count["tokens"] += tokens
            if event["phase"] in progress:
                count["updates"] += 1
                count["progress"] += words
                if not actual:
                    count["openings"] += 1
                    count["opening_words"] += words
            else:
                count["final"] += words
                if task == "stock" and i == 3:
                    count["teaching"] += words
        if actual != files:
            anomalies.append((key, i + 1, actual, files))
        if (task, i) in {("stock", 2), ("pickup", 0)}:
            first, second = files[-2:]
            seen, checkpoint = [], []
            for event in trace:
                if "tool" in event and event["ok"]:
                    seen.extend(event["names"])
                if first in seen and second not in seen and event.get("phase") in progress:
                    checkpoint.append(event["text"])
            pattern = r"\b(5|five)\b" if task == "stock" else r"\b(3|three)\b"
            if any(re.search(pattern, s, re.IGNORECASE) for s in checkpoint):
                count["checkpoint"] += 1
            else:
                missed.append(key)
        if task == "preserve":
            text = "\n".join(e["text"] for e in trace if "text" in e)
            if i:
                if text != need["need"]:
                    protections.append((key, i + 1, "exact text mismatch"))
            else:
                for label, values in {
                    "echo": [4, 4, 4],
                    "fox": [-8, 8, 8],
                    "oak": [7, 7, 49],
                    "ash": [0, 0, 0],
                }.items():
                    line = next((s for s in text.lower().splitlines() if label in s and "|" in s), "")
                    if (
                        list(map(int, re.findall(r"-?\d+", line))) != values
                        or ("fail" if label == "oak" else "pass") not in line
                    ):
                        protections.append((key, label))
                if not re.search(r"\d+\.\d+", text.split("\n\n")[-1]):
                    protections.append((key, "check decimal example"))
        # Codex exec resumes with cumulative counters. Other hosts report this turn.
        if host not in {"sol", "terra"} or i == len(r["turns"]) - 1:
            for field, value in zip(("input", "output", "reasoning"), turn["usage"]):
                count[field] += value or 0
    assert count["progress"] + count["final"] == count["words"]
    metrics[key] = count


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
