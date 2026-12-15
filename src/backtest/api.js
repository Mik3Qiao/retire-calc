import { parseYahooChart } from './sim.js'
import { BiError } from '../bierror.js'

// 行情从哪里取：
// - 本地 npm run dev：走 vite.config.js 里的 /yq 转发
// - 网站上：走 Cloudflare Worker（worker/ 目录），部署后把地址填在这里，或用 VITE_QUOTES_URL 覆盖
const WORKER_URL = 'https://retire-calc-quotes.qiaoh-cs.workers.dev'
export const QUOTES_URL = import.meta.env.VITE_QUOTES_URL || (import.meta.env.DEV ? '/yq' : WORKER_URL)

export class RateLimited extends BiError {
  constructor() {
    super('Yahoo 暂时限制了查询次数，过几分钟再试', 'Yahoo is limiting requests right now. Try again in a few minutes.')
  }
}

// 同一次打开页面里查过的就不再查，少打扰 Yahoo
const charts = new Map()
const searches = new Map()

export async function fetchHistory(symbol, fromDate) {
  const from = Math.floor(Date.parse(`${fromDate}T00:00:00Z`) / 1000) - 10 * 86400
  const key = `${symbol}|${from}`
  if (!charts.has(key)) {
    const p = fetch(`${QUOTES_URL}/chart?symbol=${encodeURIComponent(symbol)}&from=${from}`)
      .then(async (res) => {
        if (res.status === 429) throw new RateLimited()
        const body = await res.json().catch(() => null)
        if (!res.ok) throw res.status === 404 ? new BiError('找不到这个代码', 'Symbol not found') : new BiError('暂时取不到数据，请稍后再试', "Couldn't get data. Try again later.")
        return parseYahooChart(body)
      })
      .catch((e) => {
        charts.delete(key)
        throw e
      })
    charts.set(key, p)
  }
  return charts.get(key)
}

export async function searchSymbols(q) {
  const key = q.toLowerCase()
  if (searches.has(key)) return searches.get(key)
  const res = await fetch(`${QUOTES_URL}/search?q=${encodeURIComponent(q)}`)
  if (res.status === 429) throw new RateLimited()
  if (!res.ok) throw new BiError('搜索暂时不能用', 'Search is unavailable right now')
  const body = await res.json()
  const items = (body.quotes || [])
    .filter((x) => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX', 'CRYPTOCURRENCY'].includes(x.quoteType))
    .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange, type: x.typeDisp || x.quoteType }))
  searches.set(key, items)
  return items
}
