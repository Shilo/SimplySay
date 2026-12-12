import hashlib
import json
import random
import sys
from pathlib import Path

base = Path(__file__).resolve().parent
data = (base / "observations.jsonl").read_text(encoding="utf8")
runs = [json.loads(l) for l in data.splitlines()]
cases = json.loads((base / "scenarios.json").read_text(encoding="utf8"))


def pair(row):
    return row["scenario"], row["host"], row["trial"]


def side(row):
    return {
        str(i + 1): [
            e["text"] if "text" in e else "[" + e["tool"] + " " + ",".join(e["names"]) + "]"
            for e in t["trace"]
        ]
        for i, t in enumerate(row["turns"])
    }


def sha(s):
    return hashlib.sha256(s.encode()).hexdigest()


def canonical(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def compare(name, arms, categories, trial="1"):
    selected = [
        r
        for r in runs
        if r["arm"] in arms and r["scenario"] in categories and (not trial or r["trial"] == trial)
    ]
    assert len(selected) == len(arms) * len(categories) * 5 * (1 if trial else 2)
    rng = random.Random(82)
    pairs = sorted({pair(r) for r in selected})
    rng.shuffle(pairs)
    groups = []
    for i, key in enumerate(pairs):
        responses = sorted([r for r in selected if pair(r) == key], key=lambda r: r["arm"])
        rng.shuffle(responses)
        groups.append(
            {
                "no": i + 1,
                "key": list(key),
                "arms": [r["arm"] for r in responses],
                "digest": sha(canonical([cases[key[0]], responses])),
                "answers": [side(r) for r in responses],
            }
        )
    for reverse in range(2):
        render = []
        for g in groups:
            order = list(reversed(g["answers"])) if reverse else g["answers"]
            render.append({"no": g["no"], "task": g["key"][0], **dict(zip("ABC", order))})
        if reverse:
            render.reverse()
        output = {"tasks": {k: cases[k] for k in categories}, "sessions": render}
        Path(f"{name}{reverse}.json").write_text(
            json.dumps(output, ensure_ascii=False, indent=1), encoding="utf8"
        )
    for g in groups:
        del g["answers"]
    return groups


if __name__ == "__main__":
    definitions = {
        "decision": (["off", "compact", "focus"], ["release", "pickup"]),
        "check": (["off", "minimal", "package"], ["export"]),
    }
    for name in sys.argv[1:]:
        print(name)
        pairs = compare(name, *definitions[name])
        Path(name + "-key.json").write_text(json.dumps(pairs, indent=2), encoding="utf8")
