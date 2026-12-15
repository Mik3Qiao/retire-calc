import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

// 本地开发时，/yq/chart 和 /yq/search 直接转给 Yahoo，和 worker/ 里的 Cloudflare Worker 一样的接口。
// 这样不用部署 Worker，也能在 npm run dev 里查股票。只在开发服务器上有效，打包后不包含。
function yahooRewrite(path) {
  const url = new URL(path, 'http://local')
  if (url.pathname === '/yq/chart') {
    const symbol = encodeURIComponent(url.searchParams.get('symbol') || '')
    const from = Math.max(0, Math.floor(Number(url.searchParams.get('from')) || 0))
    const to = Math.floor(Date.now() / 1000)
    return `/v8/finance/chart/${symbol}?period1=${from}&period2=${to}&interval=1d&events=div%2Csplit`
  }
  if (url.pathname === '/yq/search') {
    const q = encodeURIComponent(url.searchParams.get('q') || '')
    return `/v1/finance/search?q=${q}&quotesCount=8&newsCount=0&listsCount=0`
  }
  return '/404'
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 相对路径：放在 GitHub Pages 的 /<仓库名>/ 下也能正常加载
  base: './',
  server: {
    proxy: {
      '/yq': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        headers: { 'User-Agent': UA },
        rewrite: yahooRewrite,
      },
    },
  },
  build: {
    // 两个页面：退休计算器（index.html）和股票回测（backtest.html）
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        backtest: resolve(import.meta.dirname, 'backtest.html'),
      },
    },
  },
})
