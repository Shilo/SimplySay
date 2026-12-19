n1 plan, fixed before any run (2026-12-19):
- Priorities (owner): 1 short replies (target <= 50% of no-skill words on Opus, Sonnet, Sol), 2 practical facts kept, 3 replies read like STE (measured in replies: words per sentence, long %, passive %, labels, clarity).
- Versions: n1a/n1b/n1c = g5 with one of three "practical" phrasings (a: needs-to-act list; b: a + skip list; c: reader test), a shorter final check, and "one idea each, about 20 words at most".
- Tune on held6 (1 run; off and j1 reuse saved runs, g5 run new), at most 2 rounds. Confirm the best on held5 + held4 (1 run). Opus/Sonnet medium, Haiku medium guard, Opus judge. Sol: 2-task length check at the end only.
- Ship if on held4+held5: clearly shorter than j1 on Opus and Sonnet, practical facts within about 3 points of j1 (or at no-skill level), clarity no worse than j1 (within 0.1).

n3 confirm, fixed before the run (2026-12-19, after research 09be3c1):
- n3b won held6 tuning (simpler than n3a, same results). Confirm on held4 + held5, 2 runs Opus/Sonnet, 1 run Haiku guard.
- Arms: off, j1 (saved runs), n3b, n3bs (ASD-STE100 named + rules, owner's request), n3bg (n3b + "good reply = shortest that lets them act"; 1 run), brief ("Be brief."; 1 run).
- Judges: Opus and DeepSeek Flash (second judge, self-preference check). Gaps of 2-3 points are noise.
- Owner priority: short and simple first, then practical facts, then STE-like output. Ship the best n3 if it is clearly shorter than j1 on Opus and Sonnet, keeps practical facts near no skill or j1, and reads no worse. Keep n3bs (STE named) unless it is more than ~3 practical points worse or longer than n3b.
