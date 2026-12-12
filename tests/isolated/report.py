"""Recompute word counts, reference tokens and host usage from saved chat. No inference."""
import hashlib
import json
import re
from pathlib import Path

import tiktoken

here = Path(__file__).resolve().parent
read = lambda name: (here / name).read_text(encoding="utf-8")
load = lambda name: json.loads(read(name))
sha = lambda text: hashlib.sha256(text.encode()).hexdigest()
codec = tiktoken.get_encoding("o200k_base")
cases = load("cases.json")
data = load("observations.json")
body = read("../../skills/simplysay/SKILL.md").split("\n---\n", 1)[1].strip()
models = {"sol": "gpt-6.2-sol", "flash": "opencode-go/deepseek-v4.1-flash", "haiku": "claude-haiku-5-5"}
assert sha(body) == data["policyHash"], "the current policy differs from the tested version"
print(f"Skill body: {len(codec.encode(body))} reference tokens")
rows = {}
for row in data["runs"]:
    key = (row["host"], row["id"], row["mode"])
    assert key not in rows and row["messages"]
    assert row["id"] in cases[row["group"]]
    assert row["model"] == models[row["host"]]
    assert row["effort"] == ("high" if row["host"] == "sol" else "low")
    assert row["mode"] in ("on", "off")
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


def counts(row):
    messages = [visible(s) for s in row["messages"]]
    words = lambda strings: sum(any(c.isalnum() for c in word) for s in strings for word in s.split())
    return (words(messages), sum(len(codec.encode(s)) for s in messages),
            row["outputTokens"], row["inputTokens"], words(messages[:-1]))


def show(label, pairs):
    a, b = [[sum(values) for values in zip(*(counts(p[side]) for p in pairs))] for side in (0, 1)]
    fmt = [f"{x} -> {y}" + (f" ({y/x-1:+.1%})" if x else "") for x, y in zip(a, b)]
    print(f"{label:12} {len(pairs):2} | " + " | ".join(fmt))


print("Host        pairs | words | reference tokens | reported output | reported input | progress words")
for group in ("practice", "evaluation", "workflow", "evaluation+workflow", "practice+evaluation+workflow"):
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
        elif scenario == "depth":
            assert all(s in result for s in ("50", "19", "110", "17."))
        elif scenario == "handoff":
            assert all(s in result.lower() for s in ("alpha", "beta", "gamma", "delta", "decimal", "string"))
print("Preservation checks passed. Review explanations and handoffs separately for meaning.")
