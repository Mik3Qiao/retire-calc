// 用服务器端渲染把两个页面各渲染一次中文、一次英文，检查英文版里有没有漏翻的中文。
// 运行：npx vite build --ssr scripts/i18n-check.jsx --outDir node_modules/.i18n-check && node node_modules/.i18n-check/i18n-check.js
import { renderToString } from 'react-dom/server'
import App from '../src/App.jsx'
import Backtest from '../src/backtest/Backtest.jsx'
import { LangProvider } from '../src/i18n.jsx'

const text = (html) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')

for (const [name, Page] of [['retire', App], ['backtest', Backtest]]) {
  for (const lang of ['zh', 'en']) {
    const html = renderToString(
      <LangProvider initial={lang}>
        <Page />
      </LangProvider>,
    )
    const visible = text(html)
    // 属性里的文字（placeholder、aria-label、title、data-tip）也要翻
    const attrs = [...html.matchAll(/(?:placeholder|aria-label|title|data-tip)="([^"]*)"/g)].map((m) => m[1]).join(' | ')
    const cjk = (visible + ' ' + attrs).match(/[\u4e00-\u9fff][^ |]*/g) || []
    console.log(`${name} [${lang}] chars=${visible.length} cjk=${cjk.length}`)
    if (lang === 'en' && cjk.length) console.log('  leftover:', [...new Set(cjk)].slice(0, 30).join(' '))
    if (lang === 'en') console.log('  sample:', visible.slice(0, 260))
  }
}
