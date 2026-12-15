import { useEffect, useMemo, useRef, useState } from 'react'
import { Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import NumberInput from '../NumberInput.jsx'
import Nav from '../Nav.jsx'
import { fetchHistory, searchSymbols } from './api.js'
import { backtest, downsample } from './sim.js'
import '../App.css'
import './backtest.css'

const PERIODS = [
  { key: 1, label: '1 年前' },
  { key: 3, label: '3 年前' },
  { key: 5, label: '5 年前' },
  { key: 10, label: '10 年前' },
]

const isoDaysAgo = (years) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  return d.toISOString().slice(0, 10)
}
const TODAY = new Date().toISOString().slice(0, 10)

function useMoney(currency) {
  return useMemo(() => {
    const full = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 })
    const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const short = (n) => {
      const a = Math.abs(n)
      const s = n < 0 ? '-' : ''
      if (a >= 1e6) return `${s}$${parseFloat((a / 1e6).toFixed(2))}M`
      if (a >= 1e3) return `${s}$${parseFloat((a / 1e3).toFixed(1))}K`
      return `${s}$${Math.round(a)}`
    }
    return { money: (n) => full.format(n), price: (n) => cents.format(n), short }
  }, [currency])
}

const pct = (n, digits = 1) => (n == null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(digits)}%`)

function SymbolPicker({ value, onPick }) {
  const [q, setQ] = useState(value)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [hi, setHi] = useState(0)
  const timer = useRef(null)

  useEffect(() => setQ(value), [value])

  const onChange = (text) => {
    setQ(text)
    setOpen(true)
    clearTimeout(timer.current)
    if (text.trim().length < 1) return setItems([])
    timer.current = setTimeout(async () => {
      try {
        setItems(await searchSymbols(text.trim()))
        setHi(0)
      } catch {
        setItems([])
      }
    }, 250)
  }

  const pick = (sym) => {
    setOpen(false)
    setQ(sym)
    onPick(sym.toUpperCase())
  }

  return (
    <div className="picker">
      <input
        className="picker-input"
        value={q}
        placeholder="代码或名字，比如 VFV.TO、Apple"
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHi((h) => Math.min(items.length - 1, h + 1))
          else if (e.key === 'ArrowUp') setHi((h) => Math.max(0, h - 1))
          else if (e.key === 'Enter') pick(open && items[hi] ? items[hi].symbol : q.trim())
          else if (e.key === 'Escape') setOpen(false)
        }}
        spellCheck={false}
        autoCapitalize="characters"
      />
      {open && items.length > 0 && (
        <ul className="picker-list" role="listbox">
          {items.map((x, i) => (
            <li
              key={x.symbol}
              role="option"
              aria-selected={i === hi}
              className={i === hi ? 'hi' : ''}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(x.symbol)
              }}
            >
              <b>{x.symbol}</b>
              <span className="picker-name">{x.name}</span>
              <span className="picker-ex">{x.exchange}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ChartTooltip({ active, payload, fmt }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  const profit = r.value - r.invested
  return (
    <div className="tip">
      <div className="tip-title">{r.date}</div>
      <div className="tip-row">
        <i className="dot" style={{ background: 'var(--accent)' }} /> 市值 <b>{fmt.money(r.value)}</b>
      </div>
      <div className="tip-row">
        <i className="dot" style={{ background: 'var(--muted)' }} /> 投入 <b>{fmt.money(r.invested)}</b>
      </div>
      <div className={`tip-row ${profit >= 0 ? 'good-t' : 'bad-t'}`}>
        {profit >= 0 ? '赚' : '亏'} <b>{fmt.money(Math.abs(profit))}</b>
      </div>
      <div className="tip-row muted">股价 {fmt.price(r.price)}</div>
    </div>
  )
}

export default function Backtest() {
  const [symbol, setSymbol] = useState('VFV.TO')
  const [initial, setInitial] = useState(10000)
  const [monthly, setMonthly] = useState(500)
  const [drip, setDrip] = useState(true)
  const [period, setPeriod] = useState(5) // 年数，或 'custom'
  const [customDate, setCustomDate] = useState(isoDaysAgo(2))
  const [data, setData] = useState(null)
  const [status, setStatus] = useState({ loading: false, error: null })

  const startDate = period === 'custom' ? customDate : isoDaysAgo(period)
  // 至少取 10 年，这样切换 1/3/5/10 年不用重新取
  const fetchFrom = startDate < isoDaysAgo(10) ? startDate : isoDaysAgo(10)

  useEffect(() => {
    let alive = true
    setStatus({ loading: true, error: null })
    fetchHistory(symbol, fetchFrom)
      .then((d) => alive && (setData(d), setStatus({ loading: false, error: null })))
      .catch((e) => alive && setStatus({ loading: false, error: e.message }))
    return () => {
      alive = false
    }
  }, [symbol, fetchFrom])

  const result = useMemo(() => {
    if (!data || data.symbol?.toUpperCase() !== symbol.toUpperCase()) return null
    try {
      const params = { startDate, initial, monthly }
      const on = backtest(data, { ...params, drip: true })
      const off = backtest(data, { ...params, drip: false })
      return { main: drip ? on : off, on, off, chart: downsample((drip ? on : off).series) }
    } catch (e) {
      return { error: e.message }
    }
  }, [data, symbol, startDate, initial, monthly, drip])

  const fmt = useMoney(data?.currency || 'USD')
  const r = result?.main
  const lateStart = r && r.startDate > startDate && Date.parse(r.startDate) - Date.parse(startDate) > 10 * 86400000

  return (
    <div className="page">
      <Nav active="backtest" />
      <header className="hero">
        <div className="eyebrow">Stock Backtest</div>
        <h1>What if I had invested?</h1>
        <p>如果当初买了这只股票，每月再加一点钱，到今天收盘会值多少。</p>
      </header>

      <section className="panel bt-form">
        <div className="bt-field bt-symbol">
          <label>股票 / ETF</label>
          <SymbolPicker value={symbol} onPick={setSymbol} />
          {data && data.symbol?.toUpperCase() === symbol.toUpperCase() && (
            <div className="bt-meta">
              {data.name} · {data.exchange} · {data.currency}
            </div>
          )}
        </div>
        <div className="bt-field">
          <label>一开始投</label>
          <div className="bt-amount">
            <span>$</span>
            <NumberInput value={initial} onChange={setInitial} money />
          </div>
        </div>
        <div className="bt-field">
          <label>每月再加</label>
          <div className="bt-amount">
            <span>$</span>
            <NumberInput value={monthly} onChange={setMonthly} money />
          </div>
        </div>
        <div className="bt-field">
          <label>股息再投资</label>
          <button
            className={`switch ${drip ? 'on' : ''}`}
            role="switch"
            aria-checked={drip}
            onClick={() => setDrip((v) => !v)}
          >
            <span className="knob" />
            <span className="switch-label">{drip ? '开' : '关'}</span>
          </button>
        </div>
        <div className="bt-field bt-when">
          <label>从什么时候开始</label>
          <div className="chips">
            {PERIODS.map((p) => (
              <button key={p.key} className={`chip ${period === p.key ? 'on' : ''}`} onClick={() => setPeriod(p.key)}>
                {p.label}
              </button>
            ))}
            <button className={`chip ${period === 'custom' ? 'on' : ''}`} onClick={() => setPeriod('custom')}>
              自选日期
            </button>
            {period === 'custom' && (
              <input
                type="date"
                className="bt-date"
                value={customDate}
                max={TODAY}
                min="1970-01-01"
                onChange={(e) => e.target.value && setCustomDate(e.target.value)}
              />
            )}
          </div>
        </div>
      </section>

      {status.error && <div className="panel bt-error">{status.error}（{symbol}）</div>}
      {result?.error && <div className="panel bt-error">{result.error}</div>}
      {status.loading && !r && <div className="panel bt-loading">正在取 {symbol} 的数据…</div>}

      {r && (
        <div className={status.loading ? 'bt-dim' : ''}>
          <section className="stats four">
            <div className="stat panel highlight">
              <div className="stat-label">到今天收盘值</div>
              <div className="stat-big">{fmt.money(r.finalValue)}</div>
              <div className="stat-note">{r.endDate} 收盘</div>
            </div>
            <div className="stat panel">
              <div className="stat-label">总共投入</div>
              <div className="stat-big">{fmt.money(r.invested)}</div>
              <div className="stat-note">
                {fmt.short(initial)} + {Math.round((r.invested - initial) / (monthly || 1)) || 0} 个月 × {fmt.short(monthly)}
              </div>
            </div>
            <div className="stat panel">
              <div className="stat-label">{r.profit >= 0 ? '赚了' : '亏了'}</div>
              <div className={`stat-big ${r.profit >= 0 ? 'good-t' : 'bad-t'}`}>{fmt.money(Math.abs(r.profit))}</div>
              <div className="stat-note">总回报 {pct(r.totalReturn)}</div>
            </div>
            <div className="stat panel">
              <div className="stat-label">年化回报</div>
              <div className={`stat-big ${r.irr >= 0 ? 'good-t' : 'bad-t'}`}>{pct(r.irr)}</div>
              <div className="stat-note">按每笔钱进去的时间算（IRR）</div>
            </div>
          </section>

          <section className="panel">
            <div className="chart-head">
              <h2>
                {symbol} · {r.startDate} → {r.endDate}
              </h2>
              <span className="muted">鼠标移到图上看每一天</span>
            </div>
            {lateStart && <p className="hint warn">这只股票的数据从 {r.startDate} 才开始，就从那天算。</p>}
            <div className="chart">
              <ResponsiveContainer width="100%" height={360}>
                <ComposedChart data={result.chart} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gVal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="var(--muted)"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    minTickGap={48}
                    tickFormatter={(d) => (r.years > 2 ? d.slice(0, 4) : d.slice(0, 7))}
                  />
                  <YAxis tickFormatter={fmt.short} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} width={64} />
                  <Tooltip content={<ChartTooltip fmt={fmt} />} />
                  <Area type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2.2} fill="url(#gVal)" isAnimationActive={false} />
                  <Line type="stepAfter" dataKey="invested" stroke="var(--muted)" strokeWidth={1.6} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="legend-row">
              <span><i className="dot" style={{ background: 'var(--accent)' }} /> 市值</span>
              <span><i className="dash" /> 投入的钱</span>
            </div>
          </section>

          <section className="bt-facts">
            <div className="panel fact">
              <span className="muted">收到的股息</span>
              <b>{fmt.money(r.divTotal)}</b>
              <span className="muted small">{drip ? '全部买回了股票' : `留着现金 ${fmt.money(r.cash)}`}</span>
            </div>
            <div className="panel fact">
              <span className="muted">股息再投资多赚</span>
              <b className={result.on.finalValue - result.off.finalValue >= 0 ? 'good-t' : 'bad-t'}>
                {fmt.money(result.on.finalValue - result.off.finalValue)}
              </b>
              <span className="muted small">开 {fmt.short(result.on.finalValue)} vs 关 {fmt.short(result.off.finalValue)}</span>
            </div>
            <div className="panel fact">
              <span className="muted">现在持有</span>
              <b>{r.shares.toLocaleString('en-US', { maximumFractionDigits: 2 })} 股</b>
              <span className="muted small">今天股价 {fmt.price(r.series.at(-1).price)}</span>
            </div>
            <div className="panel fact">
              <span className="muted">股价本身</span>
              <b className={r.priceChange >= 0 ? 'good-t' : 'bad-t'}>{pct(r.priceChange)}</b>
              <span className="muted small">每年 {pct(r.priceCagr)}，不算股息</span>
            </div>
          </section>
        </div>
      )}

      <section className="panel disclaimer">
        <h2>说明（Disclaimer）</h2>
        <ul>
          <li>只是回测历史，不代表以后的表现，也不是投资建议。</li>
          <li>数据来自 Yahoo Finance 的每日收盘价，不是实时价格。价格已按拆股调整。</li>
          <li>第一笔在开始那天收盘买入；之后每月第一个交易日收盘再买。可以买零碎股。</li>
          <li>股息在除息日按当天收盘价买回（开再投资时）。没算股息的预扣税。</li>
          <li>没算交易费、税和换汇。金额用这只股票自己的货币。</li>
        </ul>
      </section>
    </div>
  )
}
