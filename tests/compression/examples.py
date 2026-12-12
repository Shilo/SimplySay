"""Render the checked benchmark records as browsable GitHub Markdown."""

import re
from collections import Counter

from measure import models, prefix, progress, word_count

titles = {
    "hall": "Opening the theatre",
    "release": "Approving mobile checkout",
    "pickup": "Collecting loan chairs",
    "stock": "Covering a cup shortage",
    "export": "Checking the mailing list",
    "session": "Planning the school fair",
    "queue": "Recovering a draft offline",
    "change": "Fixing an outdated address",
    "desk": "Returning a library laptop",
    "preview": "Publishing a website banner",
    "preserve": "Keeping exact text and internal reports",
}
labels = {"off": "Without SimplySay", "bare": "With SimplySay", "package": "Read from file"}
nav = "[All benchmarks](README.md) · [Method and limits](../compression-results.md) · [Replay](../../tests/compression/README.md)"


def quote(text, exact=False):
    if exact:
        return f"````text\n{text}\n````"
    # Render the link labels the counter saw, without linking to synthetic files.
    text = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", text)
    return "\n".join(("> " + line).rstrip() for line in text.splitlines())


def messages(turn, exact):
    events = turn["trace"]
    words, tokens = map(sum, zip(*(word_count(e["text"]) for e in events if "text" in e)))
    yield f"{words:,} word{'s' if words != 1 else ''} · {tokens:,} token{'s' if tokens != 1 else ''}"
    for e in events:
        if "tool" in e:
            files = " ".join(f"`{x}`" for x in e["names"])
            yield f"*{e['tool'].capitalize()} {files or '(no filename recorded)'}{' · failed' if not e['ok'] else ''}*"
        else:
            phase = "Progress" if e["phase"] in progress else "Answer"
            yield f"*{phase}*\n\n{quote(e['text'], exact)}"


def case_page(case, task, groups, sources):
    yield f"# {titles[case]}"
    yield nav
    if case == "preserve":
        yield "These separate checks cover a handoff, exact JSON and repeated copy. They do not count toward the reduction."
    else:
        yield ("Each row covers a full conversation. Counts include progress and answers. "
               "Compare each turn with the requirements below, including missed checks.")
    intro = ["<details><summary>Questions, files and grading notes</summary>",
             "Every run received this instruction before the first question.",
             quote(task.get("prefix", prefix))]
    for i, t in enumerate(task["turns"], 1):
        exact = case == "preserve" and i > 1
        intro.append(f"**Question {i}**\n\n{quote(t['ask'], exact)}")
        for name, content in t.get("files", {}).items():
            intro.append(f"`{name}`\n\n{quote(content)}")
        intro.append("**Grading note**\n\n" + quote(t["need"], exact))
    yield "\n\n".join(intro + ["</details>"])

    headings = ["| Run | Instructions | Words | Tokens | Progress words | Final words | Updates | Source |",
                "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |"]
    for name, records in groups:
        for run, m in records:
            headings.append(f"| [{name.title()}](#{name.replace(' ', '-')}) | {labels[run['arm']]} "
                            f"| {m['words']} | {m['tokens']} | {m['progress']} | {m['final']} "
                            f"| {m['updates']} | {sources[id(run)]} |")
    yield "\n".join(headings)

    for name, records in groups:
        yield f"## {name.title()}"
        yield f"`{models[name.split()[0]]}` · Low · [Back to results](#{titles[case].lower().replace(' ', '-')})"
        for i, task_turn in enumerate(task["turns"]):
            exact = case == "preserve" and i > 0
            yield f"### {name.title()} turn {i + 1}"
            yield quote(task_turn["ask"], exact)
            for run, _ in records:
                parts = messages(run["turns"][i], exact)
                yield f"**{labels[run['arm']]}** · {next(parts)}"
                yield from parts


def draft_page(screens, rows, counts, control):
    yield "# All 29 drafts"
    yield nav
    yield ("Each row compares one draft with the same models and questions without SimplySay. "
           "The first set covers checkout, cups and the school fair. The support set covers sync and the stale address. "
           "Some drafts ran on fewer models or tasks. Compare rows with the same coverage. "
           "Controls repeat across drafts and some runs also appear in the main results.")
    yield ("The selected draft is `bare`. The shorter `strict` draft dropped required checks. "
           "[Read the review](../compression-results.md#where-shorter-answers-went-wrong) "
           "or [compare the exact instructions](../../tests/compression/policies.json).")
    for label, title in [("screen", "First set"), ("support", "Support set")]:
        yield "## " + title
        table = ["| Draft | Models | Pairs | Words | Fewer words | Tokens | Fewer tokens | Progress words |",
                 "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
        for (draft, stage), keys in screens.items():
            if stage != label:
                continue
            hosts = {k[0] for k in keys}
            names = "All five" if hosts == set(models) else ", ".join(h.title() for h in models if h in hosts)
            before = sum((control(*k)[1] for k in keys), Counter())
            after = sum((counts[k] for k in keys), Counter())
            line = [f"`{draft}`", names, str(len(keys))]
            for field in ("words", "tokens", "progress"):
                line.append(f"{before[field]:,} → {after[field]:,}")
                if field != "progress":
                    line.append(f"{1 - after[field] / before[field]:.1%}")
            table.append("| " + " | ".join(line) + " |")
        yield "\n".join(table)

    yield "## Archive inventory"
    yield ("All completed sessions in the [new archive](../../tests/compression/observations.jsonl) "
           "appear once below. This includes repetitions, file loads, controls and protected outputs. "
           "The earlier controls are in the [previous archive](../../tests/sessions/observations.jsonl). "
           "The file versions of `bare` and `trim` are called `package` and `loaded`.")
    table = ["| Label | Sessions | Turns | Scenarios |", "| --- | ---: | ---: | --- |"]
    for arm in sorted({k[3] for k in rows}):
        subset = [r for r in rows.values() if r["arm"] == arm]
        scenarios = ", ".join(sorted({r["scenario"] for r in subset}))
        table.append(f"| `{arm}` | {len(subset)} | {sum(len(r['turns']) for r in subset)} | {scenarios} |")
    table.append(f"| **All** | **{len(rows):,}** | **{sum(len(r['turns']) for r in rows.values()):,}** | |")
    yield "\n".join(table)


def publish(folder, write, cases, pairs, control, rows, counts, screens, previous, current):
    sources = {id(r): f"[{archive} L{i}](../../tests/{archive}/observations.jsonl#L{i})"
               for archive, data in [("sessions", previous), ("compression", current)]
               for i, r in enumerate(data, 1)}
    pages = {"drafts": draft_page(screens, rows, counts, control)}
    grouped = {case: [] for case in titles}
    assert len(pairs) == len(set(pairs)) == 80
    for k in sorted(pairs, key=lambda k: (list(models).index(k[0]), k[2])):
        h, case, trial, _ = k
        records = [control(*k), (rows[k], counts[k])]
        package = (h, case, trial, "package")
        if package in rows:
            records.append((rows[package], counts[package]))
        grouped[case].append((f"{h} {trial}", records))
    for h in models:
        k = h, "preserve", "1", "bare"
        grouped["preserve"].append((h, [(rows[k], counts[k])]))
    for case, groups in grouped.items():
        pages[case] = case_page(case, cases[case], groups, sources)
    if write:
        folder.mkdir(parents=True, exist_ok=True)
    for name, sections in pages.items():
        path = folder / (name + ".md")
        document = "\n\n".join(sections) + "\n"
        if write:
            path.write_text(document, encoding="utf8", newline="\n")
        elif path.read_text(encoding="utf8") != document:
            raise SystemExit(f"Outdated benchmark page: {path}")
    print("Wrote" if write else "Verified", len(pages), "benchmark pages.")
