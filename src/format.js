// 输入框里显示的简写：20000 → 20K，7500 → 7.5K，1250000 → 1.25M
export function compact(n) {
  const a = Math.abs(n)
  const trim = (x) => String(parseFloat(x.toFixed(2)))
  if (a >= 1e6) return `${trim(n / 1e6)}M`
  if (a >= 1e3) return `${trim(n / 1e3)}K`
  return String(n)
}

// 把输入的文字变成数字：认得 20000、20k、1.5m、$20,000。认不出来（比如空的）就返回 null。
export function parseAmount(text) {
  const s = String(text).trim().replace(/[$,\s]/g, '').toLowerCase()
  const m = s.match(/^(-?\d*\.?\d+)([km]?)$/)
  if (!m) return null
  const mult = m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1
  return Number(m[1]) * mult
}
