# Stock screener: handover notes

Jameson's stock screener, redesigned 2026-11-13 as a generic "choose your own" screener (no personal data on it):
**Stock finder** (`/`, category boxes + presets + live risk meter) → **Results** (`/results?…`, bookmarkable) →
stock page; **Look up a stock** (`/lookup`) library search; Definitions; Data status. Covers every US-listed stock
above $500M (US companies plus foreign companies on NYSE/Nasdaq such as ASML, TSM). Private: behind a Supabase login.
**Licensing:** FMP Starter is personal use only; FMP says showing its data to anyone else (free or not) needs a Data
Display and Licensing Agreement. Jameson knows; he doesn't want it public. Don't open sign-ups or make it public without that.
Sister project of Life Ledger (same Supabase project and login). Look: Apple-style theme (2026-11-13): system font
(SF on Apple devices, Inter elsewhere), #f5f5f7 canvas, white 18px-radius cards, frosted light sidebar (`.glass`), one blue
accent (#0071e3), pill buttons; all colours are tokens in `src/index.css` (light + dark). Light / Dark / Auto switch
(`src/components/ThemeSwitch.jsx`, sidebar + phone bar) saved in localStorage `screener.theme`, applied early in index.html. Last updated: 2026-12-07 (sell levels, overvalued %).
See the Life Ledger repo's CLAUDE.md for how to work with Jameson (simple steps, facts not opinions,
never commit secrets, English).

## How it fits together

```
FMP Starter API ──► Supabase Edge Function `screener-sync` (run by pg_cron) ──► tables scr_* in Life Ledger DB
                                                                                    │
                          Vite/React site on Vercel (this repo) ◄── reads scr_*, positions, quotes
```

- **Data provider:** Financial Modeling Prep, Starter plan ($29/mo monthly; US only, annual + TTM
  fundamentals, 5 yrs history, 300 calls/min, no batch quotes, no bulk). Key is in **Supabase Vault**
  as `fmp_api_key`. Never put it in code or Vercel.
- **Supabase project:** `life- ledger` (`vwgckbpdtqwkxnogbjtq`), org on the **Pro** plan.
- **Jobs** (`supabase/jobs.sql`, pg_cron, times UTC): `universe` 22:15 weekdays (1 call: the full list +
  closes), `fundamentals` every 2 min (25 stocks × 12 calls, `scr_run('fundamentals','&limit=25')`; refreshes anything older than 7 days),
  `backfill` every 3 min offset 1 (price history for new listings), `score` hourly at :50 (no FMP calls),
  `history` odd minutes (8 stocks, 60 calls/min) and `replay` every 5 min (see `supabase/jobs.sql` for the full-reload recipe).
  Each run is logged in `scr_runs`. Start one by hand: `select public.scr_run('score');`
- **SEC filing reader (pillar 6):** reads 424B/S-1 covers to tell bond issues from stock sales,
  converts and ATMs. SEC blocks requests without a real contact email in the User-Agent, so it only runs
  when Vault has `sec_user_agent` (e.g. `LifeLedgerScreener name@domain.com`). Until then those filings
  show as "type not confirmed" (a caution, not a fail).

## Code map

- `shared/` – plain JS used by both the function and the site:
  `fmp.js` (API calls, rate limiter, prospectus classifier), `metrics.js` (raw FMP → numbers),
  `crossSection.js` (moat score, industry medians, Magic Formula), `indicators.js` (RSI, SMA,
  Fibonacci), `card.js` (compact row), `pillars.js` (**the mandate**: `DEFAULT_RULES` + `evaluate()`).
- `supabase/functions/screener-sync/` – the function; `lib/` is a copy of `shared/`
  (`bash scripts/sync-function-lib.sh`). Deploy with the Supabase connector (`deploy_edge_function`,
  `verify_jwt: false`, it checks the `x-job-token` header against Vault `screener_job_token`).
- `supabase/functions/stock-news/` – live quote + FMP stock news for one symbol, called by the stock page
  (`verify_jwt: true` and it also checks the caller is a signed-in user, so the public key alone can't use it).
- `supabase/schema.sql` – tables, RLS, helper functions. `supabase/jobs.sql` – schedules.
- `shared/criteria.js` – the screen: industry THEMES (incl. Housing, 2026-12-02: industries Residential Construction, Home Improvement, Furnishings, Financial - Mortgages, REIT - Residential, Paper/Lumber, Construction Materials; themes may carry a `hint` shown under the chips), BLANK criteria, built-in PRESETS ("Quick start") and STRATEGIES
  ("Investor strategies": Magic Formula, Dividend grower, Buffett-style, Peter Lynch, Fallen quality, Cash machines, Low
  volatility, AI winners, Momentum, Small-cap growth, Financially strong; boxes added for them: roicMin (metrics.roicMedian,
  loaded as `roic:metrics->roicMedian`), magicTop, payoutMax, capMax, chg1yMin, dropMax, piotroskiMin, altmanMin, coverMin
  (net cash passes), aiBenefitMin), `checks()`/`matches()`,
  `riskProfile()` (risk meter: median beta, % loss-makers, median debt, median fwd P/E, median deepest 2-yr drop,
  median moat; each 0–4, averaged → Lower/Moderate/High/Very high), URL params. Tests in `tests/criteria.test.js`.
- `src/` – the site. The screen being built is kept in localStorage; saved presets per user in `scr_presets`
  (Jameson's "My mandate" = moat 7+, PEG ≤2, EPS growth 10%+, debt ≤3x, profitable, no recent share sales).
  Moat overrides per user: `scr_overrides`. No Life Ledger positions are read any more. `shared/pillars.js`
  (`evaluate`, the old 8-pillar verdict) is no longer used by the site; DEFAULT_RULES still feeds valuation.js.
- `shared/valuation.js` – fair value range (DCF, own 5-yr P/E, PEG-2 P/E, analyst target; median = middle). Since 2026-11-13:
  FAIR rules skip own 5-yr P/E > 40, cap growth at 25% and skip growth > 100%, drop negative DCF and any estimate 3x away
  from the others; `agreement` tight/moderate/wide/single from (high−low)/mid (≤40%/≤80%); `vsMid` is null (no verdict)
  unless ≥2 estimates and spread ≤80% (`gap` always holds price vs middle). Tested with Edge Function `fairtest`
  (supabase/functions/fairtest, one-off, x-job-token; run via net.http_post): 1,702 US stocks, 26 quarterly dates 2019-08 to
  2025-11, P/E methods only. New rules, verdicts only (7,726 readings): 30%+ below middle → median 12m return 15.3%, beat
  same-date median 52%; 30%+ above → 5.3%, 45%. Old rules: 14.9%/52% vs 8.3%/48%. Median miss 30% (old 45%); price moved
  closer to the middle within a year only ~48% of the time.
  Also
  downside reference levels, entry status (fail / incomplete / extended / wait / zone / zone-confirmed / below)
  and the Fibonacci buy ladder. Confirmation = close above 20-day avg AND RSI > 30; zone = within 3% of a level.
- `src/lib/glossary.js` + `src/pages/Learn.jsx` – Definitions page (71 terms, beginner level, in 11 sections ordered as a learning path; each entry: simple, like, example, rule, watch, where). `<Term id>` / `<Info id>` link
  any label to `/learn#id`; add a glossary entry for every new number shown on the site.
- PEG is set to null on the site when expected growth > 100% (`pegNote`, base effect from a weak year).
- `shared/picks.js` + `src/components/BestMatches.jsx` – "Best matches" above the Results list: the matching stocks
  ranked against each other (0–100 within the group) in six categories: all-round (quality 30 / growth 25 / value 25 /
  balance sheet 10 / entry 10), best price to buy now (in Fibonacci zone), value (profitable, moat 5+), quality, growth,
  dividend (≥1.5%, payout ≤75%). Each pick lists the figures and their within-group rank. Tests in `tests/picks.test.js`.
- **My portfolio** (`/portfolio`, `src/pages/Portfolio.jsx`, `shared/portfolio.js`, table `scr_portfolio` per user with optional
  weight %): a planning list filled with the +/− `PortfolioButton` (Results rows, Best matches, Look up, stock page) and the
  **Stock cart** (`src/components/StockCart.jsx`, top right: count badge, add by ticker, remove, "Check out" → /portfolio).
  Score 0–100 = quality 30 / growth 20 / value 20 / balance sheet 10 (each holding ranked vs the whole universe,
  weight-averaged) + diversification 20 (effective number of stocks, largest sector). Strengths/weaknesses are
  figures vs fixed thresholds or market medians. Unset weights share what's left equally. Tests `tests/portfolio.test.js`.
- **The call** (2026-11-16, `verdict()` in `shared/valuation.js`, top of the Valuation and entry plan + badge by the price): SELL = price
  ≥30% above the fair value middle; BUY = buy zone and bouncing (zone-confirmed) AND at/below the middle (estimates must agree);
  HOLD = everything else, with "what would change it". Price and timing only; glossary `verdict`.
- **Peer medians** (2026-11-16, `shared/peers.js`, `d.peers`): industry (sector if <5 usable) and market medians under each
  figure on the stock page with a tag (better/worse side of both, or between); multiples count positive values only. Tests `tests/peers.test.js`.
- **Prospects** (`/prospects`, sidebar section "Discover" between the steps and Reference; `shared/prospects.js`,
  `src/pages/Prospects.jsx`, tests `tests/prospects.test.js`): scans every stock; qualifies = profitable, moat 5+, net debt/EBITDA
  ≤4x, not a Sell call, and a discount sign (≥10% below fair value middle, fwd P/E ≥15% under industry median, or P/E ≥20%
  under own 5-yr avg). Score 0–100 = discount 35 + quality 30 + timing 20 + growth 15 (ranks among prospects). Sector filter,
  "Buy calls only", best 3 per sector, + Add to cart. Glossary `prospects`.
- **ETFs** (2026-11-20): 1,168 US-listed ETFs over $500M in `scr_etfs` (list + closes: task `etfs`, weekdays 22:20 UTC; fund facts:
  task `etfinfo`, 70 funds every 5 min, refresh after 7 days: `etf/info` + `etf/country-weightings`, 2 calls each). Card built by `score`
  (`shared/etf.js` `makeEtfCard`: cost, size (`aum_info` = the fund's own AUM; the screener list's "market cap" is sometimes the
  whole fund family, e.g. BMOP showed $419B), sector mix mapped to the stock sector names, country mix, category, dividend yield =
  last annual dividend ÷ price, plus the same technicals/Fibonacci as stocks). `scr_prices` no longer has a foreign key to
  `scr_stocks` (shared by both). Weekly history via `history` (no statements for ETFs; `scr_history_todo` includes ETFs).
  Site: **ETF finder** (`/etfs`, sidebar Discover; `shared/etfScreen.js` boxes/presets/URL, `src/pages/EtfFinder.jsx`), ETF page
  (`src/pages/Etf.jsx`, shown by `/stock/:symbol` when `kind === 'etf'`; PlanPanel in ETF mode = entry plan without fair value or
  call), Look up and the cart search both. `d.stocks` stays stocks only; `d.etfs` the funds; `d.bySymbol` both.
  My portfolio: `scorePortfolio(items, stocks, etfs)`: quality/growth/value/balance sheet use stocks only (all-ETF portfolio = diversification
  alone); an ETF counts as up to 50 holdings in the effective number and spreads its weight by its sector mix (bonds/commodities one
  bucket); cost line = weighted expense ratio; leveraged funds flagged. No holdings/overlap: ETF holdings need FMP Ultimate.
  Tests `tests/etf.test.js`. Glossary section 12.
- **Market today** (2026-11-25, `/market`, first item under Discover (sidebar order since 2026-12-07: Discover, Reference, Build a portfolio; same on the phone bar); `src/pages/MarketToday.jsx`, `shared/market.js`, tests
  `tests/market.test.js`, glossary section 13). Edge Function `market-today` (verify_jwt false, x-job-token; cron `market-today`
  every 10 min via `scr_market_run()`, ~24 FMP calls) writes one row `scr_market.id='today'`: 15 tile quotes (one `quote` call each;
  Starter has no batch quotes) + 5-min intraday charts for the 4 indexes and 1-hour for S&P futures, `company-screener` prices for
  stocks and ETFs over $500M → `moves` {symbol: [change, price]} vs the last stored close before the session (`scr_last_closes()`),
  `news/general-latest` (24), `exchange-market-hours`. Layout (2026-11-25 v2, after Jameson's TradingView screenshot): right = watchlist
  (Indices incl. VIX, Futures, Commodities, Bonds/dollar/crypto; click a row → quote detail with intraday chart, ranges, glossary line);
  middle = list chips (All stocks = 500 largest, Top gainers / Biggest losers = 100, Most active = dollar volume, 52-week high/low
  within 2%, ETFs = 200 largest non-leveraged) → **market map** (`shared/treemap.js` squarified treemap, tiles sized by market
  value / fund size, grouped by sector / ETF kind, coloured ±3%; tests `tests/treemap.test.js`) or List view; click a tile → company
  card on the right (desktop; shown above the watchlist, with a 3-month chart from `scr_prices`, next earnings, latest rating change,
  insider count) or the full page (phone). More lists (2026-11-25): Industries (industry tiles; click → its companies), Buy zone
  (setup zone / zone-confirmed), Unusual volume (≥2× avg volume); click a sector name to zoom. `moves` entries are
  [change, price, volume, avgVolume]. **This week** panel (row `scr_market.id='calendar'`, refreshed when older than 55 min by the same
  function, ~8 extra calls): earnings (−3…+8 days, our universe), US economic calendar (High/Medium; FMP times are UTC), analyst
  upgrades/downgrades (`grades-latest-news`: Starter allows page 0 and limit ≤100 only, so new items are merged with the stored ones
  and kept 8 days, `calendarFrom(raw, covered, prev)`), insider open-market buys/sales ≥ $50K (`insider-trading/latest`, 4 pages).
  market-today is deployed as one esbuild-minified index.ts (bundle the repo source). Re-reads the row every 2 min. Not on Starter (402): WTI (CLUSD), nat gas,
  copper, Nasdaq/Dow/Russell futures, 10-yr yield (^TNX), dollar index → ETF stand-ins USO, UNG, CPER, TLT, UUP (marked "via").
  Holidays: `NYSE_HOLIDAYS`/`EARLY_CLOSE` in shared/market.js (FMP's list lacked Thanksgiving): **extend for 2028**.
  Deploy: files `index.ts` + `lib/market.js` (`scripts/sync-function-lib.sh` copies it). Demo mode reads `public/market-sample.json` if present.
- **English / Korean switch** (2026-12-07): `src/lib/i18n.js` + `src/lib/i18n/ko.json` (~1,900 entries, English template → Korean,
  numbers become {0},{1}…). A MutationObserver swaps page text and title/placeholder/aria-label when Korean is on; nothing in the
  components is wrapped. Lookup order: exact → number template → PATTERNS in i18n.js (ticker labels, "Zoom into …", portfolio lines
  with tickers, company card line) → "a · b" and "Label: a, b" built from translated parts. Untranslated text stays English and is
  listed in `window.__i18nMissing` (console). Tickers, company names, descriptions and news stay English. Strings built in code
  (confirm boxes, Login errors) use `t()`; the Market today status line is written in Korean in `Status` (MarketToday.jsx). Dates use
  `dateLocale()`. Switch: `src/components/LangSwitch.jsx` (top right next to the cart, phone bar, and top right of the login page);
  choice in localStorage `screener.lang`. **When adding text to the site, add its Korean to ko.json** (check by switching to 한국어
  and reading `__i18nMissing`). Mark anything that must never be translated with `translate="no"`.
- **Sell levels and overvalued %** (2026-12-07, site only; `sellLevels(s)` + `FIB_EXTENSIONS` in `shared/valuation.js`, tests
  `tests/sell.test.js`): chart levels = swing high and Fibonacci extensions 127.2% / 161.8% (swing low + ratio × range); value levels =
  fair value middle, top of the range, and where the Sell call starts (middle × 1.30). Shown in the Valuation and entry plan above Buy
  levels (next one up in red, passed ones greyed) and in the chart's level table (+ "Next resistance"); the chart draws the 127.2% line
  only when the price has retraced < 38.2%. `fair.vsHigh` = price vs the highest estimate. The overvalued/undervalued % vs the middle is
  now always shown (`ValueGap` in PlanPanel), marked "Low confidence" when estimates disagree; the call still uses `vsMid` only.
  Glossary `sell-levels`, `fib-extension`.
- **Glaring-bug fixes** (2026-12-07): stock page badge names the screen ("Misses the Quality compounder screen: Moat"; `screenName()`
  in Stock.jsx matches the current screen against PRESETS/STRATEGIES/saved presets) and links to the box list; it's separate from the
  call. Typed share class ≠ listed one (GOOG → GOOGL) shows a note. Unknown symbols get the real reason from `scr_stocks` (dropped
  from the provider's list / failed download / no figures yet / not covered) via `Missing` in Stock.jsx. **Health check** on Data
  status (`HealthPanel` in Status.jsx): stocks covered, latest price date, latest fundamentals refresh, 12 large names present with the
  latest price, lists of failed / no-figures / dropped in 30 days / old price / fundamentals > 14 days. `checks()` compares numbers as
  displayed (PEG 2 dp, P/E and debt 1 dp, % to 0.1) so a stock never fails on a value shown as passing; `tests/presets-shown.test.js`
  checks every preset and strategy against the shown numbers.
- `src/lib/assessment.js` – strengths/weaknesses lines, each a figure vs a fixed threshold.
- `scripts/calibrate.mjs` – pulls live FMP data for given tickers and prints the verdicts
  (`FMP_API_KEY=... NODE_USE_ENV_PROXY=1 node scripts/calibrate.mjs NVDA FTNT ...`);
  with `SAMPLE_OUT=public/sample.json` it rebuilds the demo data.
- AI impact (`scr_ai`): AI risk 1–10 and AI benefit 1–10 with reasons, written by Claude **in chat** (no API key:
  Jameson chose not to fund an Anthropic API account). Source of truth `data/ai-ratings.json`; `node scripts/load-ai-ratings.mjs [SYM ...]`
  prints the upsert SQL to run with the Supabase connector. Rated so far: his holdings + watchlist (34, 2026-11-10).
  Next agreed step: rate the stocks that pass the mandate once the full data load finishes; others on request.
- Foreign companies report EPS/estimates in home currency per ordinary share; `metrics.js` converts with
  fx = price ÷ (FMP trailing P/E × reported EPS) (covers currency and ADR ratio). FMP DCF is dropped for them.
  Share classes: FMP lists one class and can switch (GOOG until Nov 2026, GOOGL since; GOOG went inactive). `src/lib/data.jsx`
  `findSymbol` tries the typed symbol first, then its ALIASES partner. Written moat reviews / AI ratings are keyed by symbol: when the
  listed class switches, copy the rows (done for GOOGL 2026-12-07). Check: reviews/AI rows whose symbol isn't active in scr_stocks.
- **What if I bought these 1 or 3 years ago?** (button on My portfolio, 1 year / 3 years switch; `src/components/PastPerformance.jsx`, `shared/pastPerformance.js`):
  buy-and-hold of the cart's stocks at their shares from the first week 1 or 3 years back, dividends reinvested, never rebalanced,
  vs SPY; stocks listed later hold cash until their first week. Weekly prices come from `scr_history` via RPC
  `scr_past_prices(symbols)` (security definer, signed-in only). Shows a hindsight caveat.
- **Rules backtest** (`/backtest?…`; no longer linked from Results since 2026-11-13, page and function still exist): `shared/replay.js` + `shared/backtest.js`. Jobs: `history`
  (odd minutes, 30 stocks × 5 calls: 12 annual income/balance/cash-flow statements + weekly split-adjusted and
  dividend-adjusted closes since 2016, into `scr_history`; SPY = benchmark; refreshed every 30 days) and `replay`
  (every 5 min: pass 1 builds each stock's point-in-time snapshot at 21 quarterly dates using only reports with
  filingDate ≤ date; pass 2 builds per-date column-wise records with that date's industry medians + moat into
  `scr_replay`). Edge Function `backtest` (verify_jwt + user check) runs a screen: equal weight, quarterly,
  dividends reinvested, vs SPY and all screener stocks. Approximations listed in `replayable()`; survivorship bias
  (only today's listed companies). Deployed `backtest/lib` uses slim stubs for metrics/crossSection; deploying the
  full copies from `scripts/sync-function-lib.sh` also works.
- New measures (2026-11-13): sales growth (1y, 3y), free cash flow yield/margin, dividend yield/payout (from TTM
  ratios; no extra FMP calls); boxes in the Stock finder and columns in Results.
- `tests/` – `npm test` (RSI, Fibonacci, calibration rules, prospectus classifier, forward EPS).

## Definitions (also shown on the Mandate rules page)

- Forward P/E = latest close ÷ next-12-month consensus EPS (time-weighted FY1/FY2).
- PEG = forward P/E ÷ expected EPS growth (annualised consensus FY0 → FY2).
- Value signal = trailing P/E ≥20% below its own 5-yr average (Starter has no forward-P/E history).
- **Moat v5** (live since 2026-11-16; full spec in the header comment of `shared/crossSection.js`). Three layers:
  1. Calculated score 1–8 from up to 10 annual reports (`scr_history.fy`, falls back to the 5 years in metrics), stock-based
     pay added back: return on capital 0–3, durability 0–2, consistency 0–1, pricing power 0–2, margin vs peers 0–2,
     market position 0–2 (share of industry revenue among **USD reporters only**; non-USD reporters and missing sales use
     market-value share), erosion 0 to −2, loss years. Banks/insurers/REITs and <5 years: no score.
     Thresholds = `MOAT_DEFAULTS` merged with `scr_config` key 'moat' (no redeploy needed; the `score` run logs the
     distribution in `scr_runs.detail.moat` and the options used in `detail.moatOpt`). **Live tuning: {"roic":[0.08,0.7]}**
     (return on capital: ≤8% = 0, ≥70% = 3), chosen 2026-11-16 to bring calculated 8s to 190/2,188 = 8.7% (spec: 5–10%;
     the default [0.08,0.40] gave 12.6%).
  2. Structural caps from `scr_moat_flags` (data/moat-flags.json, `node scripts/load-moat-flags.mjs`).
  3. Written rating blend (`finalMoat`, see below). Gross margin ≥99.5% = no cost of revenue reported (Mastercard) →
     industry level. Operating capital = total assets − cash/investments − goodwill/intangibles − non-debt current
     liabilities, floored at 10% of tangible operating assets.
  Validation 2026-11-16 (Jameson's spec): final ≥7 for ASML 9, TSM 8, V 8, MCO 8, SPGI 8, MSFT 8; final ≤5 for HLF 3,
  IRWD 3, VIRT 4, ATEN 4, TPR 5, SBC 4: all pass. Re-check after any threshold change.
  Note: the backtest's replay (`finishDate`) has no industry revenue shares, so market position is 0 there.
- **Written moat assessment** (`scr_moat_review`, source of truth `data/moat-reviews.json`, SQL via
  `node scripts/load-moat-reviews.mjs`): Claude rates 1–9 in chat on Morningstar's five sources (brand/patents,
  switching costs, network effect, cost advantage, efficient scale; each 0–2) with a one-line reason.
  Site moat = override ?? blendMoat(calc, review) = round(0.6 × review + 0.4 × calc), capped at 9 and at review + 1 (numbers
  can't lift a weak business much; added 2026-11-13 after feedback on ATEN/TPR/IRWD/HLF/VIRT/SBC); review alone when
  there's no calculated score. Rated so far: holdings + watchlist + the 300 largest companies + 6 from feedback (339, 2026-11-13; VYLR skipped, unknown). Others on request.
  The backtest uses only the calculated score (written reviews are today's judgement).
- Fibonacci = 52-week high and the lowest close in the 52 weeks before it; if price breaks below
  that low, the swing low widens to the lowest close in ~2 years of stored history. Levels include 100%.

## Gotchas

- Node's built-in fetch ignores the workspace proxy: run scripts with `NODE_USE_ENV_PROXY=1`.
- financialmodelingprep.com had to be added to claude.ai → Settings → Capabilities → Allowed websites
  for local testing. sec.gov is not reachable from the Claude workspace (only from Supabase).
- FMP 429s if bursts exceed 300/min; `fmp.js` spaces calls at 200/min per function instance.
- Life Ledger's nightly Tiingo run fetches prices for watchlist names too (50/hour limit). Adding
  many watchlist names from the screener eats into that budget.

## Deploy (site)

Vercel project `stock-screener` from this repo, env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`
(same values as Life Ledger). Without them the site runs in demo mode with `public/sample.json`.
Add the screener's Vercel URL to Supabase → Authentication → URL Configuration → Redirect URLs so
password-reset emails work there too.

## Open items
- Moat v5 shipped 2026-11-16 (DB migration `moat_v5`, 339 reviews + 13 flags loaded, `screener-sync` v11 deployed,
  validation passed, merged to main). Fixed on the way: market position compared revenue across currencies (Ecopetrol's
  pesos showed as 77% of its industry, XOM 0.2%).
- Still open from earlier: verify the rules backtest after the history re-download (`scr_history_todo` empty, replay
  passes), and test whether moat buckets predicted returns.
- Scored stocks at calculated 1 are ~48%: mostly losses, erosion, or no market share; worth a look if the low end matters.
