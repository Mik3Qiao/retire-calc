// 股票回测：一开始投一笔，之后每月第一个交易日再买一笔，可选股息再投资。
// 价格用 Yahoo 的 close（已按拆股调整，不含股息），股息单独按除息日处理。

const DAY = 86400000

// 把 Yahoo chart 接口的原始 JSON 变成干净的数据
export function parseYahooChart(raw) {
  const r = raw?.chart?.result?.[0]
  if (!r || !r.timestamp) {
    const msg = raw?.chart?.error?.description || '找不到这个代码'
    throw new Error(msg)
  }
  const m = r.meta || {}
  const offset = (m.gmtoffset || 0) * 1000
  const closes = r.indicators?.quote?.[0]?.close || []
  const days = []
  for (let i = 0; i < r.timestamp.length; i++) {
    const c = closes[i]
    if (c == null || !(c > 0)) continue
    const date = new Date(r.timestamp[i] * 1000 + offset).toISOString().slice(0, 10)
    // 同一天有两条时，用后面那条
    if (days.length && days[days.length - 1].date === date) days.pop()
    days.push({ date, close: c })
  }
  const toDate = (t) => new Date(t * 1000 + offset).toISOString().slice(0, 10)
  const dividends = Object.values(r.events?.dividends || {})
    .map((d) => ({ date: toDate(d.date), amount: d.amount }))
    .filter((d) => d.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  return {
    symbol: m.symbol,
    name: m.longName || m.shortName || m.symbol,
    currency: m.currency || 'USD',
    exchange: m.fullExchangeName || m.exchangeName || '',
    days,
    dividends,
  }
}

// 年化内部收益率（XIRR）：flows = [{ t: 毫秒时间, amount }]，投入为负，最后市值为正
export function xirr(flows) {
  if (flows.length < 2) return null
  const t0 = flows[0].t
  const f = (r) => flows.reduce((s, x) => s + x.amount / Math.pow(1 + r, (x.t - t0) / (365.25 * DAY)), 0)
  let lo = -0.9999
  let hi = 10
  if (f(lo) * f(hi) > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (f(lo) * f(mid) <= 0) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

const ms = (date) => Date.parse(`${date}T00:00:00Z`)

export function backtest(data, { startDate, initial, monthly, drip }) {
  const { days, dividends } = data
  const start = days.findIndex((d) => d.date >= startDate)
  if (start < 0) throw new Error('这个日期之后没有交易数据')

  let shares = 0
  let cash = 0 // 不再投资时攒下的股息
  let invested = 0
  let divTotal = 0
  let divIdx = dividends.findIndex((d) => d.date > days[start].date)
  if (divIdx < 0) divIdx = dividends.length
  const flows = []
  const series = []
  let lastMonth = days[start].date.slice(0, 7)

  const buy = (amount, i) => {
    if (amount <= 0) return
    shares += amount / days[i].close
    invested += amount
    flows.push({ t: ms(days[i].date), amount: -amount })
  }

  buy(initial, start)
  for (let i = start; i < days.length; i++) {
    const { date, close } = days[i]
    // 每月第一个交易日加钱（开始那个月不算）
    const month = date.slice(0, 7)
    if (i > start && month !== lastMonth) {
      buy(monthly, i)
      lastMonth = month
    }
    // 除息日（或之后第一个交易日）拿股息
    while (divIdx < dividends.length && dividends[divIdx].date <= date) {
      const got = shares * dividends[divIdx].amount
      divTotal += got
      if (drip) shares += got / close
      else cash += got
      divIdx++
    }
    series.push({ date, value: shares * close + cash, invested, price: close })
  }

  const last = series[series.length - 1]
  const finalValue = last.value
  const irr = xirr([...flows, { t: ms(last.date), amount: finalValue }])
  const years = (ms(last.date) - ms(days[start].date)) / (365.25 * DAY)
  const priceChange = last.price / days[start].close - 1

  return {
    startDate: days[start].date,
    endDate: last.date,
    years,
    finalValue,
    invested,
    profit: finalValue - invested,
    totalReturn: invested > 0 ? finalValue / invested - 1 : 0,
    irr,
    shares,
    cash,
    divTotal,
    priceChange,
    priceCagr: years > 0 ? Math.pow(1 + priceChange, 1 / years) - 1 : 0,
    series,
  }
}

// 图上的点太多会卡，最多留 maxPoints 个（总是保留最后一个）
export function downsample(series, maxPoints = 600) {
  if (series.length <= maxPoints) return series
  const step = Math.ceil(series.length / maxPoints)
  const out = series.filter((_, i) => i % step === 0)
  if (out[out.length - 1] !== series[series.length - 1]) out.push(series[series.length - 1])
  return out
}
