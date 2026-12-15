import { useState } from 'react'
import { compact, parseAmount } from './format.js'

// 数字输入框：不在编辑时显示 20K / 1.5M；编辑时显示原数字；认得 20k、$20,000；清空不会补 0。
export default function NumberInput({ value, onChange, money = false, className }) {
  const [text, setText] = useState(null) // null = 没在编辑
  const shown = text ?? (money ? compact(value) : String(value))
  return (
    <input
      className={className}
      type="text"
      inputMode="decimal"
      value={shown}
      onFocus={(e) => {
        setText(String(value))
        const el = e.target
        requestAnimationFrame(() => el.select())
      }}
      onChange={(e) => {
        setText(e.target.value)
        const n = parseAmount(e.target.value)
        if (n !== null) onChange(n)
      }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
