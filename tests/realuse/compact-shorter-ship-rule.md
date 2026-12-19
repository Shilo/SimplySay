Compact /shorter plan, fixed before any run (2026-12-19):
- Versions: c1a (needs-to-act keep list), c1b (c1a + skip list), c1c (reader test), c1r (ranked keep order). All about 115-130 words, plain STE-style sentence rule, repeat rule, no example. Compared with sv8 and plain "too much text" (j1plain), same forked first reply.
- Tune on cases-shorter (5 practice cases), 1 run. Confirm the best on cases-shorter2 + cases-shorter3 (fresh), 1 run. Opus/Sonnet medium, Haiku medium guard, Opus judge, no GPT.
- Score replies 2 and 3: words, practical facts (practical-labels.json), clarity, wrong claims, words per sentence.
- A compact version replaces sv8 if, on the confirm set, it is at least as short as sv8 and keeps practical facts and clarity within about 2 points (0.1 clarity) of sv8.

c3 confirm, fixed before the run (2026-12-19, after research 09be3c1): c2e failed confirm on clarity (Opus -0.29, Sonnet -0.57 vs sv8). c3 = reader test + always-keep line + STE rules + example + "never drop words"; c3s = c3 with ASD-STE100 named. Run on fresh cases-shorter2 + cases-shorter3 (new trials 4,5 for Opus/Sonnet, 4 for Haiku) with sv8 and plain on the same first reply. Judges Opus + Flash. Rule as above (at least as short as sv8, practical and clarity within ~2 points / 0.1 of sv8); keep the STE name unless clearly worse.
