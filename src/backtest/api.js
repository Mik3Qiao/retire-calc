import { parseYahooChart } from './sim.js'

// Cloudflare Worker 的地址（worker/ 目录）。部署后填在这里，或用 VITE_QUOTES_URL 覆盖。
export const QUOTES_URL = import.meta.env.VITE_QUOTES_URL || 'https://retire-calc-quotes.REPLACE_ME.workers.dev'

const memo = new Map() // 同一次打开页面里查过的就不再查

export async function fetchHistory(symbol, fromDate) {
  const from = Math.floor(Date.parse(`${fromDate}T00:00:00Z`) / 1000) - 10 * 86400
  const key = `${symbol}|${from}`
  if (!memo.has(key)) {
    const p = fetch(`${QUOTES_URL}/chart?symbol=${encodeURIComponent(symbol)}&from=${from}`)
      .then(async (res) => {
        const body = await res.json().catch(() => null)
        if (!res.ok) throw new Error(res.status === 404 ? '找不到这个代码' : '暂时取不到数据，请稍后再试')
        return parseYahooChart(body)
      })
      .catch((e) => {
        memo.delete(key)
        throw e
      })
    memo.set(key, p)
  }
  return memo.get(key)
}

export async function searchSymbols(q) {
  const res = await fetch(`${QUOTES_URL}/search?q=${encodeURIComponent(q)}`)
  if (!res.ok) return []
  const body = await res.json()
  return (body.quotes || [])
    .filter((x) => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX', 'CRYPTOCURRENCY'].includes(x.quoteType))
    .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange, type: x.typeDisp || x.quoteType }))
}
