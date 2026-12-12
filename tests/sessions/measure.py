"""Shared checks for externally collected whole-session trials."""

import hashlib
import json
import re
from collections import Counter

import tiktoken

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
vocab = tiktoken.get_encoding("o200k_base")
progress = {"commentary", "progress"}
final = {"final_answer", "final"}


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def word_count(text):
    s = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", text)
    return sum(any(c.isalnum() for c in term) for term in s.split()), len(vocab.encode(s))


def measure(runs, cases, policies, wrapper):
    metrics, anomalies, missed, protections = {}, [], [], []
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
    return by_key, metrics, anomalies, missed, protections
