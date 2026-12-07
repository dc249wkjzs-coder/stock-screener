// Fair value range, downside reference levels and the entry status for one stock.
// Everything here is a mechanical reading of the data and the mandate rules, not a forecast.
import { DEFAULT_RULES } from './pillars.js';

const ok = (v) => v != null && Number.isFinite(v) && v > 0;
const median = (xs) => { const v = [...xs].sort((a, b) => a - b); const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

// Up to four independent estimates of what the stock is worth per share, with sanity rules, plus how much they agree.
// A verdict (vsMid: price vs the middle) is only given when at least two estimates remain and they roughly agree.
export const FAIR = {
  histPEMax: 40,        // an own 5-year average P/E above this comes from hype years or tiny earnings: method skipped
  growthCap: 0.25,      // growth used for the PEG-based P/E is capped at 25% (so P/E at most 2 × 25 = 50)
  growthSkip: 1.0,      // expected growth above 100% is measured from a depressed year: method skipped
  outlier: 3,           // an estimate more than 3x (or under 1/3 of) the median of the others is dropped
  tight: 0.4,           // (high − low) ÷ middle up to 40% = estimates agree
  moderate: 0.8,        //                     up to 80% = roughly agree; above = disagree, no verdict
};
const x1 = (v) => `${v.toFixed(1)}x`;
const pct0 = (v) => `${Math.round(v * 100)}%`;

export function fairValue(s, rules = DEFAULT_RULES) {
  const R = { ...DEFAULT_RULES, ...rules };
  const methods = [], skipped = [];
  if (s.dcf != null && Number.isFinite(s.dcf)) {
    if (ok(s.dcf)) methods.push({ key: 'dcf', label: 'Discounted cash flow (FMP)', value: s.dcf, how: 'FMP\'s DCF model' });
    else skipped.push({ key: 'dcf', label: 'Discounted cash flow (FMP)', why: 'the model gives a negative value' });
  }
  if (ok(s.ntmEps) && ok(s.pe5yAvg)) {
    if (s.pe5yAvg > FAIR.histPEMax) skipped.push({ key: 'histPE', label: 'Own 5-year average P/E', why: `its 5-year average P/E of ${x1(s.pe5yAvg)} comes from years of hype or very small earnings, so it isn't a sensible yardstick` });
    else methods.push({ key: 'histPE', label: 'Own 5-year average P/E', value: s.ntmEps * s.pe5yAvg, how: `next-12-month EPS $${s.ntmEps.toFixed(2)} × ${x1(s.pe5yAvg)}` });
  }
  if (ok(s.ntmEps) && ok(s.epsGrowth)) {
    if (s.epsGrowth > FAIR.growthSkip) skipped.push({ key: 'pegPE', label: `P/E at PEG ${R.pegPass} for its growth`, why: `expected growth of ${pct0(s.epsGrowth)} is measured from a weak year and won't last` });
    else {
      const g = Math.min(s.epsGrowth, FAIR.growthCap);
      const pe = R.pegPass * g * 100;
      methods.push({ key: 'pegPE', label: `P/E at PEG ${R.pegPass} for its growth`, value: s.ntmEps * pe,
        how: `$${s.ntmEps.toFixed(2)} × ${x1(pe)} (${R.pegPass} × ${(g * 100).toFixed(1)}% growth${g < s.epsGrowth ? `, capped from ${pct0(s.epsGrowth)}` : ''})` });
    }
  }
  if (ok(s.targetConsensus)) {
    methods.push({ key: 'analyst', label: 'Analysts\' 12-month target', value: s.targetConsensus,
      how: ok(s.targetLow) && ok(s.targetHigh) ? `consensus; range $${s.targetLow.toFixed(0)}–$${s.targetHigh.toFixed(0)}` : 'consensus' });
  }
  // Drop an estimate that is wildly away from the rest (needs at least 3 to judge).
  if (methods.length >= 3) {
    for (const m of [...methods]) {
      const others = methods.filter((o) => o !== m).map((o) => o.value);
      const med = median(others);
      if (m.value > med * FAIR.outlier || m.value < med / FAIR.outlier) {
        methods.splice(methods.indexOf(m), 1);
        skipped.push({ key: m.key, label: m.label, why: `$${m.value.toFixed(2)} is more than ${FAIR.outlier}x away from the other estimates` });
      }
    }
  }
  if (!methods.length) return skipped.length ? { methods, skipped, low: null, mid: null, high: null, vsMid: null, upsideToMid: null, agreement: 'none', spread: null } : null;
  const vals = methods.map((m) => m.value);
  const mid = median(vals), low = Math.min(...vals), high = Math.max(...vals);
  const spread = (high - low) / mid;
  const agreement = methods.length < 2 ? 'single' : spread <= FAIR.tight ? 'tight' : spread <= FAIR.moderate ? 'moderate' : 'wide';
  const verdict = agreement === 'tight' || agreement === 'moderate';
  const gap = s.price ? s.price / mid - 1 : null;
  return {
    methods, skipped, low, mid, high, spread, agreement,
    gap,                                                    // price vs the middle, always (for display)
    vsMid: verdict ? gap : null,                            // −0.18 = 18% below the middle; null when the estimates don't agree
    upsideToMid: verdict && s.price ? mid / s.price - 1 : null,
    vsHigh: s.price ? s.price / high - 1 : null,            // price vs the top of the range (positive = above every estimate)
  };
}

// Sell / take-profit reference levels above (and around) the price. Two kinds, each labelled:
//   chart: the swing high and Fibonacci extensions of the last move (swing low + ratio × range): 127.2%, 161.8%
//   value: the fair value middle, the top of the fair value range, and the price where the call turns to Sell
//          (middle × 1.30). Marked lowConfidence when the estimates disagree or there is only one.
// Each row: { kind, key, label, ratio?, price, pct (vs now), passed (price already at/above it) }. Sorted low → high.
export const FIB_EXTENSIONS = [1.272, 1.618];
export function sellLevels(s) {
  const p = s.price, rows = [];
  if (!p) return null;
  const f = s.fib;
  if (f) {
    const lo = f.swingLow.price, range = f.swingHigh.price - lo;
    rows.push({ kind: 'chart', key: 'swing-high', label: 'Swing high', ratio: 1, price: f.swingHigh.price, how: `highest close in 52 weeks (${f.swingHigh.date})` });
    for (const r of FIB_EXTENSIONS) rows.push({ kind: 'chart', key: `ext-${r}`, label: `Fibonacci ${(r * 100).toFixed(1)}%`, ratio: r, price: lo + r * range,
      how: `${lo.toFixed(2)} + ${r} × ${range.toFixed(2)}` });
  }
  const fair = s.kind === 'etf' ? null : s.fair;
  let lowConfidence = false;
  if (fair?.mid != null) {
    lowConfidence = !(fair.agreement === 'tight' || fair.agreement === 'moderate');
    rows.push({ kind: 'value', key: 'fair-mid', label: 'Fair value middle', price: fair.mid, how: 'median of the estimates' });
    if (fair.high > fair.mid * 1.001) rows.push({ kind: 'value', key: 'fair-high', label: 'Top of fair value range', price: fair.high, how: 'highest estimate' });
    rows.push({ kind: 'value', key: 'sell-call', label: 'Sell call starts', price: fair.mid * (1 + VERDICT.sellAbove), how: `middle + ${Math.round(VERDICT.sellAbove * 100)}%` });
  }
  if (!rows.length) return null;
  for (const r of rows) { r.pct = r.price / p - 1; r.passed = p >= r.price; }
  rows.sort((a, b) => a.price - b.price);
  const next = rows.find((r) => !r.passed) || null;
  return { rows, next, lowConfidence };
}

// Where the data says support sits below the price, and how far this stock has fallen before.
export function downside(s) {
  const p = s.price;
  if (!p) return null;
  const rows = [];
  const levels = (s.fib?.levels || []).filter((l) => l.price < p);
  for (const l of levels) rows.push({ label: `Fibonacci ${(l.ratio * 100).toFixed(l.ratio === 1 ? 0 : 1)}%${l.ratio === 1 ? ' (swing low)' : ''}`, price: l.price, pct: l.price / p - 1 });
  if (ok(s.sma200) && s.sma200 < p) rows.push({ label: '200-day average', price: s.sma200, pct: s.sma200 / p - 1 });
  if (ok(s.low52) && s.low52 < p) rows.push({ label: '52-week low', price: s.low52, pct: s.low52 / p - 1 });
  rows.sort((a, b) => b.price - a.price);
  const hi = s.high52;
  return {
    rows,
    // If this pullback became as deep as the stock's typical / deepest one (measured from the 52-week high).
    typicalFloor: ok(hi) && s.pullbackMedian != null ? { price: hi * (1 + s.pullbackMedian), pct: (hi * (1 + s.pullbackMedian)) / p - 1, depth: s.pullbackMedian } : null,
    worstFloor: ok(hi) && s.pullbackMax != null ? { price: hi * (1 + s.pullbackMax), pct: (hi * (1 + s.pullbackMax)) / p - 1, depth: s.pullbackMax } : null,
    crash: s.beta > 0 ? Math.max(-0.95, -0.25 * s.beta) : null,
  };
}

// Status, in order: mandate verdict → position against the Fibonacci levels → bounce confirmation.
//   fail | incomplete | extended | wait | zone | zone-confirmed | below
// Buy ladder = Fibonacci levels from 38.2% down to the swing low, at or below (price + zone).
export function entrySetup(s, e, rules = DEFAULT_RULES, guide = null) {
  const R = { ...DEFAULT_RULES, ...rules };
  const p = s.price, f = s.fib;
  const base = { ladder: [], zoneLevel: null, confirmed: false, checks: [] };
  if (e.overall === 'fail') return { ...base, status: 'fail', title: 'Fails mandate', detail: e.pillars[e.firstFail].why };
  if (e.overall === 'incomplete') return { ...base, status: 'incomplete', title: 'Data incomplete', detail: `Missing: ${e.missing.join(', ')}` };
  if (!f || !p) return { ...base, status: 'incomplete', title: 'No price history yet', detail: 'Fibonacci levels need price history.' };

  const entryLevels = f.levels.filter((l) => l.ratio >= R.ladderMinRatio);
  const z = R.buyZonePct;
  // In the zone: within ±z of a level.
  const zoneLevel = entryLevels.find((l) => Math.abs(p / l.price - 1) <= z) || null;
  // Bounce confirmation: close back above the 20-day average and RSI back above 30.
  const aboveMa20 = s.sma20 != null && p > s.sma20;
  const rsiOk = s.rsi14 != null && s.rsi14 > R.confirmRsi;
  const checks = [
    { label: `Close above the 20-day average${s.sma20 ? ` ($${s.sma20.toFixed(2)})` : ''}`, ok: aboveMa20 },
    { label: `RSI above ${R.confirmRsi} (now ${s.rsi14 != null ? s.rsi14.toFixed(0) : 'n/a'})`, ok: rsiOk },
  ];
  const confirmed = aboveMa20 && rsiOk;
  // Ladder: levels at or below the top of the zone, deepest last; guide split equally.
  const rungs = entryLevels.filter((l) => l.price <= p * (1 + z)).slice(0, R.ladderRungs);
  const ladder = rungs.map((l) => ({ ...l, pct: l.price / p - 1, amount: guide ? guide / rungs.length : null }));

  let status, title, detail;
  if (f.belowSwing) { status = 'below'; title = 'Below every Fibonacci level'; detail = `The price is under the swing low ($${f.swingLow.price.toFixed(2)}); no Fibonacci support below.`; }
  else if (zoneLevel) {
    status = confirmed ? 'zone-confirmed' : 'zone';
    title = confirmed ? 'Buy zone · bouncing' : 'Buy zone · wait';
    detail = `${p > zoneLevel.price ? 'Within' : 'Just under'} ${(Math.abs(p / zoneLevel.price - 1) * 100).toFixed(1)}% of the ${(zoneLevel.ratio * 100).toFixed(1)}% level ($${zoneLevel.price.toFixed(2)}).`;
  } else {
    const next = entryLevels.filter((l) => l.price < p).sort((a, b) => b.price - a.price)[0];
    if (next && f.retraced < R.extendedRetrace) { status = 'extended'; title = 'Extended, near the high'; detail = `Only ${(f.retraced * 100).toFixed(0)}% off the swing high. First entry level: ${(next.ratio * 100).toFixed(1)}% at $${next.price.toFixed(2)} (${((next.price / p - 1) * 100).toFixed(1)}%).`; }
    else if (next) { status = 'wait'; title = `Wait for $${next.price.toFixed(2)}`; detail = `Next entry level is ${(next.ratio * 100).toFixed(1)}%, ${((next.price / p - 1) * 100).toFixed(1)}% below the price.`; }
    else { status = 'below'; title = 'Below every Fibonacci level'; detail = 'No Fibonacci support below the price.'; }
  }
  return { status, title, detail, zoneLevel, confirmed, checks, ladder };
}

export const SETUP_ORDER = { 'zone-confirmed': 0, zone: 1, wait: 2, extended: 3, below: 4, incomplete: 5, fail: 6 };

// One call for the "Valuation and entry plan" panel, from that panel's two readings only:
// price vs the fair value middle (only when the estimates agree) and the Fibonacci entry status.
//   SELL  price 30%+ above the fair value middle (the backtest's weakest group; see CLAUDE.md, fairtest)
//   BUY   in a buy zone and bouncing (zone-confirmed) AND at or below the fair value middle
//   HOLD  everything else; `next` says what would turn it into a buy
// Not a forecast: each reason is listed so the call can be checked.
export const VERDICT = { sellAbove: 0.30, cheapBelow: -0.15 };
const money = (x) => `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function verdict(s) {
  const fair = s.fair, st = s.setup;
  if (!st || st.status === 'incomplete') return { call: null, title: 'No call yet', reasons: [], next: st?.detail || 'Not enough data.' };
  const v = fair?.vsMid ?? null;
  const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
  const value = v == null
    ? { ok: null, text: fair?.mid == null ? 'No fair value: not enough estimates' : fair.agreement === 'single' ? 'Fair value from one estimate only, so no price reading' : 'Fair value estimates disagree, so no price reading' }
    : v >= VERDICT.sellAbove ? { ok: false, text: `Price ${pct(v)} above the fair value middle (${money(fair.mid)})` }
    : v <= VERDICT.cheapBelow ? { ok: true, text: `Price ${pct(v)} below the fair value middle (${money(fair.mid)})` }
    : v <= 0 ? { ok: true, text: `Price ${pct(v)} below the fair value middle (${money(fair.mid)})` }
    : { ok: false, text: `Price ${pct(v)} above the fair value middle (${money(fair.mid)})` };
  const lc = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
  const timing = st.status === 'zone-confirmed' ? { ok: true, text: `In a buy zone and turning up: ${lc(st.detail)}` }
    : st.status === 'zone' ? { ok: false, text: `In a buy zone but not turning up yet: ${lc(st.detail)}` }
    : st.status === 'below' ? { ok: false, text: `Below every buy level: ${lc(st.detail)}` }
    : st.status === 'fail' ? { ok: false, text: st.detail }
    : { ok: false, text: `Not at a buy level: ${lc(st.detail)}` };
  const reasons = [value, timing];
  const first = st.ladder?.[0];
  if (v != null && v >= VERDICT.sellAbove) return { call: 'sell', title: 'Sell', sub: 'Expensive against its fair value', reasons, next: `The price would need to fall to about ${money(fair.mid)} (the fair value middle) to stop being expensive.` };
  if (st.status === 'zone-confirmed' && v != null && v <= 0) return { call: 'buy', title: 'Buy', sub: v <= VERDICT.cheapBelow ? 'Cheap, at a buy level and turning up' : 'At or below fair value, at a buy level and turning up', reasons, next: null };
  let next;
  if (st.status === 'zone-confirmed') next = v == null ? 'The timing fits, but there is no reliable fair value to confirm the price.' : `The timing fits, but the price is above the fair value middle (${money(fair.mid)}).`;
  else if (st.status === 'zone') next = 'Becomes a buy once it turns up: a close above the 20-day average with RSI above 30.';
  else if (st.status === 'below') next = 'Broke below its swing low: wait for the price to settle and new levels to form.';
  else if (first || st.status === 'extended' || st.status === 'wait') {
    const lvl = st.title?.match(/\$[\d.,]+/)?.[0] || (st.detail?.match(/\$[\d.,]+/) || [])[0];
    next = `Buy zone starts near ${lvl || 'the next Fibonacci level'}, if it turns up there${v != null && v > 0 ? ' and the price is no longer above fair value' : ''}.`;
  } else next = null;
  const sub = v != null && v <= VERDICT.cheapBelow ? 'Cheap, but not at a buy level yet' : v != null && v > 0 ? 'Above fair value, not a buy yet' : 'Not a buy yet';
  return { call: 'hold', title: 'Hold', sub: st.status === 'zone-confirmed' ? 'Good timing, price not confirmed' : sub, reasons, next };
}
