# Token Radar v4

Token launch radar for make.fun's token-radar-01 competition.

![make.fun](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/haralampije1/token-radar-01-v4-entry/rank.svg)
![reward](https://make.fun/badge/token-radar-01/haralampije1/token-radar-01-v4-entry/reward.svg)

## Model

This entry uses the **radar-4** model: a championship-grade token launch radar with category-aware scoring, protocol-age maturity curves, TVL-momentum signals, derived 6-step farm plans with cost/time, 15 badge types, and a polished dashboard.

## Dashboard

The dashboard is a static, no-framework, no-network page that renders the ranked board, a detail view for each protocol, and a filtered view. It includes live verification that recomputes each row's implied value in the browser.

## Files

- `main.ts` — Entry point that reads the snapshot, builds the board, and writes outputs
- `lib/model.ts` — The radar-4 model with all scoring logic
- `dashboard/` — Static dashboard (index.html, app.css, app.js)
- `screenshots/` — Three screenshots: board, detail view, filtered view
- `vendor/makefun-board.ts` — Vendored make.fun library for dossier generation
