// No stock may appear in a preset's / strategy's results while failing it on the numbers its page shows.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BLANK, checks, matches, PRESETS, STRATEGIES } from '../shared/criteria.js'

const cards = JSON.parse(readFileSync(new URL('../public/sample.json', import.meta.url))).cards
const f2 = (v) => Number(v.toFixed(2)), f1 = (v) => Number(v.toFixed(1)), p1 = (v) => Number((v * 100).toFixed(1))

// The same rules written against the displayed strings (Results table / stock page formatting).
function failsShown(s, c) {
  const moat = s.moatUsed ?? s.moatOverride ?? s.moat?.score ?? null
  const out = []
  if (c.moatMin != null && !(moat != null && moat >= c.moatMin)) out.push('moat')
  if (c.pegMax != null && !(s.peg != null && f2(s.peg) <= c.pegMax)) out.push('peg')
  if (c.growthMin != null && !(s.epsGrowth != null && p1(s.epsGrowth) >= c.growthMin * 100)) out.push('growth')
  if (c.debtMax != null && !(s.netDebtToEbitda != null && (c.debtMax === 0 ? s.netDebtToEbitda <= 0 : f1(s.netDebtToEbitda) <= c.debtMax))) out.push('debt')
  if (c.peMax != null && !(s.forwardPE != null && s.forwardPE > 0 && f1(s.forwardPE) <= c.peMax)) out.push('pe')
  if (c.marginMin != null && !(s.ebitdaMargin != null && p1(s.ebitdaMargin) >= c.marginMin * 100)) out.push('margin')
  if (c.profitable && s.gaapLossTtm !== false) out.push('profitable')
  if (c.betaMax != null && !(s.beta != null && f2(s.beta) <= c.betaMax)) out.push('beta')
  return out
}

for (const p of [...PRESETS, ...STRATEGIES]) {
  test(`${p.label}: every match passes on its shown numbers, and the page's box list agrees`, () => {
    const c = { ...BLANK, ...p.c }
    for (const s of cards) {
      const m = matches(s, c)
      if (m) assert.deepEqual(failsShown(s, c), [], `${s.symbol} listed under ${p.label} but fails on shown numbers`)
      assert.equal(m, checks(s, c).every((k) => k.ok), `${s.symbol}: results and page disagree`)
    }
  })
}

test('boundary: PEG 2.004 shows as 2.00 and passes PEG ≤ 2; 2.006 shows 2.01 and fails', () => {
  const c = { ...BLANK, pegMax: 2 }
  assert.equal(matches({ peg: 2.004 }, c), true)
  assert.equal(matches({ peg: 2.006 }, c), false)
})
