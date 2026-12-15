import { useLang } from './i18n.jsx'

// 两个页面顶部共用：页面切换 + 中英文切换
export default function Nav({ active }) {
  const { t, lang, setLang } = useLang()
  const pages = [
    { href: './', label: t('退休计算器', 'Retirement'), key: 'retire' },
    { href: './backtest.html', label: t('股票回测', 'Stock backtest'), key: 'backtest' },
  ]
  return (
    <div className="topbar">
      <nav className="topnav">
        {pages.map((p) => (
          <a key={p.key} href={p.href} className={p.key === active ? 'on' : ''} aria-current={p.key === active ? 'page' : undefined}>
            {p.label}
          </a>
        ))}
      </nav>
      <button
        className="lang-btn"
        onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
        aria-label={lang === 'en' ? '切换到中文' : 'Switch to English'}
        title={lang === 'en' ? '切换到中文' : 'Switch to English'}
      >
        <span className={lang === 'zh' ? 'on' : ''}>中</span>
        <span className={lang === 'en' ? 'on' : ''}>EN</span>
      </button>
    </div>
  )
}
