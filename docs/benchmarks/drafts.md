# All 29 drafts

[All benchmarks](README.md) · [Method and limits](../compression-results.md) · [Replay](../../tests/compression/README.md)

Each row compares one draft with the same models and questions without SimplySay. The first set covers checkout, cups and the school fair. The support set covers sync and the stale address. Some drafts ran on fewer models or tasks. Compare rows with the same coverage. Controls repeat across drafts and some runs also appear in the main results.

The selected draft is `bare`. The shorter `strict` draft dropped required checks. [Read the review](../compression-results.md#where-shorter-answers-went-wrong) or [compare the exact instructions](../../tests/compression/policies.json).

## First set

| Draft | Models | Pairs | Words | Fewer words | Tokens | Fewer tokens | Progress words |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare` | All five | 15 | 6,308 → 1,247 | 80.2% | 9,428 → 1,948 | 79.3% | 351 → 41 |
| `brief` | All five | 15 | 6,308 → 1,346 | 78.7% | 9,428 → 2,163 | 77.1% | 351 → 56 |
| `budget` | All five | 15 | 6,308 → 1,687 | 73.3% | 9,428 → 2,619 | 72.2% | 351 → 59 |
| `cap` | All five | 5 | 1,187 → 230 | 80.6% | 1,565 → 295 | 81.2% | 44 → 2 |
| `core` | All five | 15 | 6,308 → 1,731 | 72.6% | 9,428 → 2,746 | 70.9% | 351 → 88 |
| `crisp` | All five | 15 | 6,308 → 1,565 | 75.2% | 9,428 → 2,496 | 73.5% | 351 → 33 |
| `direct` | All five | 15 | 6,308 → 1,434 | 77.3% | 9,428 → 2,315 | 75.4% | 351 → 32 |
| `direct10` | All five | 15 | 6,308 → 1,751 | 72.2% | 9,428 → 2,768 | 70.6% | 351 → 30 |
| `lean` | All five | 15 | 6,308 → 1,109 | 82.4% | 9,428 → 1,816 | 80.7% | 351 → 43 |
| `limit` | All five | 15 | 6,308 → 1,220 | 80.7% | 9,428 → 2,006 | 78.7% | 351 → 29 |
| `line` | All five | 15 | 6,308 → 1,213 | 80.8% | 9,428 → 1,972 | 79.1% | 351 → 33 |
| `micro` | All five | 15 | 6,308 → 1,811 | 71.3% | 9,428 → 2,781 | 70.5% | 351 → 70 |
| `nano` | All five | 15 | 6,308 → 1,412 | 77.6% | 9,428 → 2,268 | 75.9% | 351 → 66 |
| `one` | Terra, Sonnet, Haiku | 9 | 3,693 → 873 | 76.4% | 5,365 → 1,404 | 73.8% | 193 → 22 |
| `plain` | All five | 15 | 6,308 → 1,397 | 77.9% | 9,428 → 2,300 | 75.6% | 351 → 33 |
| `pulse` | All five | 15 | 6,308 → 1,517 | 76.0% | 9,428 → 2,380 | 74.8% | 351 → 42 |
| `short` | All five | 15 | 6,308 → 1,560 | 75.3% | 9,428 → 2,427 | 74.3% | 351 → 47 |
| `small` | All five | 15 | 6,308 → 1,444 | 77.1% | 9,428 → 2,367 | 74.9% | 351 → 38 |
| `sms` | Sol, Terra | 6 | 1,708 → 593 | 65.3% | 2,444 → 885 | 63.8% | 204 → 20 |
| `snap` | All five | 15 | 6,308 → 1,735 | 72.5% | 9,428 → 2,762 | 70.7% | 351 → 70 |
| `strict` | All five | 15 | 6,308 → 1,621 | 74.3% | 9,428 → 2,693 | 71.4% | 351 → 35 |
| `swift` | All five | 5 | 1,187 → 226 | 81.0% | 1,565 → 298 | 81.0% | 44 → 1 |
| `telegram` | All five | 15 | 6,308 → 1,506 | 76.1% | 9,428 → 2,479 | 73.7% | 351 → 44 |
| `tenplus` | Sol, Terra | 4 | 1,012 → 279 | 72.4% | 1,408 → 442 | 68.6% | 140 → 20 |
| `tight` | All five | 15 | 6,308 → 1,686 | 73.3% | 9,428 → 2,755 | 70.8% | 351 → 44 |
| `trim` | All five | 15 | 6,308 → 2,021 | 68.0% | 9,428 → 3,110 | 67.0% | 351 → 47 |

## Support set

| Draft | Models | Pairs | Words | Fewer words | Tokens | Fewer tokens | Progress words |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare` | All five | 10 | 3,902 → 622 | 84.1% | 4,740 → 757 | 84.0% | 91 → 4 |
| `cap` | All five | 10 | 3,902 → 426 | 89.1% | 4,740 → 522 | 89.0% | 91 → 4 |
| `direct10` | All five | 10 | 3,902 → 505 | 87.1% | 4,740 → 633 | 86.6% | 91 → 3 |
| `line` | All five | 10 | 3,902 → 487 | 87.5% | 4,740 → 597 | 87.4% | 91 → 2 |
| `mini` | Sol, Terra | 4 | 836 → 232 | 72.2% | 969 → 268 | 72.3% | 79 → 2 |
| `note` | Sol, Terra | 4 | 836 → 279 | 66.6% | 969 → 328 | 66.2% | 79 → 3 |
| `one` | Terra, Sonnet, Haiku | 6 | 2,231 → 328 | 85.3% | 2,690 → 397 | 85.2% | 42 → 0 |
| `strict` | All five | 10 | 3,902 → 304 | 92.2% | 4,740 → 404 | 91.5% | 91 → 3 |
| `swift` | All five | 10 | 3,902 → 633 | 83.8% | 4,740 → 765 | 83.9% | 91 → 4 |
| `tenplus` | Sol, Terra | 4 | 836 → 234 | 72.0% | 969 → 277 | 71.4% | 79 → 3 |
| `tiny` | Sol, Terra | 4 | 836 → 215 | 74.3% | 969 → 262 | 73.0% | 79 → 5 |
| `trim` | All five | 10 | 3,902 → 795 | 79.6% | 4,740 → 945 | 80.1% | 91 → 4 |

## Archive inventory

All completed sessions in the [new archive](../../tests/compression/observations.jsonl) appear once below. This includes repetitions, file loads, controls and protected outputs. The earlier controls are in the [previous archive](../../tests/sessions/observations.jsonl). The file versions of `bare` and `trim` are called `package` and `loaded`.

| Label | Sessions | Turns | Scenarios |
| --- | ---: | ---: | --- |
| `bare` | 85 | 340 | change, desk, export, hall, pickup, preserve, preview, queue, release, session, stock |
| `brief` | 15 | 80 | release, session, stock |
| `budget` | 15 | 80 | release, session, stock |
| `cap` | 15 | 50 | change, queue, release |
| `core` | 15 | 80 | release, session, stock |
| `crisp` | 15 | 80 | release, session, stock |
| `direct` | 15 | 80 | release, session, stock |
| `direct10` | 25 | 110 | change, queue, release, session, stock |
| `lean` | 15 | 80 | release, session, stock |
| `limit` | 15 | 80 | release, session, stock |
| `line` | 25 | 110 | change, queue, release, session, stock |
| `loaded` | 10 | 30 | change, queue |
| `micro` | 15 | 80 | release, session, stock |
| `mini` | 4 | 12 | change, queue |
| `nano` | 15 | 80 | release, session, stock |
| `note` | 4 | 12 | change, queue |
| `off` | 40 | 140 | change, desk, preview, queue |
| `one` | 15 | 66 | change, queue, release, session, stock |
| `package` | 10 | 30 | change, queue |
| `plain` | 15 | 80 | release, session, stock |
| `pulse` | 15 | 80 | release, session, stock |
| `short` | 15 | 80 | release, session, stock |
| `small` | 15 | 80 | release, session, stock |
| `sms` | 6 | 32 | release, session, stock |
| `snap` | 15 | 80 | release, session, stock |
| `strict` | 25 | 110 | change, queue, release, session, stock |
| `swift` | 15 | 50 | change, queue, release |
| `telegram` | 15 | 80 | release, session, stock |
| `tenplus` | 8 | 28 | change, queue, release, stock |
| `tight` | 15 | 80 | release, session, stock |
| `tiny` | 4 | 12 | change, queue |
| `trim` | 85 | 340 | change, desk, export, hall, pickup, preserve, preview, queue, release, session, stock |
| **All** | **616** | **2,752** | |
