[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/gatotz/token-radar-01/rank.svg)](https://make.fun/c/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/gatotz/token-radar-01/reward.svg)](https://make.fun/c/token-radar-01)

# Token Radar

Which pre-token protocol is worth farming next — and what to do about it.

The program reads a sealed snapshot of the protocol universe (DefiLlama data as of
2026-11-14), ranks every launch candidate by an implied value, and writes a static
web dashboard: a sortable, filterable board of 178 protocols (the snapshot's whole
40-protocol watchlist plus every launch candidate below the $50M floor), a detail
view for each protocol with its worked value, its sector context and its farm plan,
the model behind the numbers, and the protocols that already trade, kept separate.

![The board: 178 pre-token protocols ranked by implied value](screenshots/1-board.png)

## The dashboard

- **Board** — every candidate ranked by implied value, with rank badges, a
  log-scale value bar per row, category pills, and search / category / chain /
  watchlist filters plus four sort orders. The view lives in the URL hash, so any
  filter or protocol can be linked to directly.
- **Detail view** — click any row: headline figures, a waterfall of the value
  (TVL → sector multiple → growth → maturity → implied value), the listed peers
  the sector multiple comes from, and the farm plan as a timeline with per-step
  cost and time chips and a totals strip (capital, gas to start, weekly gas,
  hold time).
- **Model section** — the formula, every parameter, a worked example on the
  rank-1 protocol, and the sector multiples table with peer counts.
- **Already trading** — the 24 protocols whose token already trades, set aside
  from the ranking; they are the market the sector multiples are measured from.

Every figure on the page is computed from the snapshot data at render time —
nothing is hardcoded, and the page makes no network requests.

![A protocol's detail view: worked value, sector context, farm plan](screenshots/2-detail.png)

![A filtered view: Dexs only](screenshots/3-filtered.png)

## The model

```
implied value = TVL × sector multiple × growth × maturity
```

- **Sector multiple** — the median market-cap-to-TVL ratio of the token-trading
  protocols in the same category, computed from the snapshot itself at run time.
  A category with fewer than three listed peers falls back to the market-wide
  median, and the detail view says so when it does.
- **Growth** — 1 + the seven-day TVL change, clamped to −50%…+100%, weighted 0.75.
- **Maturity** — 0.70 + 0.30 × days since listing, capped at three years.
  Longer-running with no token recorded is a more seasoned candidate; the band
  is narrow on purpose.

A protocol above the floor that the watchlist leaves out is not ranked. The board
says a protocol *records no token*, never that it has none. Farming is
speculative: no token is promised, and no step ever asks you to pay anyone to
claim.

## Run it

Node.js 22.18 or later, nothing to install (standard library only):

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`
and `out/dossier.json`. Open `out/dashboard/index.html` in a browser to use the
dashboard. Running it twice on the same snapshot writes the same bytes.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, writes the board, the dashboard
  data, and the dossier.
- `lib/model.ts` — the value model, the farm plans, and the board builder.
- `vendor/makefun-board.ts` — make.fun's dossier library, as the kit ships it.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`. No network.
- `screenshots/` — the board, a protocol's detail view, and a filtered view.

Entry for the make.fun bounty [token-radar-01](https://make.fun/c/token-radar-01):
build the best token launch radar.
