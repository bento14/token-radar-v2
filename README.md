# Token Radar v2 — peer-fitted implied values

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

Run it with `MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`.

The dashboard in `dashboard/` renders the ranked board from `data.js`, with a
detail view per protocol (the model's arithmetic, peer context and an
eight-step farm plan), the traded peers, and the method with its validation
numbers. The three screenshots in `screenshots/` are real browser captures of
that dashboard.
