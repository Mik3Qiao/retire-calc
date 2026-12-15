// 简单模式核对：不算工资，每年直接存；和详细模式在"存的钱一样"时结果应接近。
import { earliestRetirement, simulateLife } from '../src/calc.js'

const base = {
  age: 35, lifeExpectancy: 85, tfsa: 50000, rrsp: 50000, nonreg: 100000,
  salary: 120000, salaryGrowth: 0.02, province: 'BC', spendWorking: 5000, spendRetired: 4000,
  inflation: 0.02, annualReturn: 0.08, rrspContrib: 10000, tfsaContrib: 7500,
}

const detailed = earliestRetirement(base)
const y0 = detailed.sim.rows[0]
console.log('detailed: earliest', detailed.age, 'year0 contribs', Math.round(y0.rrspC), Math.round(y0.tfsaC), Math.round(y0.toNonreg))

// 简单模式填和详细模式第一年一样的数（之后都随通胀涨；详细模式里工资涨幅=通胀，所以应几乎一样）
const simple = earliestRetirement({ ...base, mode: 'simple', nonregContrib: y0.toNonreg })
console.log('simple:   earliest', simple.age, 'total at retire', Math.round(simple.row.total), 'vs detailed', Math.round(detailed.row.total))

// 上限：简单模式里填超过上限的 RRSP / TFSA 会被截住
const capped = simulateLife({ ...base, mode: 'simple', rrspContrib: 50000, tfsaContrib: 20000, nonregContrib: 0, retireAge: 60 })
console.log('caps year0', Math.round(capped.rows[0].rrspC), Math.round(capped.rows[0].tfsaC), 'year1', Math.round(capped.rows[1].rrspC), Math.round(capped.rows[1].tfsaC))
