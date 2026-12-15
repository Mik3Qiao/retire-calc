// 测一下最早退休年龄搜索要多久（每拖一次滑块都会跑）。
import { earliestRetirement } from '../src/calc.js'

const p = {
  age: 25, lifeExpectancy: 95, tfsa: 0, rrsp: 0, nonreg: 0, salary: 60000, salaryGrowth: 0.02,
  province: 'ON', spendWorking: 3000, spendRetired: 4000, inflation: 0.02, annualReturn: 0.05,
  rrspContrib: 5000, tfsaContrib: 7500,
}
const t = performance.now()
const e = earliestRetirement(p)
console.log('worst-ish case ms', Math.round(performance.now() - t), 'earliest', e?.age)
