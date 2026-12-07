import { Check, X, Minus } from 'lucide-react'
import { Panel } from './ui'
import { SETUP, fp, usd } from './pillarUi'
import { downside, verdict, sellLevels } from '@shared/valuation.js'
import Term from './Term'

const METHOD_TERM = { dcf: 'dcf', histPE: 'pe-5y', pegPE: 'mandate-pe', analyst: 'analyst-target' }

const TONE = {
  'zone-confirmed': 'border-gain/50 bg-gain-soft', zone: 'border-warn/40 bg-warn-soft', wait: 'border-line bg-surface-2',
  extended: 'border-line bg-surface-2', below: 'border-loss/40 bg-loss-soft', incomplete: 'border-line bg-surface-2', fail: 'border-loss/40 bg-loss-soft',
}

export default function PlanPanel({ s, guide = null }) {
  const st = s.setup
  const fair = s.fair
  const down = downside(s)
  const etf = s.kind === 'etf'
  const v = etf ? null : verdict(s)
  const sell = sellLevels(s)
  return (
    <Panel title={etf ? 'Entry plan' : 'Valuation and entry plan'} subtitle={etf ? 'Price and timing only: a fund has no single set of earnings to value, so there is no fair value or Buy/Hold/Sell call. Fixed rules, not advice.' : 'Fixed rules applied to the data: a reading of the numbers, not a forecast or advice.'}>
      {!etf && <VerdictBox v={v} />}
      <div className={`rounded-xl border px-4 py-3 mb-5 ${TONE[st.status]}`}>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted"><Term id={st.status.startsWith('zone') ? 'confirmation' : st.status === 'fail' ? 'pillars' : 'buy-zone'}>{st.status.startsWith('zone') ? 'Entry timing' : SETUP[st.status].label}</Term></div>
        <div className="text-lg font-semibold mt-0.5">{st.title}</div>
        {st.status === 'zone' && <div className="text-[13.5px] mt-0.5">The price has reached a level where stocks often stop falling, but it hasn't turned up yet.</div>}
        {st.status === 'zone-confirmed' && <div className="text-[13.5px] mt-0.5">The price reached a level where stocks often stop falling, and it's now turning up.</div>}
        <div className="text-[13.5px] text-muted mt-0.5">{st.detail}</div>
        {['zone', 'zone-confirmed', 'wait', 'extended'].includes(st.status) && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-[13px]">
            {st.checks.map((c) => (
              <span key={c.label} className={`inline-flex items-center gap-1 ${c.ok ? 'text-gain' : 'text-muted'}`}>
                {c.ok ? <Check size={14} /> : <X size={14} />}{c.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className={`grid gap-6 ${etf ? 'lg:grid-cols-2' : 'lg:grid-cols-3'}`}>
        {!etf && <div>
          <div className="label mb-2"><Term id="fair-value">Fair value</Term></div>
          {fair && fair.mid != null ? (
            <>
              <div className="mb-2"><AgreeBadge fair={fair} /></div>
              <RangeBar low={fair.low} mid={fair.mid} high={fair.high} price={s.price} />
              <div className="text-[13.5px] mt-3">
                Range {usd(fair.low)} – {usd(fair.high)}, middle <b>{usd(fair.mid)}</b>.{' '}
              </div>
              <ValueGap fair={fair} />
              <table className="w-full text-[12.5px] mt-3">
                <tbody>
                  {fair.methods.map((m) => (
                    <tr key={m.key} className="border-t border-line/60">
                      <td className="py-1.5 pr-2"><Term id={METHOD_TERM[m.key]}>{m.label}</Term><div className="text-faint text-[11.5px]">{m.how}</div></td>
                      <td className="py-1.5 num text-right align-top">{usd(m.value)}</td>
                      <td className={`py-1.5 num text-right align-top pl-2 ${m.value > s.price ? 'text-gain' : 'text-loss'}`}>{fp(m.value / s.price - 1, 0)}</td>
                    </tr>
                  ))}
                  {fair.skipped.map((m) => (
                    <tr key={`x-${m.key}`} className="border-t border-line/60 text-faint">
                      <td className="py-1.5 pr-2" colSpan={3}><span className="line-through">{m.label}</span> · left out: {m.why}.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : <div className="text-muted text-[13px]">Not enough usable data for a fair value (needs earnings estimates, a DCF or analyst targets).{fair?.skipped?.length ? ` Left out: ${fair.skipped.map((m) => `${m.label} (${m.why})`).join('; ')}.` : ''}</div>}
        </div>}

        <div>
          <SellLevels sell={sell} etf={etf} />
          <div className="label mb-2"><Term id="buy-ladder">Buy levels</Term> (<Term id="fibonacci">Fibonacci</Term> only)</div>
          {st.ladder.length ? (
            <>
              <table className="w-full text-[13px]">
                <thead><tr className="text-muted text-[11px] uppercase tracking-wider"><th className="text-left pb-1">Level</th><th className="text-right pb-1">Price</th><th className="text-right pb-1">vs now</th>{guide > 0 && <th className="text-right pb-1">Amount</th>}</tr></thead>
                <tbody>
                  {st.ladder.map((l) => (
                    <tr key={l.ratio} className={`border-t border-line/60 ${st.zoneLevel?.ratio === l.ratio ? 'font-semibold text-accent' : ''}`}>
                      <td className="py-1.5 num">{(l.ratio * 100).toFixed(l.ratio === 1 ? 0 : 1)}%{l.ratio === 1 ? ' swing low' : ''}</td>
                      <td className="py-1.5 num text-right">{usd(l.price)}</td>
                      <td className="py-1.5 num text-right">{fp(l.pct, 1)}</td>
                      {guide > 0 && <td className="py-1.5 num text-right">{usd(l.amount)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-[12px] text-faint mt-2">
                                Levels from the 38.2% retracement down to the swing low.{fair?.mid != null && st.ladder.some((l) => l.price < fair.mid) ? ` Every level shown is ${st.ladder.every((l) => l.price < fair.low) ? 'below the whole fair value range' : 'below the fair value middle'} ${usd(fair.mid)}.` : ''}
              </div>
            </>
          ) : <div className="text-muted text-[13px]">No Fibonacci levels at or below the price.</div>}
        </div>

        <div>
          <div className="label mb-2"><Term id="pullback">How far it could fall</Term> (reference levels)</div>
          {down ? (
            <>
              <table className="w-full text-[13px]">
                <tbody>
                  {down.rows.slice(0, 6).map((r) => (
                    <tr key={r.label} className="border-t border-line/60 first:border-0">
                      <td className="py-1.5">{r.label}</td>
                      <td className="py-1.5 num text-right">{usd(r.price)}</td>
                      <td className="py-1.5 num text-right text-loss">{fp(r.pct, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-[12.5px] text-muted mt-3 grid gap-1">
                {down.typicalFloor && (down.typicalFloor.price >= s.price
                  ? <div>Typical pullback: {fp(Math.abs(down.typicalFloor.depth), 0)} from a high (median of its {s.pullbackCount} drops of 5%+ in ~2 years). Today it is already {fp(Math.abs(s.price / s.high52 - 1), 0)} below its 52-week high, deeper than usual.</div>
                  : <div>Typical pullback: {fp(Math.abs(down.typicalFloor.depth), 0)} from a high (median of its {s.pullbackCount} drops of 5%+ in ~2 years), which would be <span className="num">{usd(down.typicalFloor.price)}</span> ({fp(down.typicalFloor.pct, 1)} from here).</div>)}
                {down.worstFloor && (down.worstFloor.price >= s.price
                  ? <div>Deepest pullback in ~2 years: {fp(Math.abs(down.worstFloor.depth), 0)}. Today's drop is at least as deep.</div>
                  : <div>Deepest pullback in ~2 years: {fp(Math.abs(down.worstFloor.depth), 0)}, which would be <span className="num">{usd(down.worstFloor.price)}</span> ({fp(down.worstFloor.pct, 1)} from here).</div>)}
                {down.crash != null && <div>Crash test (QQQ −25% × beta {s.beta?.toFixed(2)}): {fp(down.crash, 0)}.</div>}
              </div>
            </>
          ) : <div className="text-muted text-[13px]">No price history yet.</div>}
        </div>
      </div>
    </Panel>
  )
}

export const CALL_STYLE = {
  buy: { box: 'border-gain/50 bg-gain-soft', pill: 'bg-gain text-white' },
  hold: { box: 'border-warn/40 bg-warn-soft', pill: 'bg-warn text-white' },
  sell: { box: 'border-loss/40 bg-loss-soft', pill: 'bg-loss text-white' },
}

// The headline call: Buy / Hold / Sell, its two reasons and what would change it.
function VerdictBox({ v }) {
  if (!v.call) return (
    <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 mb-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted"><Term id="verdict">The call</Term></div>
      <div className="text-lg font-semibold mt-0.5">{v.title}</div>
      <div className="text-[13.5px] text-muted mt-0.5">{v.next}</div>
    </div>
  )
  const c = CALL_STYLE[v.call]
  return (
    <div className={`rounded-xl border px-4 py-3.5 mb-4 ${c.box}`}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted"><Term id="verdict">The call</Term></div>
      <div className="flex flex-wrap items-center gap-3 mt-1">
        <span className={`rounded-full px-4 py-1 text-[20px] font-bold tracking-wide ${c.pill}`}>{v.title.toUpperCase()}</span>
        <span className="text-[15px] font-semibold">{v.sub}</span>
      </div>
      <ul className="grid gap-1 mt-3 text-[13.5px]">
        {v.reasons.map((r) => (
          <li key={r.text} className="flex gap-2 items-start">
            <span className={`shrink-0 mt-0.5 ${r.ok ? 'text-gain' : r.ok === false ? 'text-loss' : 'text-muted'}`}>{r.ok ? <Check size={15} /> : r.ok === false ? <X size={15} /> : <Minus size={15} />}</span>
            <span>{r.text}</span>
          </li>
        ))}
      </ul>
      {v.next && <div className="text-[13px] text-muted mt-2"><b className="text-fg">What would change it:</b> {v.next}</div>}
    </div>
  )
}

// Horizontal bar: fair value range with the middle and the current price marked.
function RangeBar({ low, mid, high, price }) {
  const lo = Math.min(low, price) * 0.97, hi = Math.max(high, price) * 1.03
  const x = (v) => `${((v - lo) / (hi - lo)) * 100}%`
  const pos = (price - lo) / (hi - lo)
  return (
    <div className="relative h-10">
      <div className="absolute top-4 h-2 rounded-full bg-surface-2 inset-x-0" />
      <div className="absolute top-4 h-2 rounded-full bg-gain/30" style={{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }} />
      <div className="absolute top-3 h-4 w-0.5 bg-gain" style={{ left: x(mid) }} title={`Middle ${usd(mid)}`} />
      <div className="absolute top-2 -translate-x-1/2 w-3 h-3 rounded-full bg-fg border-2 border-surface" style={{ left: x(price) }} />
      {/* The label stays inside the bar: anchored left near the left edge, right near the right edge. */}
      <div className={`absolute top-6 text-[10.5px] num font-semibold whitespace-nowrap ${pos < 0.2 ? '' : pos > 0.8 ? '-translate-x-full' : '-translate-x-1/2'}`}
        style={{ left: pos < 0.2 ? `max(0px, calc(${x(price)} - 6px))` : pos > 0.8 ? `min(100%, calc(${x(price)} + 6px))` : x(price) }}>now {usd(price)}</div>
    </div>
  )
}

// How much the fair value estimates agree: (highest − lowest) ÷ middle.
function AgreeBadge({ fair }) {
  const t = {
    tight: ['Estimates agree', 'bg-gain-soft text-gain'],
    moderate: ['Estimates roughly agree', 'bg-surface-2 text-fg'],
    wide: ['Estimates disagree', 'bg-warn-soft text-warn'],
    single: ['Only one estimate', 'bg-warn-soft text-warn'],
  }[fair.agreement]
  if (!t) return null
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${t[1]}`} title="Spread between the highest and lowest estimate, as a share of the middle">
      {t[0]}{fair.spread != null && fair.agreement !== 'single' ? ` · spread ${Math.round(fair.spread * 100)}%` : ''}
    </span>
  )
}

// How over- or undervalued the price is: vs the middle and vs the top of the fair value range, always shown;
// flagged "low confidence" when the estimates disagree (then it doesn't count towards the call).
function ValueGap({ fair }) {
  if (fair.gap == null) return null
  const weak = !(fair.agreement === 'tight' || fair.agreement === 'moderate')
  const word = (g) => (g > 0 ? 'overvalued' : 'undervalued')
  const tone = weak ? 'text-fg' : fair.gap > 0 ? 'text-loss' : 'text-gain'
  return (
    <div className={`rounded-lg border px-3 py-2 mt-3 ${weak ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface-2'}`}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className={`text-[22px] font-bold num ${tone}`}>{fair.gap > 0 ? '+' : '−'}{fp(Math.abs(fair.gap), 0)}</span>
        <span className="text-[13.5px] font-semibold">{`${word(fair.gap)} vs the fair value middle`}</span>
        {weak && <span className="rounded-full bg-warn text-white px-2 py-px text-[11px] font-semibold">Low confidence</span>}
      </div>
      {fair.vsHigh != null && fair.agreement !== 'single' && (
        <div className="text-[13px] mt-0.5">
          {fair.vsHigh > 0
            ? <>Price is <b className="text-loss num">{fp(fair.vsHigh, 0)} above</b> even the highest estimate.</>
            : <>Price is <b className="num">{fp(Math.abs(fair.vsHigh), 0)} below</b> the highest estimate.</>}
        </div>
      )}
      {weak && <div className="text-[12.5px] text-muted mt-1">{fair.agreement === 'single' ? 'Only one estimate is usable, so this is a rough reading and doesn\'t count towards the call.' : 'The estimates disagree a lot, so this is a rough reading and doesn\'t count towards the call.'}</div>}
    </div>
  )
}

// Sell / take-profit reference levels: chart levels (swing high, Fibonacci extensions) and fair value levels.
function SellLevels({ sell, etf }) {
  if (!sell) return null
  return (
    <div className="mb-5">
      <div className="label mb-2"><Term id="sell-levels">Sell levels</Term> (reference)</div>
      <table className="w-full text-[13px]">
        <thead><tr className="text-muted text-[11px] uppercase tracking-wider"><th className="text-left pb-1">Level</th><th className="text-right pb-1">Price</th><th className="text-right pb-1">vs now</th></tr></thead>
        <tbody>
          {[...sell.rows].reverse().map((r) => (
            <tr key={r.key} title={r.how} className={`border-t border-line/60 ${r.passed ? 'text-faint' : sell.next?.key === r.key ? 'font-semibold text-loss' : ''}`}>
              <td className="py-1.5">
                <span className={`mr-1.5 inline-block rounded px-1 text-[10px] font-semibold uppercase tracking-wider align-middle ${r.kind === 'chart' ? 'bg-surface-2 text-muted' : 'bg-accent/10 text-accent'}`}>{r.kind === 'chart' ? 'Chart' : 'Value'}</span>
                {r.key.startsWith('ext-') ? <Term id="fib-extension">{r.label}</Term> : r.key === 'swing-high' ? <Term id="swing">{r.label}</Term> : r.key === 'sell-call' ? <Term id="verdict">{r.label}</Term> : r.label}
                {r.passed && <span className="ml-1 text-[11px]">· passed</span>}
              </td>
              <td className="py-1.5 num text-right">{usd(r.price)}</td>
              <td className="py-1.5 num text-right">{r.pct >= 0 ? '+' : ''}{fp(r.pct, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-[12px] text-faint mt-2">
        Places where a rising price often stalls (chart) or looks stretched against its fair value (value). The next one up is in red. {sell.lowConfidence && !etf ? 'Value levels are low confidence: the fair value estimates disagree. ' : ''}Reference levels, not a forecast.
      </div>
    </div>
  )
}
