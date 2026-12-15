// 用 Yahoo 的真实数据核对回测：直接从 Yahoo 取（只在本机跑，网页走 Cloudflare Worker）。
import { backtest, contributionDates, mergeSeries, parseYahooChart, xirr } from '../src/backtest/sim.js'

async function load(symbol) {
  const from = Math.floor(Date.now() / 1000) - 11 * 365 * 86400
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${from}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit`
  return parseYahooChart(await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).json())
}

console.log('xirr self-test', xirr([{ t: 0, amount: -100 }, { t: 365.25 * 86400000, amount: 110 }]).toFixed(6))

// 加钱日子的规则
const s = '2026-01-31'
const e = '2026-12-14'
for (const f of ['weekly', 'biweekly', 'semimonthly', 'monthly', 'annually']) {
  const d = contributionDates(s, e, f)
  console.log(f.padEnd(11), d.length, d.slice(0, 3).join(' '), '…', d.at(-1))
}

const startDate = new Date(Date.now() - 5 * 365.25 * 86400000).toISOString().slice(0, 10)
const voo = await load('VOO')
for (const frequency of ['monthly', 'semimonthly', 'biweekly', 'weekly', 'annually']) {
  const r = backtest(voo, { startDate, initial: 10000, contribution: 500, frequency, drip: true })
  console.log('VOO', frequency.padEnd(11), 'contribs', r.contributions, 'invested', Math.round(r.invested), 'value', Math.round(r.finalValue), 'irr', (r.irr * 100).toFixed(2) + '%')
}

const lump = backtest(voo, { startDate, initial: 10000, drip: true })
console.log('lump sum irr', (lump.irr * 100).toFixed(2) + '%', 'check', ((Math.pow(lump.finalValue / 10000, 1 / lump.years) - 1) * 100).toFixed(2) + '%')

// 比较：VOO（纽约）和 VFV.TO（多伦多）休市日不同，合并后不应有空值
const vfv = await load('VFV.TO')
const params = { startDate, initial: 10000, contribution: 500, frequency: 'monthly', drip: true }
const merged = mergeSeries([
  { key: 'VOO', result: backtest(voo, params) },
  { key: 'VFV.TO', result: backtest(vfv, params) },
])
const gaps = merged.filter((r, i) => i > 3 && (r.VOO == null || r['VFV.TO'] == null)).length
console.log('merged rows', merged.length, 'gaps after start', gaps, 'last', merged.at(-1))
