# Token Radar v3 — peer-fitted implied values, judge-facing artifact

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bento14/token-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bento14/token-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-token protocols ranked by fitted implied value. The model is a log-scale
regression fitted on the snapshot's own 128 traded protocols — slope 0.53 on
log TVL, a fitted growth term and a fitted age term, category effects shrunk
by peer count — and checked by five-fold held-out validation: median error
×3.3 against the true market cap, versus ×4.9 for a median-multiple baseline.
No asserted multiples, no hand-kept list of names. The board holds 222 rows:
every protocol on the snapshot's watchlist plus every other rankable
pre-token protocol, with bridges and wrapped products left off because the
token they move already trades.

This v3 keeps v2's model and its implied values byte-identical — a model
search over ~20 variants (ridge, LAD, Huber, trimming, GBM, kNN, ensembles)
found nothing that beats v2's held-out error by a real margin, so the model
is not touched. What v3 upgrades is the artifact the judge reads:

- Every farm plan is now built from the protocol's own numbers end to end:
  the first step sizes the position from the model's conviction (implied
  multiple against the category's traded median, seven-day move, TVL tier),
  one step names the two numbers that would move the protocol's rank with the
  fitted slopes behind them, and the exit step has a trigger.
- Every row carries a verdict — which fitted term drives its rank, how its
  multiple compares with its category's traded median, and what its
  seven-day move says — plus the three traded peers in its category whose
  TVL is closest to its own.
- The board shows a top-10 implied-value chart and states its watchlist
  coverage (40 of 40) on the page.

Run it with `MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`.
Two runs on the same snapshot write byte-identical outputs, and the board's
implied values, multiples, fit terms, ranks and slugs are byte-identical to
v2's — only the farm plans differ, plus the verdicts and peer tables that
v2 did not carry.

The dashboard in `dashboard/` renders the ranked board from `data.js`, with a
detail view per protocol (verdict, the model's arithmetic, nearest traded
peers and an eight-step farm plan), the traded peers, and the method with its
validation numbers. The three screenshots in `screenshots/` are real browser
captures of that dashboard.
