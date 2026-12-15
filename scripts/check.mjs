// 快速核对：跑一次默认场景，打印最早退休年龄和那时的本金。
import { earliestRetirement, simulateLife } from '../src/calc.js'
import { incomeTax } from '../src/tax.js'

const p = {
  age: 35,
  lifeExpectancy: 85,
  savings: 200000,
  salary: 120000,
  salaryGrowth: 0.02,
  province: 'BC',
  spendWorking: 5000,
  spendRetired: 4000,
  inflation: 0.02,
  annualReturn: 0.08,
}

const tax = incomeTax(p.salary, p.province)
console.log('net', Math.round(tax.net), 'avg', (tax.avgRate * 100).toFixed(1) + '%')

const e = earliestRetirement(p)
console.log('earliest', e.age, 'balance', Math.round(e.balanceAtRetire), 'today$', Math.round(e.balanceAtRetire / 1.02 ** (e.age - p.age)))

const before = simulateLife({ ...p, retireAge: e.age - 1 })
console.log('one year earlier runs out at', before.runOutAge)
