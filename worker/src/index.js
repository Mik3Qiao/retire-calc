// Cloudflare Worker：把 Yahoo Finance 的行情转给网页用。
// 只放行两个接口（K 线、代码搜索），只允许自己的网站来调用，结果缓存 6 小时。

const ALLOWED_ORIGINS = [
  'https://mik3qiao.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]
const CACHE_SECONDS = 6 * 60 * 60
const SYMBOL_RE = /^[A-Za-z0-9.\-^=]{1,20}$/
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function cors(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
  }
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors(origin) },
  })
}

// 把网页的请求翻译成 Yahoo 的地址；不认识的请求返回 null
function upstreamUrl(url) {
  if (url.pathname === '/chart') {
    const symbol = url.searchParams.get('symbol') || ''
    if (!SYMBOL_RE.test(symbol)) return null
    const from = Math.max(0, Math.floor(Number(url.searchParams.get('from')) || 0))
    // period2 取到"今天结束"，同一天内缓存键一样
    const today = new Date()
    today.setUTCHours(23, 59, 59, 0)
    const to = Math.floor(today.getTime() / 1000)
    return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${from}&period2=${to}&interval=1d&events=div%2Csplit`
  }
  if (url.pathname === '/search') {
    const q = (url.searchParams.get('q') || '').trim()
    if (!q || q.length > 30) return null
    return `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&listsCount=0`
  }
  return null
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || ''
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) })
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin)

    const url = new URL(request.url)
    const target = upstreamUrl(url)
    if (!target) return json({ error: 'bad request' }, 400, origin)

    const cache = caches.default
    const cacheKey = new Request(target)
    let res = await cache.match(cacheKey)
    if (!res) {
      const up = await fetch(target, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
      if (!up.ok) return json({ error: `upstream ${up.status}` }, up.status === 404 ? 404 : 502, origin)
      res = new Response(up.body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
      })
      ctx.waitUntil(cache.put(cacheKey, res.clone()))
    }
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(cors(origin))) out.headers.set(k, v)
    return out
  },
}
