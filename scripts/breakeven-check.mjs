// 核对保本花费：花这么多，85/90 岁时的真实本金约等于退休时；多花 $50 就开始缩水。
import { breakevenSpend, simulateLife } from '../src/calc.js'

const realTotal = (row) => row.total / row.infl
const cases = [
  { name: 'all TFSA (no tax)', p: { tfsa: 1000000, rrsp: 0, nonreg: 0 } },
  { name: 'screenshot mix', p: { tfsa: 98500, rrsp: 77000, nonreg: 225000 } },
  { name: 'all RRSP (taxed)', p: { tfsa: 0, rrsp: 1000000, nonreg: 0 } },
]
const base = {
  age: 30, lifeExpectancy: 90, salary: 0, salaryGrowth: 0.02, province: 'BC', spendWorking: 0, spendRetired: 10000,
  inflation: 0.02, annualReturn: 0.08, rrspContrib: 10000, tfsaContrib: 7500, nonregContrib: 22500, mode: 'simple',
}

for (const c of cases) {
  const p = { ...base, ...c.p }
  for (const R of [30, 50]) {
    const t = performance.now()
    const be = breakevenSpend(p, R)
    const ms = (performance.now() - t).toFixed(0)
    const at = (s) => {
      const sim = simulateLife({ ...p, spendRetired: s, retireAge: R })
      return { start: realTotal(sim.rows.find((r) => r.age === R)), end: realTotal(sim.rows.at(-1)) }
    }
    const a = at(be.monthly)
    const b = at(be.monthly + 50)
    // 没有税的情况可以用公式对照：本金 × 真实回报 ÷ 12（按月初取钱会略低一点）
    const formula = (be.startReal * be.realRate) / 12
    console.log(
      `${c.name.padEnd(18)} retire ${R}: breakeven $${be.monthly.toLocaleString()}/mo today | start real $${Math.round(a.start).toLocaleString()} end real $${Math.round(a.end).toLocaleString()} | +$50 end $${Math.round(b.end).toLocaleString()} | formula ~$${Math.round(formula).toLocaleString()} | ${ms}ms`,
    )
  }
}
