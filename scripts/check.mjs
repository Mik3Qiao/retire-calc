// 快速核对：跑一次默认场景，打印税、RRSP 省税和最早退休年龄。
import { earliestRetirement, simulateLife } from '../src/calc.js'
import { incomeTax, rrspGrossForNet, taxInYear } from '../src/tax.js'

const p = {
  age: 35,
  lifeExpectancy: 85,
  tfsa: 50000,
  rrsp: 50000,
  nonreg: 100000,
  salary: 120000,
  salaryGrowth: 0.02,
  province: 'BC',
  spendWorking: 5000,
  spendRetired: 4000,
  inflation: 0.02,
  annualReturn: 0.08,
  rrspContrib: 10000,
  tfsaContrib: 7500,
}

const t0 = incomeTax(p.salary, p.province)
const t1 = incomeTax(p.salary, p.province, { deduction: 10000 })
console.log('net no RRSP', Math.round(t0.net), 'with $10K RRSP', Math.round(t1.net), 'saved', Math.round(t1.net - t0.net))

const g = rrspGrossForNet(60000, 'BC', 1)
const back = taxInYear(g, 'BC', 1, { employment: false }).net
console.log('RRSP gross for $60K net', Math.round(g), 'check net', Math.round(back))

const e = earliestRetirement(p)
const r = e.row
console.log('earliest', e.age, 'total', Math.round(r.total), { tfsa: Math.round(r.tfsa), rrsp: Math.round(r.rrsp), nonreg: Math.round(r.nonreg) })
console.log('first retired year', (({ fromNonreg, rrspGross, rrspTax, fromTfsa }) => ({ fromNonreg, rrspGross, rrspTax, fromTfsa }))(e.sim.rows.find((x) => x.age === e.age)))

const before = simulateLife({ ...p, retireAge: e.age - 1 })
console.log('one year earlier runs out at', before.runOutAge)
console.log('year0', (({ rrspC, tfsaC, toNonreg, taxSaved }) => ({ rrspC, tfsaC, toNonreg, taxSaved }))(e.sim.rows[0]))
