import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import NumberInput from '../NumberInput.jsx'
import Nav from '../Nav.jsx'
import { fetchHistory, searchSymbols } from './api.js'
import { FREQUENCIES, backtest, downsample, mergeSeries } from './sim.js'
import '../App.css'
import './backtest.css'

const SUGGESTED = [
  { symbol: 'AAPL', label: 'Apple' },
  { symbol: 'TSLA', label: 'Tesla' },
  { symbol: 'GOOGL', label: 'Google' },
  { symbol: 'MSFT', label: 'Microsoft' },
  { symbol: 'VOO', label: 'S&P 500（美元）' },
  { symbol: 'VFV.TO', label: 'S&P 500（加元）' },
]
const QUICK_DATES = [1, 3, 5, 10]
// 每只股票单独请求一次 Worker，没有硬上限；页面上最多 5 只，图才看得清
const MAX_COMPARE = 5
const LINE_COLORS = ['var(--accent)', 'var(--have)', 'var(--good)', 'var(--work)', 'var(--pink)']

// 用本地日期，不用 UTC：温哥华晚上 5 点以后 UTC 已经是第二天，"5 年前"会差一天
const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const yearsAgo = (n) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - n)
  return localIso(d)
}
const TODAY = localIso(new Date())
// 加元交易所的代码后缀；搜索结果没有货币，先按后缀猜，取到数据后以数据为准
const guessCurrency = (sym) => (/\.(TO|V|NE|CN)$/i.test(sym) ? 'CAD' : 'USD')

function makeFmt(currency) {
  // narrowSymbol：加元也显示成 "$"，不是 "CA$"；货币另外写在旁边
  const full = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 })
  const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const short = (n) => {
    const a = Math.abs(n)
    const s = n < 0 ? '-' : ''
    if (a >= 1e6) return `${s}$${parseFloat((a / 1e6).toFixed(2))}M`
    if (a >= 1e3) return `${s}$${parseFloat((a / 1e3).toFixed(1))}K`
    return `${s}$${Math.round(a)}`
  }
  return { money: (n) => full.format(n), price: (n) => cents.format(n), short }
}

const pct = (n, digits = 1) => (n == null || Number.isNaN(n) ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(digits)}%`)

function Help({ text }) {
  return (
    <span className="help" tabIndex={0} role="note" aria-label={text} data-tip={text}>
      ?
    </span>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

// 搜索框：选中一个（点列表或按回车）就交给 onPick，然后清空，方便接着加下一只
function SymbolPicker({ onPick, disabled, placeholder = '输入代码或名字，再从列表里选' }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [hi, setHi] = useState(0)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const timer = useRef(null)
  const latest = useRef('') // 只用最后一次输入的结果，慢回来的旧结果丢掉
  const listId = useId()

  const onChange = (text) => {
    setQ(text)
    setOpen(true)
    clearTimeout(timer.current)
    const query = text.trim()
    latest.current = query
    if (!query) {
      setSearching(false)
      return setItems([])
    }
    setSearching(true)
    timer.current = setTimeout(async () => {
      let found = []
      let err = null
      try {
        found = await searchSymbols(query)
      } catch (e) {
        err = e.message === 'Failed to fetch' ? '连不上行情服务' : e.message
      }
      if (latest.current !== query) return
      setItems(found)
      setSearchError(err)
      setHi(0)
      setSearching(false)
    }, 200)
  }

  const pick = (sym) => {
    const s = sym.trim().toUpperCase()
    if (!s) return
    onPick(s)
    setOpen(false)
    setQ('')
    setItems([])
    latest.current = ''
  }

  return (
    <div className="picker">
      <div className="field-box">
        <input
          className="picker-input"
          // 搜索框，不是登录框：别让浏览器和密码管理器弹"自动填充"
          type="search"
          name="ticker-search"
          autoComplete="off"
          autoCorrect="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && items.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && items[hi] ? `${listId}-${hi}` : undefined}
          value={q}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => {
            e.target.select()
            if (items.length) setOpen(true)
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setHi((h) => Math.min(items.length - 1, h + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHi((h) => Math.max(0, h - 1))
            } else if (e.key === 'Enter') pick(open && items[hi] ? items[hi].symbol : q)
            else if (e.key === 'Escape') setOpen(false)
          }}
          spellCheck={false}
          autoCapitalize="characters"
          aria-label="股票代码"
        />
        <span className="field-icon">
          <SearchIcon />
        </span>
      </div>
      {open && q.trim() && (searching || items.length === 0) && (
        <div className="picker-list picker-status">
          {searching
            ? '搜索中…'
            : searchError
              ? `${searchError}。也可以按回车直接用 "${q.trim().toUpperCase()}"`
              : `没找到 "${q.trim()}"，按回车直接用这个代码`}
        </div>
      )}
      {open && !searching && items.length > 0 && (
        <ul className="picker-list" role="listbox" id={listId}>
          {items.map((x, i) => (
            <li
              key={x.symbol}
              id={`${listId}-${i}`}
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

function Step({ n, title, children, optional }) {
  return (
    <div className="step">
      <div className="step-head">
        <span className={`step-num ${optional ? 'opt' : ''}`}>{optional ? '+' : n}</span>
        <h3>{title}</h3>
      </div>
      <div className="step-body">{children}</div>
    </div>
  )
}

function ChartTooltip({ active, payload, runs, fmt }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="tip">
      <div className="tip-title">{row.date}</div>
      {runs.map((r, i) =>
        row[r.key] == null ? null : (
          <div className="tip-row" key={r.key}>
            <i className="dot" style={{ background: LINE_COLORS[i] }} /> {runs.length > 1 ? r.label : '市值'}
            <b>
              {fmt.money(row[r.key])}
              {row.invested > 0 && (
                <span className={`tip-pct ${row[r.key] >= row.invested ? 'good-t' : 'bad-t'}`}> {pct(row[r.key] / row.invested - 1)}</span>
              )}
            </b>
          </div>
        ),
      )}
      <div className="tip-row">
        <i className="dot" style={{ background: 'var(--muted)' }} /> 投入 <b>{fmt.money(row.invested ?? 0)}</b>
      </div>
      {runs.length === 1 && row[runs[0].key] != null && (
        <div className={`tip-row ${row[runs[0].key] >= row.invested ? 'good-t' : 'bad-t'}`}>
          {row[runs[0].key] >= row.invested ? '赚' : '亏'} <b>{fmt.money(Math.abs(row[runs[0].key] - row.invested))}</b>
        </div>
      )}
    </div>
  )
}

function Results({ runs, params }) {
  const main = runs[0]
  const r = main.result
  const fmt = makeFmt(main.data.currency)
  const single = runs.length === 1
  const mixedCurrency = new Set(runs.map((x) => x.data.currency)).size > 1
  const chart = useMemo(() => downsample(mergeSeries(runs)), [runs])
  // 横轴刻度：长于 2 年每年一个（那年第一个点），短的每 3 个月一个，避免重复的年份
  const ticks = useMemo(() => {
    const long = r.years > 2
    const seen = new Set()
    return chart
      .filter((p) => {
        const k = long ? p.date.slice(0, 4) : p.date.slice(0, 7)
        const month = Number(p.date.slice(5, 7))
        if (seen.has(k) || (!long && (month - 1) % 3 !== 0)) return false
        seen.add(k)
        return true
      })
      .map((p) => p.date)
  }, [chart, r.years])
  const lateStarts = runs.filter((x) => Date.parse(x.result.startDate) - Date.parse(params.startDate) > 10 * 86400000)
  const freqLabel = FREQUENCIES.find((f) => f.key === params.frequency)?.label
  // "5 年" / "10 年"；不是整年就写一位小数
  const periodLabel = Math.abs(r.years - Math.round(r.years)) < 0.05 ? `${Math.round(r.years)} 年` : `${r.years.toFixed(1)} 年`
  const ranked = runs.map((x, i) => ({ ...x, color: LINE_COLORS[i] })).sort((a, b) => b.result.totalReturn - a.result.totalReturn)

  return (
    <>
      {single ? (
        <section className="stats four">
          <div className="stat panel highlight">
            <div className="stat-label">到今天收盘值</div>
            <div className="stat-big">{fmt.money(r.finalValue)}</div>
            <div className="stat-note">{r.endDate} 收盘 · {main.data.currency}</div>
          </div>
          <div className="stat panel">
            <div className="stat-label">总共投入</div>
            <div className="stat-big">{fmt.money(r.invested)}</div>
            <div className="stat-note">
              {fmt.short(params.initial)}
              {r.contributions > 0 && ` + ${r.contributions} 次 × ${fmt.short(params.contribution)}`}
            </div>
          </div>
          <div className="stat panel">
            <div className="stat-label">{r.profit >= 0 ? '赚了' : '亏了'}</div>
            <div className={`stat-big ${r.profit >= 0 ? 'good-t' : 'bad-t'}`}>{fmt.money(Math.abs(r.profit))}</div>
            <div className="stat-note">总回报 {pct(r.totalReturn)}</div>
          </div>
          <div className="stat panel">
            <div className="stat-label">
              年化回报 <Help text="按每一笔钱放进去的时间来算（IRR）。中途加的钱只算它在里面的那段时间。" />
            </div>
            <div className={`stat-big ${r.irr >= 0 ? 'good-t' : 'bad-t'}`}>{pct(r.irr)}</div>
            <div className="stat-note">{r.years.toFixed(1)} 年</div>
          </div>
        </section>
      ) : (
        <section className="panel compare">
          <h2>比较结果</h2>
          {mixedCurrency && <p className="hint warn">这几只股票的货币不一样，金额没有换汇，不能直接比大小。看年化回报更准。</p>}
          <div className="compare-grid">
            {runs.map((x, i) => {
              const f = makeFmt(x.data.currency)
              const best = runs.every((y) => (y.result.irr ?? -9) <= (x.result.irr ?? -9))
              return (
                <div key={x.key} className={`compare-card ${best ? 'best' : ''}`} style={{ '--line': LINE_COLORS[i] }}>
                  <div className="compare-top">
                    <b>{x.label}</b>
                    {best && <span className="tag rest">最好</span>}
                  </div>
                  <div className="compare-name">{x.data.name}</div>
                  <div className="compare-big">{f.money(x.result.finalValue)}</div>
                  <dl>
                    <dt>投入</dt>
                    <dd>{f.money(x.result.invested)}</dd>
                    <dt>{x.result.profit >= 0 ? '赚了' : '亏了'}</dt>
                    <dd className={x.result.profit >= 0 ? 'good-t' : 'bad-t'}>{f.money(Math.abs(x.result.profit))}</dd>
                    <dt>年化</dt>
                    <dd className={x.result.irr >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.irr)}</dd>
                    <dt>股息</dt>
                    <dd>{f.money(x.result.divTotal)}</dd>
                  </dl>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="chart-head">
          <h2>
            {runs.map((x) => x.label).join(' vs ')} · {r.startDate} → {r.endDate}
          </h2>
          <span className="muted">鼠标移到图上看每一天</span>
        </div>
        {/* 每只的总回报，从高到低 */}
        <div className="returns-row">
          <span className="returns-label">{periodLabel}总回报</span>
          {ranked.map((x) => (
            <span key={x.key} className="return-pill" style={{ '--line': x.color }}>
              <i className="dot" />
              {single ? '' : <b>{x.label}</b>}
              <strong className={x.result.totalReturn >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.totalReturn)}</strong>
            </span>
          ))}
        </div>
        {lateStarts.map((x) => (
          <p key={x.key} className="hint warn">
            {x.label} 的数据从 {x.result.startDate} 才开始，就从那天算。
          </p>
        ))}
        <div className="chart">
          <ResponsiveContainer width="100%" height={360}>
            <ComposedChart data={chart} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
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
                ticks={ticks}
                interval="preserveStartEnd"
                minTickGap={24}
                tickFormatter={(d) => (r.years > 2 ? d.slice(0, 4) : d.slice(0, 7))}
              />
              <YAxis tickFormatter={fmt.short} stroke="var(--muted)" tickLine={false} axisLine={false} fontSize={12} width={64} />
              <Tooltip content={<ChartTooltip runs={runs} fmt={fmt} />} />
              {single ? (
                <Area type="monotone" dataKey={main.key} stroke="var(--accent)" strokeWidth={2.2} fill="url(#gVal)" isAnimationActive={false} />
              ) : (
                runs.map((x, i) => (
                  <Line key={x.key} type="monotone" dataKey={x.key} stroke={LINE_COLORS[i]} strokeWidth={2.2} dot={false} isAnimationActive={false} />
                ))
              )}
              <Line type="stepAfter" dataKey="invested" stroke="var(--muted)" strokeWidth={1.6} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="legend-row">
          {runs.map((x, i) => (
            <span key={x.key}>
              <i className="dot" style={{ background: LINE_COLORS[i] }} /> {single ? '市值' : x.label}
              <span className={x.result.totalReturn >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.totalReturn)}</span>
            </span>
          ))}
          <span>
            <i className="dash" /> 投入的钱
          </span>
        </div>
      </section>

      {single && (
        <section className="bt-facts">
          <div className="panel fact">
            <span className="muted">收到的股息</span>
            <b>{fmt.money(r.divTotal)}</b>
            <span className="muted small">{params.drip ? '全部买回了股票' : `留着现金 ${fmt.money(r.cash)}`}</span>
          </div>
          <div className="panel fact">
            <span className="muted">股息再投资多赚</span>
            {r.divTotal > 0 ? (
              <>
                <b className={main.drip.on - main.drip.off >= 0 ? 'good-t' : 'bad-t'}>{fmt.money(main.drip.on - main.drip.off)}</b>
                <span className="muted small">
                  开 {fmt.short(main.drip.on)} vs 关 {fmt.short(main.drip.off)}
                </span>
              </>
            ) : (
              <>
                <b>—</b>
                <span className="muted small">这段时间没发股息</span>
              </>
            )}
          </div>
          <div className="panel fact">
            <span className="muted">现在持有</span>
            <b>{r.shares.toLocaleString('en-US', { maximumFractionDigits: 2 })} 股</b>
            <span className="muted small">今天股价 {fmt.price(r.series.at(-1).price)}</span>
          </div>
          <div className="panel fact">
            <span className="muted">
              一股涨了多少 <Help text="只看一股从开始那天收盘到今天收盘涨了多少，和 Yahoo 图上的百分比一样。不算你中途加的钱。" />
            </span>
            <b className={r.priceChange >= 0 ? 'good-t' : 'bad-t'}>
              {pct(r.priceChange)} <span className="fact-sub">股价</span>
            </b>
            {r.divTotal > 0 && (
              <b className={r.unitTotalReturn >= 0 ? 'good-t' : 'bad-t'}>
                {pct(r.unitTotalReturn)} <span className="fact-sub">加上股息</span>
              </b>
            )}
            <span className="muted small">
              {fmt.price(r.startPrice)} → {fmt.price(r.series.at(-1).price)}
            </span>
          </div>
        </section>
      )}

      <p className="muted small summary-line">
        {r.startDate} 投 {fmt.short(params.initial)}
        {params.contribution > 0 && params.frequency !== 'none' && `，之后${freqLabel}加 ${fmt.short(params.contribution)}`}
        ，股息{params.drip ? '再投资' : '不再投资'}。
      </p>
    </>
  )
}

export default function Backtest() {
  const [symbols, setSymbols] = useState([]) // 已选的股票，第一只是主股票
  const [flash, setFlash] = useState(null) // { symbol, kind: 'added' | 'dup' | 'full', n }：刚加的那只闪一下
  const [initial, setInitial] = useState(10000)
  const [startDate, setStartDate] = useState(yearsAgo(5))
  const [drip, setDrip] = useState(true)
  const [contribution, setContributionRaw] = useState(null) // 默认不加钱：金额空着
  const [frequency, setFrequency] = useState('none')
  // 填了金额但还选着"不加钱"，就自动改成每月；清空金额就改回"不加钱"
  const setContribution = (v) => {
    setContributionRaw(v)
    if (v > 0 && frequency === 'none') setFrequency('monthly')
    if (!v && frequency !== 'none') setFrequency('none')
  }
  const [meta, setMeta] = useState({}) // 代码 → { name, currency }
  const [state, setState] = useState({ status: 'idle' }) // idle | loading | done | error
  const [lastParams, setLastParams] = useState(null)

  const picked = symbols
  const main = picked[0]
  const curOf = (s) => meta[s]?.currency || guessCurrency(s)
  const currencies = [...new Set(picked.map(curOf))]
  const currency = currencies.length > 1 ? '各自的货币' : main ? curOf(main) : 'USD'
  const params = { symbols: picked, initial, startDate, drip, contribution, frequency }
  const dirty = state.status === 'done' && JSON.stringify(params) !== JSON.stringify(lastParams)

  // 选中股票后先在后台取一次数据：显示公司名和货币，也让"计算"更快
  useEffect(() => {
    for (const s of picked) {
      if (meta[s]) continue
      fetchHistory(s, startDate < yearsAgo(10) ? startDate : yearsAgo(10))
        .then((d) => setMeta((m) => ({ ...m, [s]: { name: d.name, currency: d.currency, exchange: d.exchange } })))
        .catch(() => setMeta((m) => ({ ...m, [s]: { error: true } })))
    }
  }, [picked.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  // 加一只：已经有了就让那只闪一下；满 5 只就提示
  const addSymbol = (s) => {
    const n = Date.now()
    if (symbols.includes(s)) return setFlash({ symbol: s, kind: 'dup', n })
    if (symbols.length >= MAX_COMPARE) return setFlash({ symbol: s, kind: 'full', n })
    setSymbols((l) => [...l, s])
    setFlash({ symbol: s, kind: 'added', n })
  }
  const removeSymbol = (s) => setSymbols((l) => l.filter((x) => x !== s))
  const toggleSuggested = (s) => (symbols.includes(s) ? removeSymbol(s) : addSymbol(s))

  // 提示文字 2.5 秒后消失
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 2500)
    return () => clearTimeout(t)
  }, [flash])

  const calculate = async () => {
    if (!picked.length) return
    const p = { ...params }
    setState({ status: 'loading' })
    try {
      const from = p.startDate < yearsAgo(10) ? p.startDate : yearsAgo(10)
      const runs = await Promise.all(
        [...new Set(p.symbols)].map(async (s, idx) => {
          const data = await fetchHistory(s, from).catch((e) => {
            throw new Error(`${s}：${e.message}`)
          })
          const base = { startDate: p.startDate, initial: p.initial, contribution: p.contribution ?? 0, frequency: p.frequency }
          const on = backtest(data, { ...base, drip: true })
          const off = backtest(data, { ...base, drip: false })
          return { key: `s${idx}`, label: s, data, result: p.drip ? on : off, drip: { on: on.finalValue, off: off.finalValue } }
        }),
      )
      setLastParams(p)
      setState({ status: 'done', runs, params: p })
    } catch (e) {
      setState({ status: 'error', error: e.message === 'Failed to fetch' ? '连不上行情服务，请稍后再试' : e.message })
    }
  }

  return (
    <div className="page">
      <Nav active="backtest" />
      <header className="hero">
        <div className="eyebrow">Stock Calculator</div>
        <h1>What if I had invested?</h1>
        <p>如果当初买了这只股票，到今天收盘会值多少？股息再投资又能多赚多少？</p>
      </header>

      <div className="layout bt-layout">
        <aside className="panel inputs bt-steps">
          <Step n={1} title="选股票">
            <SymbolPicker
              onPick={addSymbol}
              disabled={symbols.length >= MAX_COMPARE}
              placeholder={symbols.length >= MAX_COMPARE ? `最多 ${MAX_COMPARE} 只，删掉一只才能再加` : symbols.length ? '再加一只来比较…' : '输入代码或名字，再从列表里选'}
            />

            <div className="picked-head">
              <span>
                已选 <b>{symbols.length}</b> / {MAX_COMPARE}
                <Help text={`选 1 只看它自己；选 2 到 ${MAX_COMPARE} 只就一起比较，用同样的钱、同样的日子。`} />
              </span>
              {symbols.length > 1 && (
                <button className="link-btn" onClick={() => setSymbols([])}>
                  全部清空
                </button>
              )}
            </div>
            <div className="picked" aria-live="polite">
              {symbols.length === 0 && <span className="picked-empty">还没选，搜一个或点下面的</span>}
              {symbols.map((s, i) => (
                <span
                  // 闪一下时换 key，让动画每次都重新播放
                  key={flash?.symbol === s ? `${s}-${flash.n}` : s}
                  className={`ticker-chip ${flash?.symbol === s && flash.kind === 'added' ? 'pop' : ''} ${flash?.symbol === s && flash.kind === 'dup' ? 'shake' : ''} ${meta[s]?.error ? 'err' : ''}`}
                  style={{ '--line': LINE_COLORS[i] }}
                  title={meta[s]?.name || s}
                >
                  <i className="dot" />
                  <b>{s}</b>
                  {meta[s]?.currency && <span className="chip-cur">{meta[s].currency}</span>}
                  {meta[s]?.error && <span className="chip-cur">找不到</span>}
                  <button aria-label={`删掉 ${s}`} onClick={() => removeSymbol(s)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            {flash && (
              <div key={flash.n} className={`toast ${flash.kind}`} role="status">
                {flash.kind === 'added' && `✓ 已加入 ${flash.symbol}${symbols.length > 1 ? `，现在比较 ${symbols.length} 只` : ''}`}
                {flash.kind === 'dup' && `${flash.symbol} 已经在里面了`}
                {flash.kind === 'full' && `最多 ${MAX_COMPARE} 只，先删掉一只`}
              </div>
            )}

            <div className="or">或者点常见的（再点一下取消）</div>
            <div className="suggest">
              {SUGGESTED.map((s) => (
                <button key={s.symbol} className={`suggest-btn ${symbols.includes(s.symbol) ? 'on' : ''}`} aria-pressed={symbols.includes(s.symbol)} onClick={() => toggleSuggested(s.symbol)}>
                  <b>{s.label}</b>
                  <span>{s.symbol}</span>
                </button>
              ))}
            </div>
          </Step>

          <Step n={2} title={`一开始投多少（${currency}）`}>
            <div className="field-box">
              <span className="field-prefix">$</span>
              <NumberInput className="field-input" value={initial} onChange={setInitial} money />
            </div>
          </Step>

          <Step n={3} title="从哪天开始买">
            <div className="field-box">
              <input type="date" className="field-input" value={startDate} max={TODAY} min="1970-01-01" onChange={(e) => e.target.value && setStartDate(e.target.value)} aria-label="开始日期" />
              <span className="field-icon">
                <CalendarIcon />
              </span>
            </div>
            <div className="chips quick">
              {QUICK_DATES.map((n) => (
                <button key={n} className={`chip ${startDate === yearsAgo(n) ? 'on' : ''}`} onClick={() => setStartDate(yearsAgo(n))}>
                  {n} 年前
                </button>
              ))}
            </div>
          </Step>

          <Step optional title="可选">
            <div className="opt-row">
              <span>
                股息再投资 <Help text="开：每次发股息，就用这笔钱再买这只股票（DRIP）。关：股息留着当现金。" />
              </span>
              <button className={`switch ${drip ? 'on' : ''}`} role="switch" aria-checked={drip} aria-label="股息再投资" onClick={() => setDrip((v) => !v)}>
                <span className="knob" />
                <span className="switch-label">{drip ? '开' : '关'}</span>
              </button>
            </div>
            <div className="opt-label">
              定期再加钱 <Help text="每到这个日子就在当天收盘再买一笔。周末和假日顺延到下一个交易日。" />
            </div>
            <div className="contrib">
              <div className="field-box">
                <span className="field-prefix">$</span>
                <NumberInput className="field-input" value={contribution} onChange={setContribution} money allowEmpty placeholder="金额" />
              </div>
              <select className="field-select" value={frequency} onChange={(e) => setFrequency(e.target.value)} aria-label="多久加一次">
                {FREQUENCIES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </Step>

          <button className="calc-btn" disabled={!picked.length || state.status === 'loading'} onClick={calculate}>
            {state.status === 'loading' ? '正在计算…' : dirty ? '重新计算' : '计算'}
          </button>
          {!picked.length && <p className="muted small center">先选一只股票</p>}
        </aside>

        <main className="content">
          {state.status === 'idle' && (
            <div className="panel empty-state">
              <div className="empty-art" aria-hidden="true">
                <svg viewBox="0 0 200 90" width="200" height="90">
                  <path d="M5 80 C 40 70, 60 40, 90 50 S 150 15, 195 10" fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
                  <path d="M5 80 L 195 62" fill="none" stroke="var(--muted)" strokeWidth="2.5" strokeDasharray="6 5" />
                </svg>
              </div>
              <h2>选好股票，点"计算"</h2>
              <p className="muted">结果会显示在这里：现在值多少、赚了多少、年化回报，还有一张能看每一天的图。</p>
            </div>
          )}
          {state.status === 'error' && <div className="panel bt-error">{state.error}</div>}
          {state.status === 'loading' && !state.runs && <div className="panel bt-loading">正在取数据…</div>}
          {state.status === 'done' && (
            <div className={dirty ? 'bt-dim' : ''}>
              {dirty && <p className="hint warn">条件改了，点"重新计算"更新结果。</p>}
              <Results runs={state.runs} params={state.params} />
            </div>
          )}

          <section className="panel disclaimer">
            <h2>说明（Disclaimer）</h2>
            <ul>
              <li>只是回测历史，不代表以后的表现，也不是投资建议。</li>
              <li>数据来自 Yahoo Finance 的每日收盘价，不是实时价格。价格已按拆股调整。</li>
              <li>第一笔在开始那天（或之后第一个交易日）收盘买入；之后每到加钱的日子收盘再买。可以买零碎股。</li>
              <li>股息在除息日按当天收盘价买回（开再投资时）。没算股息的预扣税。</li>
              <li>没算交易费、税和换汇。金额用这只股票自己的货币。</li>
            </ul>
          </section>
        </main>
      </div>
    </div>
  )
}
