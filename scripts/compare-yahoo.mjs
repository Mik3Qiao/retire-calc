// 对比 Yahoo 网站上的 5 年涨幅：看不同的起点、价格涨幅 vs 含股息的总回报分别是多少。
// 数据走已部署的 Cloudflare Worker。用法：node scripts/compare-yahoo.mjs VOO
const symbol = process.argv[2] || 'VOO'
const from = Math.floor(Date.now() / 1000) - 6 * 365 * 86400
const res = await fetch(`https://retire-calc-quotes.qiaoh-cs.workers.dev/chart?symbol=${symbol}&from=${from}`, {
  headers: { Origin: 'https://mik3qiao.github.io' },
})
const r = (await res.json()).chart.result[0]
const off = (r.meta.gmtoffset || 0) * 1000
const rows = r.timestamp.map((t, i) => ({
  date: new Date(t * 1000 + off).toISOString().slice(0, 10),
  close: r.indicators.quote[0].close[i],
  adj: r.indicators.adjclose?.[0]?.adjclose?.[i],
})).filter((x) => x.close)
const last = rows.at(-1)
console.log(symbol, 'last', last.date, last.close.toFixed(2), 'meta price', r.meta.regularMarketPrice)
for (const d of ['2021-12-10', '2021-12-13', '2021-12-14', '2021-12-15', '2021-12-16']) {
  const s = rows.find((x) => x.date >= d)
  console.log(s.date, 'close', s.close.toFixed(2), 'price', ((last.close / s.close - 1) * 100).toFixed(2) + '%', 'with divs (adjclose)', ((last.adj / s.adj - 1) * 100).toFixed(2) + '%')
}
