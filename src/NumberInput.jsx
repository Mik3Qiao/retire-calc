import { useState } from 'react'
import { compact, parseAmount } from './format.js'

// 数字输入框：不在编辑时显示 20K / 1.5M；编辑时显示原数字；认得 20k、$20,000；清空不会补 0。
// allowEmpty：清空时把值设成 null（表示"没填"），而不是保留上一个数。
export default function NumberInput({ value, onChange, money = false, className, placeholder, allowEmpty = false }) {
  const [text, setText] = useState(null) // null = 没在编辑
  const formatted = value == null ? '' : money ? compact(value) : String(value)
  const shown = text ?? formatted
  return (
    <input
      className={className}
      type="text"
      inputMode="decimal"
      value={shown}
      placeholder={placeholder}
      onFocus={(e) => {
        setText(value == null ? '' : String(value))
        const el = e.target
        requestAnimationFrame(() => el.select())
      }}
      onChange={(e) => {
        setText(e.target.value)
        if (allowEmpty && !e.target.value.trim()) return onChange(null)
        const n = parseAmount(e.target.value)
        if (n !== null) onChange(n)
      }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
