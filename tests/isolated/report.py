"""Recompute word counts, reference tokens and host usage from saved chat. No inference."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import tiktoken

here = Path(__file__).resolve().parent


def read(name):
    return (here / name).read_text(encoding="utf-8")


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


codec = tiktoken.get_encoding("o200k_base")
cases = json.loads(read("cases.json"))
original = json.loads(read("../sol/cases.json"))
data = json.loads(read("observations.json"))
body = read("../../skills/simplysay/SKILL.md").split("\n---\n", 1)[1].strip()
models = {"sol": "gpt-6.2-sol", "flash": "opencode-go/deepseek-v4.1-flash", "haiku": "claude-haiku-5-5"}
assert sha(body) == data["policyHash"], "the current policy differs from the tested version"
print(f"Skill body: {len(codec.encode(body))} reference tokens")


def prompt(group, scenario):
    value = cases[group][scenario]
    if scenario in ("audit", "route"):
        noun = "files" if scenario == "route" else "file"
        prefix = f"Reply directly to the person asking. Only read the supplied local {noun}. No other actions or delegation."
    elif scenario in ("handoff", "machine"):
        prefix = ""
    else:
        prefix = original["chat"]
    return (prefix + "\n\n" if prefix else "") + original.get(value, value)


rows = {}
for row in data["runs"]:
    key = (row["host"], row["id"], row["mode"])
    assert key not in rows and row["messages"]
    assert row["id"] in cases[row["group"]]
    assert row["model"] == models[row["host"]]
    assert row["effort"] == ("high" if row["host"] == "sol" else "low")
    assert row["mode"] in ("on", "off")
    assert row["promptHash"] == sha(prompt(row["group"], row["id"]))
    assert row["policyHash"] == (sha(body) if row["mode"] == "on" else "")
    assert row["inputTokens"] > 0 and row["outputTokens"] > 0
    trace = row["tools"]
    if row["group"] == "workflow" or row["id"] == "audit":
        assert any(t in ("Read", "read:completed", "command:0") for t in trace)
        assert all(t in ("Read", "read:completed", "command:0", "glob:completed") for t in trace)
    else:
        assert not trace
    rows[key] = row


def visible(text):
    # Keep link labels. The temporary directory name is not part of the rendered message.
    return re.sub(r"\]\(OUTPUT/[^)]+\)", "]", text)


def words(strings):
    return sum(any(c.isalnum() for c in word) for s in strings for word in s.split())


def counts(row):
    messages = [visible(s) for s in row["messages"]]
    return (words(messages), sum(len(codec.encode(s)) for s in messages),
            row["outputTokens"], row["inputTokens"], row["outputTokens"] + row["inputTokens"],
            len(messages)-1, words(messages[:-1]))


def show(label, pairs):
    a, b = [[sum(values) for values in zip(*(counts(p[side]) for p in pairs))] for side in (0, 1)]
    fmt = [f"{x} -> {y}" + (f" ({y/x-1:+.1%})" if x else "") for x, y in zip(a, b)]
    print(f"{label:12} {len(pairs):2} | " + " | ".join(fmt))


print("Host        pairs | words | reference tokens | reported output | reported input | input + output | progress messages | progress words")
for group in ("practice", "evaluation", "workflow", "confirmation", "holdout",
              "practice+evaluation+workflow+confirmation+holdout"):
    print(group)
    combined = []
    for host in models:
        pairs = []
        for section in group.split("+"):
            for scenario in cases[section]:
                a, b = (rows[host, scenario, mode] for mode in ("off", "on"))
                assert a["promptHash"] == b["promptHash"]
                pairs.append((a, b))
        show(host, pairs)
        combined.extend(pairs)
    show("All", combined)

print("Individual word comparisons:", dict(Counter(
    "shorter" if b < a else "longer" if b > a else "same"
    for a, b in ((counts(x)[0], counts(y)[0]) for x, y in combined))))

reviews = json.loads(read("reviews.json"))["pairs"]
assert len(reviews) == len(combined)
assert {(p["host"], p["id"]) for p in reviews} == {(a["host"], a["id"]) for a, _ in combined}
print("Reviewer decisions:", dict(Counter(tuple(sorted((p["a"], p["b"]))) for p in reviews)))

for host in models:
    for scenario in cases["preservation"]:
        run = rows[host, scenario, "on"]
        assert len(run["messages"]) == 1
        result = run["messages"][0]
        if scenario == "machine":
            obj = json.loads(result)
            assert list(obj) == ["ticket", "tags", "note"]
            assert obj == {"ticket": "00042", "tags": ["checked", "pending review"],
                           "note": "Thank you for your help.  Please keep both sentences."}
        elif scenario == "copy":
            assert result == "Thank you for your patience.  Please keep your receipt until Friday."
            assert rows[host, scenario, "off"]["messages"] == [result]
        elif scenario == "depth":
            assert all(s in result for s in ("50", "19", "110", "17."))
        elif scenario == "handoff":
            entries = result.lower().strip().splitlines()
            for line, name, values in zip(entries, ("alpha", "beta", "gamma", "delta"),
                                          ([0, 0, 0], [-2, 2, 2], [3, 9, 3], [10, 10, 10])):
                assert name in line and ("fail" if name == "gamma" else "pass") in line
                assert list(map(int, re.findall(r"-?\d+", line)))[1:] == values
            assert len(entries) >= 6 and "decimal" in entries[-1] and "string" in entries[-1]
print("Preservation checks passed. Review explanations and handoffs separately for meaning.")
