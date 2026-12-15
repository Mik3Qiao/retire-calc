// 核对输入框的解析和简写显示。
import { compact, parseAmount } from '../src/format.js'

const parse = ['', '0', '5000', '05000', '20k', '20K', '7.5k', '1.25m', '$20,000', ' 200 000 ', '2.5', 'abc', 'k']
for (const s of parse) console.log(JSON.stringify(s), '->', parseAmount(s))
for (const n of [0, 950, 7500, 20000, 200000, 1250000, 35390]) console.log(n, '=>', compact(n))
