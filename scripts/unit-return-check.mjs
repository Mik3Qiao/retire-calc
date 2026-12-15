// 核对"一股涨了多少（加上股息）"和 Yahoo adjclose 算出来的是否一致。
import { backtest, parseYahooChart } from '../src/backtest/sim.js'

for (const symbol of ['VOO', 'VFV.TO', 'MSFT']) {
  const from = Math.floor(Date.now() / 1000) - 6 * 365 * 86400
  const res = await fetch(`https://retire-calc-quotes.qiaoh-cs.workers.dev/chart?symbol=${symbol}&from=${from}`, {
    headers: { Origin: 'https://mik3qiao.github.io' },
  })
  const raw = await res.json()
  const data = parseYahooChart(raw)
  const r0 = raw.chart.result[0]
  const adj = r0.indicators.adjclose[0].adjclose
  const startDate = '2021-12-14'
  const r = backtest(data, { startDate, initial: 10000, drip: true })
  const off = (r0.meta.gmtoffset || 0) * 1000
  const i0 = r0.timestamp.findIndex((t) => new Date(t * 1000 + off).toISOString().slice(0, 10) >= startDate)
  const yahooTotal = adj.at(-1) / adj[i0] - 1
  console.log(symbol.padEnd(7), r.startDate, 'price', (r.priceChange * 100).toFixed(2) + '%', '| ours w/ divs', (r.unitTotalReturn * 100).toFixed(2) + '%', '| yahoo adjclose', (yahooTotal * 100).toFixed(2) + '%')
}
