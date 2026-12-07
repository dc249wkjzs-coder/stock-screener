import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sellLevels, fairValue } from '../shared/valuation.js'

const fib = { swingHigh: { date: '2026-10-01', price: 120 }, swingLow: { date: '2026-02-01', price: 80 }, range: 40 }

test('chart sell levels: swing high and extensions from the swing low', () => {
  const r = sellLevels({ price: 100, fib, kind: 'etf' })
  const by = Object.fromEntries(r.rows.map((x) => [x.key, x]))
  assert.equal(by['swing-high'].price, 120)
  assert.ok(Math.abs(by['ext-1.272'].price - 130.88) < 1e-9)
  assert.ok(Math.abs(by['ext-1.618'].price - 144.72) < 1e-9)
  assert.equal(r.next.key, 'swing-high')
  assert.ok(Math.abs(r.next.pct - 0.2) < 1e-9)
})

test('value sell levels: middle, top of range, sell call at middle + 30%; passed rows skipped for next', () => {
  const fair = { mid: 90, high: 110, low: 80, agreement: 'tight' }
  const r = sellLevels({ price: 100, fib, fair })
  const by = Object.fromEntries(r.rows.map((x) => [x.key, x]))
  assert.equal(by['fair-mid'].passed, true)
  assert.equal(by['sell-call'].price, 117)
  assert.equal(r.next.key, 'fair-high')
  assert.equal(r.lowConfidence, false)
  assert.equal(sellLevels({ price: 100, fair: { ...fair, agreement: 'wide' } }).lowConfidence, true)
})

test('fairValue reports the gap to the top of the range', () => {
  const f = fairValue({ price: 150, targetConsensus: 100, dcf: 120 })
  assert.ok(Math.abs(f.vsHigh - 0.25) < 1e-9)
  assert.ok(f.gap > 0)
})
