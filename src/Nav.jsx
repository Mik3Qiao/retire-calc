// 两个页面顶部共用的切换栏
const PAGES = [
  { href: './', label: '退休计算器', key: 'retire' },
  { href: './backtest.html', label: '股票回测', key: 'backtest' },
]

export default function Nav({ active }) {
  return (
    <nav className="topnav">
      {PAGES.map((p) => (
        <a key={p.key} href={p.href} className={p.key === active ? 'on' : ''} aria-current={p.key === active ? 'page' : undefined}>
          {p.label}
        </a>
      ))}
    </nav>
  )
}
