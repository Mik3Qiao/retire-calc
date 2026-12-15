// 核对"还差多少"：补上算出来的钱刚好够，少 $100 就不够。
import { earliestRetirement, shortfall, simulateLife } from '../src/calc.js'

const p = {
  age: 30, lifeExpectancy: 85, tfsa: 97000, rrsp: 74000, nonreg: 220000,
  salary: 120000, salaryGrowth: 0.02, province: 'BC', spendWorking: 5000, spendRetired: 20000,
  inflation: 0.02, annualReturn: 0.08, rrspContrib: 10000, tfsaContrib: 7500, nonregContrib: 10000, mode: 'simple',
}
console.log('earliest', earliestRetirement(p)?.age)

for (const R of [40, 50, 57]) {
  const t = performance.now()
  const g = shortfall(p, R)
  const ms = (performance.now() - t).toFixed(0)
  const ok = (q) => simulateLife({ ...q, retireAge: R }).runOutAge === null
  const checks = [
    ok({ ...p, nonreg: p.nonreg + g.now }),
    !ok({ ...p, nonreg: p.nonreg + g.now - 100 }),
    ok({ ...p, extraAt: { age: R, amount: g.atRetire } }),
    !ok({ ...p, extraAt: { age: R, amount: g.atRetire - 100 } }),
  ]
  const today = g.atRetire / 1.02 ** (R - p.age)
  console.log(`retire ${R}: now +$${g.now.toLocaleString()} | at ${R} +$${g.atRetire.toLocaleString()} (today $${Math.round(today).toLocaleString()}) | checks ${checks.join(',')} | ${ms}ms`)
}
console.log('enough case (retire 60, after earliest 58) ->', shortfall(p, 60))
