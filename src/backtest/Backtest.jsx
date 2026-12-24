import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import NumberInput from '../NumberInput.jsx'
import Nav from '../Nav.jsx'
import Help from '../Help.jsx'
import { errText, useLang } from '../i18n.jsx'
import { fetchHistory, searchSymbols } from './api.js'
import { FREQUENCIES, backtest, downsample, lrs, mergeSeries } from './sim.js'
import { BiError } from '../bierror.js'
import '../App.css'
import './backtest.css'

const SUGGESTED = [
  { symbol: 'QQQ', label: 'Nasdaq 100' },
  { symbol: 'SPY', label: 'S&P 500' },
  { symbol: 'AAPL', label: 'Apple' },
  { symbol: 'VFV.TO', label: 'S&P 500 加元', en: 'S&P 500 CAD' },
  { symbol: 'MSFT', label: 'Microsoft' },
  { symbol: 'GOOGL', label: 'Google' },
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
// 至少取 10 年；再往前多取 400 天，用来算 LRS 的 200 日均线
const historyFrom = (startDate) => {
  const from = startDate < yearsAgo(10) ? startDate : yearsAgo(10)
  const d = new Date(`${from}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 400)
  return { from, fetchFrom: d.toISOString().slice(0, 10) }
}
const LEVERAGES = [1, 2, 3]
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
function SymbolPicker({ onPick, disabled, placeholder }) {
  const { t } = useLang()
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
        err = e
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
          aria-label={t('股票代码', 'Stock symbol')}
        />
        <span className="field-icon">
          <SearchIcon />
        </span>
      </div>
      {open && q.trim() && (searching || items.length === 0) && (
        <div className="picker-list picker-status">
          {searching
            ? t('搜索中…', 'Searching…')
            : searchError
              ? t(`${errText(searchError, t)}。也可以按回车直接用 "${q.trim().toUpperCase()}"`, `${errText(searchError, t)}. You can still press Enter to use "${q.trim().toUpperCase()}"`)
              : t(`没找到 "${q.trim()}"，按回车直接用这个代码`, `No match for "${q.trim()}". Press Enter to use it as a symbol`)}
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

function ChartTooltip({ active, payload, runs, lrsRuns = [], fmt }) {
  const { t } = useLang()
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="tip">
      <div className="tip-title">{row.date}</div>
      {runs.map((r, i) =>
        row[r.key] == null ? null : (
          <div className="tip-row" key={r.key}>
            <i className="dot" style={{ background: LINE_COLORS[i] }} /> {runs.length > 1 ? r.label : t('市值', 'Value')}
            <b>
              {fmt.money(row[r.key])}
              {row.invested > 0 && (
                <span className={`tip-pct ${row[r.key] >= row.invested ? 'good-t' : 'bad-t'}`}> {pct(row[r.key] / row.invested - 1)}</span>
              )}
            </b>
          </div>
        ),
      )}
      {lrsRuns.map((x) =>
        row[x.key] == null ? null : (
          <div className="tip-row" key={x.key}>
            <i className="dash-dot" style={{ borderColor: x.color }} /> {x.label}
            <b>
              {fmt.money(row[x.key])}
              {row.invested > 0 && <span className={`tip-pct ${row[x.key] >= row.invested ? 'good-t' : 'bad-t'}`}> {pct(row[x.key] / row.invested - 1)}</span>}
            </b>
          </div>
        ),
      )}
      <div className="tip-row">
        <i className="dot" style={{ background: 'var(--muted)' }} /> {t('投入', 'Invested')} <b>{fmt.money(row.invested ?? 0)}</b>
      </div>
      {runs.length === 1 && row[runs[0].key] != null && (
        <div className={`tip-row ${row[runs[0].key] >= row.invested ? 'good-t' : 'bad-t'}`}>
          {row[runs[0].key] >= row.invested ? t('赚', 'Gain') : t('亏', 'Loss')} <b>{fmt.money(Math.abs(row[runs[0].key] - row.invested))}</b>
        </div>
      )}
    </div>
  )
}

// 买入持有 vs LRS：每只股票两行
function LrsTable({ runs }) {
  const { t } = useLang()
  const lev = runs[0].lrs.leverage
  return (
    <section className="panel lrs-panel">
      <h2>
        {t(`买入持有 vs LRS ${lev}x`, `Buy & hold vs LRS ${lev}x`)}{' '}
        <Help
          text={t(
            `LRS：收盘价在 200 日均线之上就拿 ${lev} 倍杠杆，之下拿现金。今天收盘出信号，明天收盘才换。`,
            `LRS: above the 200-day average, hold ${lev}x leverage; below it, hold cash. The signal is set at today's close and the trade happens at tomorrow's close.`,
          )}
        />
      </h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('策略', 'Strategy')}</th>
              <th>{t('最后值', 'Final value')}</th>
              <th>{t('年化', 'Annual')}</th>
              <th>
                {t('最大回撤', 'Max drawdown')} <Help text={t('从最高点最多跌了多少。中途加的钱不算涨。', 'The biggest drop from a peak. Money you added is not counted as a gain.')} />
              </th>
              <th>{t('换了几次', 'Switches')}</th>
              <th>{t('在场内', 'Time in market')}</th>
            </tr>
          </thead>
          <tbody>
            {runs.flatMap((x) => {
              const f = makeFmt(x.data.currency)
              const name = runs.length > 1 ? `${x.label} ` : ''
              return [
                <tr key={`${x.key}h`}>
                  <td>{name + t('买入持有', 'Buy & hold')}</td>
                  <td>{f.money(x.result.finalValue)}</td>
                  <td className={x.result.irr >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.irr)}</td>
                  <td className="bad-t">{pct(x.result.maxDrawdown)}</td>
                  <td>—</td>
                  <td>100%</td>
                </tr>,
                <tr key={`${x.key}l`} className="lrs-row">
                  <td>{`${name}LRS ${x.lrs.leverage}x`}</td>
                  <td>{f.money(x.lrs.finalValue)}</td>
                  <td className={x.lrs.irr >= 0 ? 'good-t' : 'bad-t'}>{pct(x.lrs.irr)}</td>
                  <td className="bad-t">{pct(x.lrs.maxDrawdown)}</td>
                  <td>{x.lrs.switches}</td>
                  <td>{Math.round(x.lrs.timeIn * 100)}%</td>
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
      {runs
        .filter((x) => x.lrs.warmup)
        .map((x) => (
          <p key={x.key} className="hint warn">
            {x.lrs.maFrom
              ? t(`${x.label} 到 ${x.lrs.maFrom} 才有 200 日均线，之前 LRS 拿现金。`, `${x.label} has no 200-day average until ${x.lrs.maFrom}, so LRS holds cash before that.`)
              : t(`${x.label} 的数据不到 200 天，没有均线，LRS 一直拿现金。`, `${x.label} has less than 200 days of data, so LRS holds cash the whole time.`)}
          </p>
        ))}
      <p className="muted small">
        {lev > 1
          ? t(`杠杆是算出来的：每天涨跌 × ${lev}，每年再减 1% 费用。没算借钱利息、税和交易费，现金没算利息。`, `Leverage is simulated: each day's move × ${lev}, minus 1% a year in fees. Borrowing cost, taxes, trading fees and interest on cash are not included.`)
          : t('1x 就是只按均线进出，不加杠杆。没算税和交易费，现金没算利息。', '1x just moves in and out on the average, with no leverage. Taxes, trading fees and interest on cash are not included.')}
      </p>
    </section>
  )
}

function Results({ runs, params, common }) {
  const { t } = useLang()
  const main = runs[0]
  const r = main.result
  const fmt = makeFmt(main.data.currency)
  const single = runs.length === 1
  const mixedCurrency = new Set(runs.map((x) => x.data.currency)).size > 1
  // LRS 的线：和对应股票同一个颜色，用虚线；只有一只时换个颜色，好和面积图分开
  const lrsRuns = useMemo(
    () => (params.lrs ? runs.map((x, i) => ({ key: `${x.key}l`, label: `${single ? '' : `${x.label} `}LRS ${x.lrs.leverage}x`, result: x.lrs, color: single ? LINE_COLORS[1] : LINE_COLORS[i] })) : []),
    [runs, params.lrs, single],
  )
  const chart = useMemo(() => downsample(mergeSeries([...runs, ...lrsRuns])), [runs, lrsRuns])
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
  const freq = FREQUENCIES.find((f) => f.key === params.frequency)
  const freqLabel = freq ? t(freq.label, freq.en.toLowerCase()) : ''
  // "5 年" / "10 年"；不是整年就写一位小数
  const yrs = Math.abs(r.years - Math.round(r.years)) < 0.05 ? `${Math.round(r.years)}` : r.years.toFixed(1)
  const periodLabel = t(`${yrs} 年`, `${yrs}-year`)
  const ranked = runs.map((x, i) => ({ ...x, color: LINE_COLORS[i] })).sort((a, b) => b.result.totalReturn - a.result.totalReturn)

  return (
    <>
      {single ? (
        <section className="stats four">
          <div className="stat panel highlight">
            <div className="stat-label">{params.endDate && params.endDate < TODAY ? t('到结束那天收盘值', 'Value at the end-date close') : t('到今天收盘值', "Value at today's close")}</div>
            <div className="stat-big">{fmt.money(r.finalValue)}</div>
            <div className="stat-note">{t(`${r.endDate} 收盘`, `Close ${r.endDate}`)} · {main.data.currency}</div>
          </div>
          <div className="stat panel">
            <div className="stat-label">{t('总共投入', 'Total invested')}</div>
            <div className="stat-big">{fmt.money(r.invested)}</div>
            <div className="stat-note">
              {fmt.short(params.initial)}
              {r.contributions > 0 && t(` + ${r.contributions} 次 × ${fmt.short(params.contribution)}`, ` + ${r.contributions} × ${fmt.short(params.contribution)}`)}
            </div>
          </div>
          <div className="stat panel">
            <div className="stat-label">{r.profit >= 0 ? t('赚了', 'Gain') : t('亏了', 'Loss')}</div>
            <div className={`stat-big ${r.profit >= 0 ? 'good-t' : 'bad-t'}`}>{fmt.money(Math.abs(r.profit))}</div>
            <div className="stat-note">{t('总回报', 'Total return')} {pct(r.totalReturn)}</div>
          </div>
          <div className="stat panel">
            <div className="stat-label">
              {t('年化回报', 'Annual return')}{' '}
              <Help text={t('按每一笔钱放进去的时间来算（IRR）。中途加的钱只算它在里面的那段时间。', 'Based on when each dollar went in (IRR). Money added later only counts for the time it was invested.')} />
            </div>
            <div className={`stat-big ${r.irr >= 0 ? 'good-t' : 'bad-t'}`}>{pct(r.irr)}</div>
            <div className="stat-note">{t(`${r.years.toFixed(1)} 年`, `${r.years.toFixed(1)} years`)}</div>
          </div>
        </section>
      ) : (
        <section className="panel compare">
          <h2>{t('比较结果', 'Comparison')}</h2>
          {mixedCurrency && (
            <p className="hint warn">
              {t('这几只股票的货币不一样，金额没有换汇，不能直接比大小。看年化回报更准。', "These stocks use different currencies and amounts aren't converted, so don't compare dollar values directly. Annual return is a fairer comparison.")}
            </p>
          )}
          <div className="compare-grid">
            {runs.map((x, i) => {
              const f = makeFmt(x.data.currency)
              const best = runs.every((y) => (y.result.irr ?? -9) <= (x.result.irr ?? -9))
              return (
                <div key={x.key} className={`compare-card ${best ? 'best' : ''}`} style={{ '--line': LINE_COLORS[i] }}>
                  <div className="compare-top">
                    <b>{x.label}</b>
                    {best && <span className="tag rest">{t('最好', 'Best')}</span>}
                  </div>
                  <div className="compare-name">{x.data.name}</div>
                  <div className="compare-big">{f.money(x.result.finalValue)}</div>
                  <dl>
                    <dt>{t('投入', 'Invested')}</dt>
                    <dd>{f.money(x.result.invested)}</dd>
                    <dt>{x.result.profit >= 0 ? t('赚了', 'Gain') : t('亏了', 'Loss')}</dt>
                    <dd className={x.result.profit >= 0 ? 'good-t' : 'bad-t'}>{f.money(Math.abs(x.result.profit))}</dd>
                    <dt>{t('年化', 'Annual')}</dt>
                    <dd className={x.result.irr >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.irr)}</dd>
                    <dt>{t('股息', 'Dividends')}</dt>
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
          <span className="muted">{t('鼠标移到图上看每一天', 'Hover over the chart to see each day')}</span>
        </div>
        {/* 每只的总回报，从高到低 */}
        <div className="returns-row">
          <span className="returns-label">{t(`${periodLabel}总回报`, `${periodLabel} total return`)}</span>
          {ranked.map((x) => (
            <span key={x.key} className="return-pill" style={{ '--line': x.color }}>
              <i className="dot" />
              {single ? '' : <b>{x.label}</b>}
              <strong className={x.result.totalReturn >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.totalReturn)}</strong>
            </span>
          ))}
        </div>
        {lateStarts.length > 0 &&
          (single ? (
            <p className="hint warn">
              {t(`${main.label} 的数据从 ${r.startDate} 才开始，就从那天算。`, `${main.label} data only starts on ${r.startDate}, so it starts from that day.`)}
            </p>
          ) : (
            <p className="hint warn">
              {t(
                `${common?.symbol} 从 ${common?.date} 才有数据，为了公平，所有股票都从这天开始比。`,
                `${common?.symbol} data only starts on ${common?.date}, so all stocks are compared from that day.`,
              )}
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
              <Tooltip content={<ChartTooltip runs={runs} lrsRuns={lrsRuns} fmt={fmt} />} />
              {single ? (
                <Area type="monotone" dataKey={main.key} stroke="var(--accent)" strokeWidth={2.2} fill="url(#gVal)" isAnimationActive={false} />
              ) : (
                runs.map((x, i) => (
                  <Line key={x.key} type="monotone" dataKey={x.key} stroke={LINE_COLORS[i]} strokeWidth={2.2} dot={false} isAnimationActive={false} />
                ))
              )}
              {lrsRuns.map((x) => (
                <Line key={x.key} type="monotone" dataKey={x.key} stroke={x.color} strokeWidth={2} strokeDasharray="8 4" dot={false} isAnimationActive={false} />
              ))}
              <Line type="stepAfter" dataKey="invested" stroke="var(--muted)" strokeWidth={1.6} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="legend-row">
          {runs.map((x, i) => (
            <span key={x.key}>
              <i className="dot" style={{ background: LINE_COLORS[i] }} /> {single ? t('市值', 'Value') : x.label}
              <span className={x.result.totalReturn >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.totalReturn)}</span>
            </span>
          ))}
          {lrsRuns.map((x) => (
            <span key={x.key}>
              <i className="dash-dot" style={{ borderColor: x.color }} /> {x.label}
              <span className={x.result.totalReturn >= 0 ? 'good-t' : 'bad-t'}>{pct(x.result.totalReturn)}</span>
            </span>
          ))}
          <span>
            <i className="dash" /> {t('投入的钱', 'Money invested')}
          </span>
        </div>
      </section>

      {params.lrs && <LrsTable runs={runs} />}

      {single && (
        <section className="bt-facts">
          <div className="panel fact">
            <span className="muted">{t('收到的股息', 'Dividends received')}</span>
            <b>{fmt.money(r.divTotal)}</b>
            <span className="muted small">{params.drip ? t('全部买回了股票', 'All reinvested') : t(`留着现金 ${fmt.money(r.cash)}`, `Kept as cash: ${fmt.money(r.cash)}`)}</span>
          </div>
          <div className="panel fact">
            <span className="muted">{t('股息再投资多赚', 'Extra from reinvesting')}</span>
            {r.divTotal > 0 ? (
              <>
                <b className={main.drip.on - main.drip.off >= 0 ? 'good-t' : 'bad-t'}>{fmt.money(main.drip.on - main.drip.off)}</b>
                <span className="muted small">
                  {t('开', 'On')} {fmt.short(main.drip.on)} vs {t('关', 'off')} {fmt.short(main.drip.off)}
                </span>
              </>
            ) : (
              <>
                <b>—</b>
                <span className="muted small">{t('这段时间没发股息', 'No dividends in this period')}</span>
              </>
            )}
          </div>
          <div className="panel fact">
            <span className="muted">{t('现在持有', 'Shares held')}</span>
            <b>
              {r.shares.toLocaleString('en-US', { maximumFractionDigits: 2 })} {t('股', 'shares')}
            </b>
            <span className="muted small">
              {t('今天股价', 'Price today')} {fmt.price(r.series.at(-1).price)}
            </span>
          </div>
          <div className="panel fact">
            <span className="muted">
              {t('一股涨了多少', 'One share gained')}{' '}
              <Help text={t('只看一股从开始那天收盘到今天收盘涨了多少，和 Yahoo 图上的百分比一样。不算你中途加的钱。', "How much one share rose from the start date's close to today's close, the same % Yahoo's chart shows. Money you added along the way is not included.")} />
            </span>
            <b className={r.priceChange >= 0 ? 'good-t' : 'bad-t'}>
              {pct(r.priceChange)} <span className="fact-sub">{t('股价', 'price')}</span>
            </b>
            {r.divTotal > 0 && (
              <b className={r.unitTotalReturn >= 0 ? 'good-t' : 'bad-t'}>
                {pct(r.unitTotalReturn)} <span className="fact-sub">{t('加上股息', 'with dividends')}</span>
              </b>
            )}
            <span className="muted small">
              {fmt.price(r.startPrice)} → {fmt.price(r.series.at(-1).price)}
            </span>
          </div>
        </section>
      )}

      <p className="muted small summary-line">
        {t(`${r.startDate} 投 ${fmt.short(params.initial)}`, `${fmt.short(params.initial)} invested on ${r.startDate}`)}
        {params.endDate && params.endDate < TODAY && t(`，算到 ${r.endDate} 收盘`, `, valued at the ${r.endDate} close`)}
        {params.contribution > 0 &&
          params.frequency !== 'none' &&
          t(`，之后${freqLabel}加 ${fmt.short(params.contribution)}`, `, then ${fmt.short(params.contribution)} ${freqLabel}`)}
        {t(`，股息${params.drip ? '再投资' : '不再投资'}。`, `, dividends ${params.drip ? 'reinvested' : 'kept as cash'}.`)}
      </p>
    </>
  )
}

export default function Backtest() {
  const { t } = useLang()
  const [symbols, setSymbols] = useState([]) // 已选的股票，第一只是主股票
  const [flash, setFlash] = useState(null) // { symbol, kind: 'added' | 'dup' | 'full', n }：刚加的那只闪一下
  const [initial, setInitial] = useState(10000)
  const [startDate, setStartDate] = useState(yearsAgo(5))
  const [endDate, setEndDate] = useState(TODAY) // 默认到今天，也就是最近一个交易日
  const [drip, setDrip] = useState(true)
  const [lrsOn, setLrsOn] = useState(false)
  const [leverage, setLeverage] = useState(2)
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
  const currency = currencies.length > 1 ? t('各自的货币', 'each in its own currency') : main ? curOf(main) : 'USD'
  const params = { symbols: picked, initial, startDate, endDate, drip, contribution, frequency, lrs: lrsOn, leverage }
  const badRange = endDate < startDate
  // 上市最晚的那只：开始日期早于它，就只能从它上市那天开始
  const latest = picked.reduce((a, s) => (meta[s]?.inception && (!a || meta[s].inception > a.date) ? { symbol: s, date: meta[s].inception } : a), null)
  const tooEarly = latest && startDate < latest.date ? latest : null
  const dirty = state.status === 'done' && JSON.stringify(params) !== JSON.stringify(lastParams)

  // 选中股票后先在后台取一次数据：显示公司名和货币，也让"计算"更快
  useEffect(() => {
    for (const s of picked) {
      if (meta[s]) continue
      const { from, fetchFrom } = historyFrom(startDate)
      fetchHistory(s, fetchFrom)
        .then((d) => {
          // 数据比要的还晚开始，就是这只的上市日；否则只知道它比 from 早
          const first = d.days[0]?.date
          const inception = first && first > from ? first : null
          setMeta((m) => ({ ...m, [s]: { name: d.name, currency: d.currency, exchange: d.exchange, inception } }))
        })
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
    const timer = setTimeout(() => setFlash(null), 2500)
    return () => clearTimeout(timer)
  }, [flash])

  const calculate = async () => {
    if (!picked.length) return
    const p = { ...params }
    setState({ status: 'loading' })
    try {
      const { fetchFrom } = historyFrom(p.startDate)
      const syms = [...new Set(p.symbols)]
      const datas = await Promise.all(
        syms.map((s) =>
          fetchHistory(s, fetchFrom).catch((e) => {
            e.symbol = s
            throw e
          }),
        ),
      )
      // 比较时都从同一天开始：取每只在开始日期之后第一个交易日里最晚的那个（上市最晚的那只说了算）
      let common = { date: p.startDate, symbol: null }
      datas.forEach((d, i) => {
        const first = d.days.find((x) => x.date >= p.startDate)?.date
        if (first && first > common.date) common = { date: first, symbol: syms[i] }
      })
      if (p.endDate < common.date) {
        throw new BiError(`${common.symbol} 从 ${common.date} 才有数据，结束日期要在这之后`, `${common.symbol} data only starts on ${common.date}, so the end date must be after it`)
      }
      const runs = datas.map((data, idx) => {
        const base = { startDate: common.date, endDate: p.endDate, initial: p.initial, contribution: p.contribution ?? 0, frequency: p.frequency }
        const on = backtest(data, { ...base, drip: true })
        const off = backtest(data, { ...base, drip: false })
        const lrsResult = p.lrs ? lrs(data, { ...base, leverage: p.leverage }) : null
        return { key: `s${idx}`, label: syms[idx], data, result: p.drip ? on : off, drip: { on: on.finalValue, off: off.finalValue }, lrs: lrsResult }
      })
      setLastParams(p)
      setState({ status: 'done', runs, params: p, common })
    } catch (e) {
      setState({ status: 'error', error: e })
    }
  }

  return (
    <div className="page">
      <Nav active="backtest" />
      <header className="hero">
        <div className="eyebrow">Stock Calculator</div>
        <h1>What if I had invested?</h1>
        <p>{t('如果当初买了这只股票，到今天收盘会值多少？股息再投资又能多赚多少？', "If you had bought this stock back then, what would it be worth at today's close? How much more would reinvesting dividends have made?")}</p>
      </header>

      <div className="layout bt-layout">
        <aside className="panel inputs bt-steps">
          <Step n={1} title={t('选股票', 'Pick stocks')}>
            <SymbolPicker
              onPick={addSymbol}
              disabled={symbols.length >= MAX_COMPARE}
              placeholder={
                symbols.length >= MAX_COMPARE
                  ? t(`最多 ${MAX_COMPARE} 只，删掉一只才能再加`, `Up to ${MAX_COMPARE}. Remove one to add another`)
                  : symbols.length
                    ? t('再加一只来比较…', 'Add another to compare…')
                    : t('输入代码或名字，再从列表里选', 'Type a symbol or name, then pick from the list')
              }
            />

            <div className="picked-head">
              <span>
                {t('已选', 'Picked')} <b>{symbols.length}</b> / {MAX_COMPARE}
                <Help text={t(`选 1 只看它自己；选 2 到 ${MAX_COMPARE} 只就一起比较，用同样的钱、同样的日子。`, `Pick 1 to see it alone; pick 2 to ${MAX_COMPARE} to compare them with the same money on the same dates.`)} />
              </span>
              {symbols.length > 1 && (
                <button className="link-btn" onClick={() => setSymbols([])}>
                  {t('全部清空', 'Clear all')}
                </button>
              )}
            </div>
            <div className="picked" aria-live="polite">
              {symbols.length === 0 && <span className="picked-empty">{t('还没选，搜一个或点下面的', 'Nothing yet. Search, or tap one below')}</span>}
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
                  {meta[s]?.error && <span className="chip-cur">{t('找不到', 'not found')}</span>}
                  <button aria-label={t(`删掉 ${s}`, `Remove ${s}`)} onClick={() => removeSymbol(s)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            {flash && (
              <div key={flash.n} className={`toast ${flash.kind}`} role="status">
                {flash.kind === 'added' &&
                  t(
                    `✓ 已加入 ${flash.symbol}${symbols.length > 1 ? `，现在比较 ${symbols.length} 只` : ''}`,
                    `✓ Added ${flash.symbol}${symbols.length > 1 ? `, now comparing ${symbols.length}` : ''}`,
                  )}
                {flash.kind === 'dup' && t(`${flash.symbol} 已经在里面了`, `${flash.symbol} is already in the list`)}
                {flash.kind === 'full' && t(`最多 ${MAX_COMPARE} 只，先删掉一只`, `Up to ${MAX_COMPARE}. Remove one first`)}
              </div>
            )}

            <div className="or">{t('或者点常见的（再点一下取消）', 'Or tap a popular one (tap again to remove)')}</div>
            <div className="suggest">
              {SUGGESTED.map((s) => (
                <button key={s.symbol} className={`suggest-btn ${symbols.includes(s.symbol) ? 'on' : ''}`} aria-pressed={symbols.includes(s.symbol)} onClick={() => toggleSuggested(s.symbol)}>
                  <b>{s.en ? t(s.label, s.en) : s.label}</b>
                  <span>{s.symbol}</span>
                </button>
              ))}
            </div>
          </Step>

          <Step n={2} title={t(`一开始投多少（${currency}）`, `Starting amount (${currency})`)}>
            <div className="field-box">
              <span className="field-prefix">$</span>
              <NumberInput className="field-input" value={initial} onChange={setInitial} money />
            </div>
          </Step>

          <Step n={3} title={t('从哪天开始买', 'Start date')}>
            <div className="field-box">
              <input type="date" className="field-input" value={startDate} max={TODAY} min="1970-01-01" onChange={(e) => e.target.value && setStartDate(e.target.value)} aria-label={t('开始日期', 'Start date')} />
              <span className="field-icon">
                <CalendarIcon />
              </span>
            </div>
            <div className="chips quick">
              {QUICK_DATES.map((n) => (
                <button key={n} className={`chip ${startDate === yearsAgo(n) ? 'on' : ''}`} onClick={() => setStartDate(yearsAgo(n))}>
                  {t(`${n} 年前`, `${n} yr ago`)}
                </button>
              ))}
            </div>
            <div className="opt-label end-label">
              {t('算到哪天', 'End date')}{' '}
              <Help text={t('只算到这天收盘为止。这天休市就用之前最后一个交易日。默认是今天。', 'Stops at the close on this day. If the market was closed, the last trading day before it is used. Defaults to today.')} />
            </div>
            <div className="field-box">
              <input type="date" className="field-input" value={endDate} max={TODAY} min={startDate} onChange={(e) => e.target.value && setEndDate(e.target.value)} aria-label={t('结束日期', 'End date')} />
              <span className="field-icon">
                <CalendarIcon />
              </span>
            </div>
            <div className="chips quick">
              <button className={`chip ${endDate === TODAY ? 'on' : ''}`} onClick={() => setEndDate(TODAY)}>
                {t('到今天', 'Today')}
              </button>
            </div>
            {tooEarly && (
              <p className="hint warn">
                {picked.length > 1
                  ? t(`${tooEarly.symbol} 从 ${tooEarly.date} 才有数据，比较会从这天开始。`, `${tooEarly.symbol} data only starts on ${tooEarly.date}, so the comparison starts that day.`)
                  : t(`${tooEarly.symbol} 从 ${tooEarly.date} 才有数据，会从这天开始。`, `${tooEarly.symbol} data only starts on ${tooEarly.date}, so it starts that day.`)}{' '}
                <button className="link-btn" onClick={() => setStartDate(tooEarly.date)}>
                  {t('改成这天', 'Use this date')}
                </button>
              </p>
            )}
            {badRange && <p className="hint warn">{t('结束日期要在开始日期之后', 'The end date must be after the start date')}</p>}
          </Step>

          <Step optional title={t('可选', 'Optional')}>
            <div className="opt-row">
              <span>
                {t('股息再投资', 'Reinvest dividends')}{' '}
                <Help text={t('开：每次发股息，就用这笔钱再买这只股票（DRIP）。关：股息留着当现金。', 'On: each dividend buys more of the stock (DRIP). Off: dividends are kept as cash.')} />
              </span>
              <button className={`switch ${drip ? 'on' : ''}`} role="switch" aria-checked={drip} aria-label={t('股息再投资', 'Reinvest dividends')} onClick={() => setDrip((v) => !v)}>
                <span className="knob" />
                <span className="switch-label">{drip ? t('开', 'On') : t('关', 'Off')}</span>
              </button>
            </div>
            <div className="opt-label">
              {t('定期再加钱', 'Regular contributions')}{' '}
              <Help text={t('每到这个日子就在当天收盘再买一笔。周末和假日顺延到下一个交易日。', 'On each of these dates, buy more at that day\'s close. Weekends and holidays move to the next trading day.')} />
            </div>
            <div className="contrib">
              <div className="field-box">
                <span className="field-prefix">$</span>
                <NumberInput className="field-input" value={contribution} onChange={setContribution} money allowEmpty placeholder={t('金额', 'Amount')} />
              </div>
              <select className="field-select" value={frequency} onChange={(e) => setFrequency(e.target.value)} aria-label={t('多久加一次', 'How often')}>
                {FREQUENCIES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {t(f.label, f.en)}
                  </option>
                ))}
              </select>
            </div>
            <div className="opt-row lrs-opt">
              <span>
                {t('加上 LRS 策略', 'Add LRS strategy')}{' '}
                <Help
                  text={t(
                    '杠杆轮动：收盘价在 200 日均线之上就拿杠杆，之下拿现金。会和买入持有放在一起比。',
                    'Leverage rotation: above the 200-day average, hold leverage; below it, hold cash. Shown next to buy & hold.',
                  )}
                />
              </span>
              <button className={`switch ${lrsOn ? 'on' : ''}`} role="switch" aria-checked={lrsOn} aria-label={t('加上 LRS 策略', 'Add LRS strategy')} onClick={() => setLrsOn((v) => !v)}>
                <span className="knob" />
                <span className="switch-label">{lrsOn ? t('开', 'On') : t('关', 'Off')}</span>
              </button>
            </div>
            {lrsOn && (
              <div className="chips lrs-lev" role="group" aria-label={t('杠杆倍数', 'Leverage')}>
                <span className="muted small">{t('杠杆', 'Leverage')}</span>
                {LEVERAGES.map((n) => (
                  <button key={n} className={`chip ${leverage === n ? 'on' : ''}`} onClick={() => setLeverage(n)}>
                    {n}x
                  </button>
                ))}
              </div>
            )}
          </Step>

          <button className="calc-btn" disabled={!picked.length || badRange || state.status === 'loading'} onClick={calculate}>
            {state.status === 'loading' ? t('正在计算…', 'Calculating…') : dirty ? t('重新计算', 'Recalculate') : t('计算', 'Calculate')}
          </button>
          {!picked.length && <p className="muted small center">{t('先选一只股票', 'Pick a stock first')}</p>}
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
              <h2>{t('选好股票，点"计算"', 'Pick stocks, then tap "Calculate"')}</h2>
              <p className="muted">
                {t('结果会显示在这里：现在值多少、赚了多少、年化回报，还有一张能看每一天的图。', "Results show up here: what it's worth now, how much you gained, the annual return, and a chart you can check day by day.")}
              </p>
            </div>
          )}
          {state.status === 'error' && (
            <div className="panel bt-error">
              {state.error?.symbol ? `${state.error.symbol}: ` : ''}
              {errText(state.error, t)}
            </div>
          )}
          {state.status === 'loading' && !state.runs && <div className="panel bt-loading">{t('正在取数据…', 'Getting data…')}</div>}
          {state.status === 'done' && (
            <div className={dirty ? 'bt-dim' : ''}>
              {dirty && <p className="hint warn">{t('条件改了，点"重新计算"更新结果。', 'Inputs changed. Tap "Recalculate" to update.')}</p>}
              <Results runs={state.runs} params={state.params} common={state.common} />
            </div>
          )}

          <section className="panel disclaimer">
            <h2>{t('说明（Disclaimer）', 'Disclaimer')}</h2>
            <ul>
              <li>{t('只是回测历史，不代表以后的表现，也不是投资建议。', 'This is a look back at history. It does not predict future results and is not investment advice.')}</li>
              <li>{t('数据来自 Yahoo Finance 的每日收盘价，不是实时价格。价格已按拆股调整。', 'Data is Yahoo Finance daily closing prices, not real-time. Prices are adjusted for splits.')}</li>
              <li>
                {t(
                  '第一笔在开始那天（或之后第一个交易日）收盘买入；之后每到加钱的日子收盘再买。可以买零碎股。',
                  'The first buy is at the close on the start date (or the next trading day); later buys are at the close on each contribution date. Fractional shares are allowed.',
                )}
              </li>
              <li>{t('股息在除息日按当天收盘价买回（开再投资时）。没算股息的预扣税。', 'With reinvesting on, dividends buy more at the close on the ex-dividend date. Withholding tax on dividends is not included.')}</li>
              <li>
                {t(
                  'LRS 用这只股票自己的收盘价和 200 日均线。杠杆是按每天涨跌乘倍数算的，不是真的杠杆 ETF。',
                  "LRS uses the stock's own close and 200-day average. Leverage is simulated from daily moves, not a real leveraged ETF.",
                )}
              </li>
              <li>{t('没算交易费、税和换汇。金额用这只股票自己的货币。', "Trading fees, taxes and currency conversion are not included. Amounts are in the stock's own currency.")}</li>
            </ul>
          </section>
        </main>
      </div>
    </div>
  )
}
