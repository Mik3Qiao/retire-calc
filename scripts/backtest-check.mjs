// 用 Yahoo 的真实数据核对回测：直接从 Yahoo 取（只在本机跑，网页走 Cloudflare Worker）。
import { backtest, parseYahooChart, xirr } from '../src/backtest/sim.js'

const symbol = process.argv[2] || 'VOO'
const from = Math.floor(Date.now() / 1000) - 11 * 365 * 86400
const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${from}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit`
const raw = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).json()
const data = parseYahooChart(raw)
console.log(data.symbol, data.name, data.currency, data.days.length, 'days', data.days[0].date, '→', data.days.at(-1).date, data.dividends.length, 'divs')

// XIRR 自检：投 100，一年后 110 → 10%
console.log('xirr self-test', xirr([{ t: 0, amount: -100 }, { t: 365.25 * 86400000, amount: 110 }]).toFixed(6))

const startDate = new Date(Date.now() - 5 * 365.25 * 86400000).toISOString().slice(0, 10)
for (const drip of [true, false]) {
  const r = backtest(data, { startDate, initial: 10000, monthly: 500, drip })
  console.log(drip ? 'DRIP on ' : 'DRIP off', r.startDate, '→', r.endDate,
    'invested', Math.round(r.invested), 'value', Math.round(r.finalValue), 'irr', (r.irr * 100).toFixed(2) + '%',
    'divs', Math.round(r.divTotal), 'price CAGR', (r.priceCagr * 100).toFixed(2) + '%', 'contribs', 1 + Math.round((r.invested - 10000) / 500))
}

// 只投一笔、没有月供：IRR 应该约等于"价格涨幅 + 股息"的年化
const lump = backtest(data, { startDate, initial: 10000, monthly: 0, drip: true })
console.log('lump sum', Math.round(lump.finalValue), 'irr', (lump.irr * 100).toFixed(2) + '%', 'check', ((Math.pow(lump.finalValue / 10000, 1 / lump.years) - 1) * 100).toFixed(2) + '%')
