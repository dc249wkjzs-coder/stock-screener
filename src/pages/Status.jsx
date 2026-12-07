import { useEffect, useState } from 'react'
import { useData } from '@/lib/data'
import { DEMO, supabase } from '@/lib/supabase'
import { Panel } from '@/components/ui'
import { Link } from 'react-router-dom'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import { ago, date as fdate } from '@/lib/format'

const TASKS = {
  universe: 'Stock list + closing prices (weekdays after the US close)',
  backfill: 'Price history for new stocks',
  fundamentals: 'Fundamentals, 25 stocks at a time (weekly refresh)',
  score: 'Scores and technicals (hourly)',
}

export default function Status() {
  const d = useData()
  const [info, setInfo] = useState(null)
  useEffect(() => {
    if (DEMO) { setInfo({ runs: [], counts: {} }); return }
    const count = (t, f) => f(supabase.from(t).select('symbol', { count: 'exact', head: true })).then((r) => r.count)
    Promise.all([
      supabase.from('scr_runs').select('*').order('id', { ascending: false }).limit(40),
      count('scr_stocks', (q) => q.eq('active', true)),
      count('scr_stocks', (q) => q.eq('active', true).not('fundamentals_at', 'is', null)),
      count('scr_prices', (q) => q.not('backfilled_at', 'is', null)),
      count('scr_stocks', (q) => q.eq('active', true).not('error', 'is', null)),
    ]).then(([runs, total, fund, prices, errs]) => setInfo({ runs: runs.data || [], counts: { total, fund, prices, errs } }))
  }, [])
  if (!info) return <div className="text-muted">Loading…</div>
  const c = info.counts
  const last = (t) => info.runs.find((r) => r.task === t)
  return (
    <div className="grid gap-5">
      <div className="card p-5 grid grid-cols-2 md:grid-cols-4 gap-5">
        <Stat label="Stocks tracked" v={c.total} />
        <Stat label="With fundamentals" v={`${c.fund ?? 0}`} sub={c.total ? `${Math.round((c.fund / c.total) * 100)}%` : ''} />
        <Stat label="With price history" v={`${c.prices ?? 0}`} sub={c.total ? `${Math.round((c.prices / c.total) * 100)}%` : ''} />
        <Stat label="Scored" v={d.stocks.length} sub={`updated ${ago(d.lastScored)}`} />
      </div>
      <HealthPanel d={d} />
      <Panel title="Jobs" subtitle="All run inside your Supabase project; nothing needs to stay open.">
        <table className="grid-table">
          <thead><tr><th>Job</th><th className="text-left!">Last run</th><th className="text-left!">Result</th><th>FMP calls</th></tr></thead>
          <tbody>
            {Object.entries(TASKS).map(([t, label]) => {
              const r = last(t)
              return (
                <tr key={t}>
                  <td>{label}</td>
                  <td className="text-left!">{r ? ago(r.started_at) : 'not yet'}</td>
                  <td className={`text-left! whitespace-normal ${r?.ok === false ? 'text-loss' : ''}`}>{r ? (r.ok == null ? 'running…' : summary(r)) : '—'}</td>
                  <td className="num">{r?.calls ?? '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Panel>
      {c.errs > 0 && <p className="text-[13px] text-muted px-1">{c.errs} stocks have some missing FMP data (common for recent listings and some financials); they show "No data" on the affected pillars.</p>}
    </div>
  )
}

function summary(r) {
  const x = r.detail || {}
  if (x.error) return x.error
  if (r.task === 'universe') return `${x.stocks} stocks, ${x.appended} closes for ${x.date}`
  if (r.task === 'backfill') return `${x.done} loaded, ${x.remaining} to go`
  if (r.task === 'fundamentals') return `${x.done} stocks refreshed${x.failed?.length ? `, ${x.failed.length} failed` : ''}`
  if (r.task === 'score') return `${x.scored} stocks scored`
  return 'ok'
}

function Stat({ label, v, sub, raw }) {
  return <div><div className="label">{label}</div><div className="num text-2xl font-semibold mt-1">{v ?? '—'}</div>{sub && <div className="text-[12.5px] text-muted" translate={raw ? 'no' : undefined}>{sub}</div>}</div>
}

// Big, well-known names that must always be present with today's figures (a quick sign the data load worked).
const KEY = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'AVGO', 'UNH', 'FTNT', 'JPM', 'V', 'LLY']
const DAY = 86400000

// Daily health check: every stock accounted for, nothing silently missing.
function HealthPanel({ d }) {
  const [db, setDb] = useState(null)
  useEffect(() => {
    if (DEMO) { setDb({ dropped: [], failed: [], staleFund: [] }); return }
    const since = new Date(Date.now() - 30 * DAY).toISOString()
    Promise.all([
      supabase.from('scr_stocks').select('symbol,name,scored_at').eq('active', false).gte('scored_at', since).order('symbol').limit(200),
      supabase.from('scr_stocks').select('symbol,name,error').eq('active', true).not('error', 'is', null).order('symbol').limit(200),
      supabase.from('scr_stocks').select('symbol,name,fundamentals_at').eq('active', true).lt('fundamentals_at', new Date(Date.now() - 14 * DAY).toISOString()).order('symbol').limit(200),
    ]).then(([a, b, c]) => setDb({ dropped: a.data || [], failed: b.data || [], staleFund: c.data || [] }))
  }, [])
  const stocks = d.stocks
  const lastPrice = stocks.reduce((m, s) => (s.priceDate && s.priceDate > m ? s.priceDate : m), '')
  const stalePrice = stocks.filter((s) => !s.priceDate || s.priceDate < lastPrice)
  const lastFund = stocks.reduce((m, s) => (s.fundamentalsAt && s.fundamentalsAt > m ? s.fundamentalsAt : m), '')
  const keyMissing = KEY.filter((k) => !d.bySymbol[k])
  const keyStale = KEY.filter((k) => d.bySymbol[k] && d.bySymbol[k].priceDate < lastPrice)
  const pending = d.pending || []
  if (!db) return <Panel title="Health check"><div className="text-muted text-[13px]">Checking…</div></Panel>
  const problems = [
    { label: 'Large companies missing', list: keyMissing.map((x) => ({ symbol: x })), note: 'These should always be present.' },
    { label: 'Large companies with an old price', list: keyStale.map((x) => ({ symbol: x })) },
    { label: 'Failed to load (last download returned an error)', list: db.failed.map((r) => ({ symbol: r.symbol, note: String(r.error).slice(0, 80) })) },
    { label: 'In the stock list but no figures yet', list: pending.map((r) => ({ symbol: r.symbol, note: r.name })) },
    { label: 'Dropped out of the provider\'s list in the last 30 days', list: db.dropped.map((r) => ({ symbol: r.symbol, note: r.name })), note: 'Delisted, merged, below $500M, or the provider switched share class (as GOOG → GOOGL did).' },
    { label: 'Price older than the latest close', list: stalePrice.map((s) => ({ symbol: s.symbol, note: s.priceDate || 'no price' })) },
    { label: 'Fundamentals older than 14 days', list: db.staleFund.map((r) => ({ symbol: r.symbol, note: r.fundamentals_at?.slice(0, 10) })) },
  ]
  const bad = problems.filter((p) => p.list.length)
  const ok = !keyMissing.length && !keyStale.length && !db.failed.length
  return (
    <Panel title="Health check" subtitle="Worked out each time this page opens, from the stored data.">
      <div className={`flex items-center gap-2 rounded-xl px-3 py-2 mb-4 text-[14px] font-semibold ${ok ? 'bg-gain-soft text-gain' : 'bg-loss-soft text-loss'}`}>
        {ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
        {ok ? 'Passing: all large companies present with the latest price, no failed downloads.' : 'Needs attention: see the lists below.'}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <Stat label="Stocks covered" v={stocks.length} sub={`+ ${d.etfs.length} ETFs`} />
        <Stat label="Latest price date" v={lastPrice ? fdate(lastPrice) : '—'} sub={`${stocks.length - stalePrice.length} stocks on it`} />
        <Stat label="Latest fundamentals refresh" v={lastFund ? fdate(lastFund.slice(0, 10)) : '—'} sub="each stock refreshed weekly" />
        <Stat label="Large-company check" v={`${KEY.length - keyMissing.length}/${KEY.length}`} sub={KEY.join(' ')} raw />
      </div>
      {bad.length ? (
        <div className="grid gap-3">
          {bad.map((p) => (
            <div key={p.label}>
              <div className="text-[13.5px] font-semibold">{p.label} <span className="text-muted font-normal">({p.list.length})</span></div>
              {p.note && <div className="text-[12.5px] text-muted">{p.note}</div>}
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {p.list.slice(0, 60).map((r) => (
                  <Link key={r.symbol} to={`/stock/${r.symbol}`} title={r.note || ''} className="rounded-md bg-surface-2 px-2 py-0.5 text-[12.5px] num hover:text-accent" translate="no">{r.symbol}</Link>
                ))}
                {p.list.length > 60 && <span className="text-[12.5px] text-muted">+{p.list.length - 60} more</span>}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="text-[13px] text-muted">No stocks missing, failed, dropped or out of date.</div>}
    </Panel>
  )
}
