import { BiError } from '../bierror.js'

// 股票回测：一开始投一笔，之后每月第一个交易日再买一笔，可选股息再投资。
// 价格用 Yahoo 的 close（已按拆股调整，不含股息），股息单独按除息日处理。

const DAY = 86400000

// 把 Yahoo chart 接口的原始 JSON 变成干净的数据
export function parseYahooChart(raw) {
  const r = raw?.chart?.result?.[0]
  if (!r || !r.timestamp) {
    throw new BiError('找不到这个代码', 'Symbol not found')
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
const iso = (t) => new Date(t).toISOString().slice(0, 10)

export const FREQUENCIES = [
  { key: 'none', label: '不加钱', en: 'None' },
  { key: 'weekly', label: '每周', en: 'Weekly' },
  { key: 'biweekly', label: '每两周', en: 'Every 2 weeks' },
  { key: 'semimonthly', label: '每月两次（1 号、15 号）', en: 'Twice a month (1st & 15th)' },
  { key: 'monthly', label: '每月', en: 'Monthly' },
  { key: 'annually', label: '每年', en: 'Yearly' },
]

// 按月加：同一个日子；那个月没有这一天（比如 31 号）就用月底
function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + n, 1))
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, lastDay))
  return iso(first.getTime())
}

// 开始那天之后，每次加钱的日子（日历日；遇到休市就顺延到下一个交易日）
export function contributionDates(startDate, endDate, frequency) {
  const out = []
  if (frequency === 'none') return out
  const push = (d) => d > startDate && d <= endDate && out.push(d)
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const step = (frequency === 'weekly' ? 7 : 14) * DAY
    for (let t = ms(startDate) + step; iso(t) <= endDate; t += step) push(iso(t))
  } else if (frequency === 'semimonthly') {
    for (let k = 0; ; k++) {
      const month = addMonths(`${startDate.slice(0, 7)}-01`, k).slice(0, 7)
      if (`${month}-01` > endDate) break
      push(`${month}-01`)
      push(`${month}-15`)
    }
  } else {
    const n = frequency === 'annually' ? 12 : 1
    for (let k = 1; ; k++) {
      const d = addMonths(startDate, k * n)
      if (d > endDate) break
      push(d)
    }
  }
  return out
}

export function backtest(data, { startDate, endDate, initial, contribution = 0, frequency = 'none', drip }) {
  const { dividends } = data
  // 有结束日期就只用到那天（含）为止的数据；没有就到最近一个交易日
  const days = endDate ? data.days.filter((d) => d.date <= endDate) : data.days
  const start = days.findIndex((d) => d.date >= startDate)
  if (start < 0) {
    throw endDate && data.days.some((d) => d.date >= startDate)
      ? new BiError('开始和结束之间没有交易日', 'No trading days between the start and end dates')
      : new BiError('这个日期之后没有交易数据', 'No trading data after this date')
  }

  let shares = 0
  let cash = 0 // 不再投资时攒下的股息
  let invested = 0
  let divTotal = 0
  let divIdx = dividends.findIndex((d) => d.date > days[start].date)
  if (divIdx < 0) divIdx = dividends.length
  const flows = []
  const series = []
  const schedule = contributionDates(days[start].date, days[days.length - 1].date, contribution > 0 ? frequency : 'none')
  let next = 0
  let contributions = 0

  const buy = (amount, i) => {
    if (amount <= 0) return
    shares += amount / days[i].close
    invested += amount
    flows.push({ t: ms(days[i].date), amount: -amount })
  }

  buy(initial, start)
  for (let i = start; i < days.length; i++) {
    const { date, close } = days[i]
    // 到了（或过了）加钱的日子就在当天收盘买；休市顺延，多个日子挤在一起就一起买
    let due = 0
    while (next < schedule.length && schedule[next] <= date) {
      due += contribution
      next++
      contributions++
    }
    if (i > start && due > 0) buy(due, i)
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

  // 一股的总回报（股息全部再投资），和 Yahoo 的 adjclose 算法一样
  let units = 1
  const lastDate = days[days.length - 1].date
  for (const d of dividends) {
    if (d.date <= days[start].date || d.date > lastDate) continue
    const day = days.find((x) => x.date >= d.date)
    if (day) units += (units * d.amount) / day.close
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
    contributions,
    profit: finalValue - invested,
    totalReturn: invested > 0 ? finalValue / invested - 1 : 0,
    irr,
    shares,
    cash,
    divTotal,
    priceChange,
    startPrice: days[start].close,
    unitTotalReturn: (units * last.price) / days[start].close - 1,
    priceCagr: years > 0 ? Math.pow(1 + priceChange, 1 / years) - 1 : 0,
    series,
  }
}

// 比较几只股票：按日期合在一张表里。各交易所休市日不同，缺的那天沿用上一天的值。
export function mergeSeries(runs) {
  const dates = [...new Set(runs.flatMap((r) => r.result.series.map((p) => p.date)))].sort()
  const idx = runs.map(() => 0)
  const lastVal = runs.map(() => null)
  let invested = null
  return dates.map((date) => {
    const row = { date }
    runs.forEach((r, k) => {
      const s = r.result.series
      while (idx[k] < s.length && s[idx[k]].date <= date) {
        lastVal[k] = s[idx[k]]
        idx[k]++
      }
      if (lastVal[k]) {
        row[r.key] = lastVal[k].value
        if (k === 0) invested = lastVal[k].invested
      }
    })
    row.invested = invested
    return row
  })
}

// 图上的点太多会卡，最多留 maxPoints 个（总是保留最后一个）
export function downsample(series, maxPoints = 600) {
  if (series.length <= maxPoints) return series
  const step = Math.ceil(series.length / maxPoints)
  const out = series.filter((_, i) => i % step === 0)
  if (out[out.length - 1] !== series[series.length - 1]) out.push(series[series.length - 1])
  return out
}
