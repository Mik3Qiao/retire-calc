import { netIncomeInYear } from './tax.js'

// 按月计算：每月月初取钱，取款额随通胀每月增长，余额按月复利。
function monthlyRates(inflation, annualReturn) {
  return {
    im: Math.pow(1 + inflation, 1 / 12) - 1,
    rm: Math.pow(1 + annualReturn, 1 / 12) - 1,
  }
}

// 从现在起退休，到 lifeExpectancy 正好用完，需要多少本金。
// 每月月初取钱；每月花费在一年内不变，每年按通胀上调一次（和 simulateLife 一致）。
// PV = M * a * Σ_{y=0}^{Y-1} g^y，a 是一年 12 个月期初年金系数，g = (1+通胀)/(1+回报)
export function requiredSavings({ monthlySpend, age, lifeExpectancy, inflation, annualReturn }) {
  const years = Math.max(0, Math.round(lifeExpectancy - age))
  const { rm } = monthlyRates(inflation, annualReturn)
  let a = 0
  for (let m = 0; m < 12; m++) a += Math.pow(1 + rm, -m)
  const g = (1 + inflation) / (1 + annualReturn)
  const yearly = Math.abs(g - 1) < 1e-12 ? years : (1 - Math.pow(g, years)) / (1 - g)
  return { total: monthlySpend * a * yearly, months: years * 12 }
}

// 整个人生的逐月模拟：retireAge 之前工作存钱，之后只取钱。
// 花费分两段（都是今天的钱）：spendWorking 退休前每月，spendRetired 退休后每月。
// 返回逐年数据（每年年初的余额等）。
export function simulateLife(p) {
  const { age, lifeExpectancy, savings, salary, salaryGrowth, province, spendWorking, spendRetired, inflation, annualReturn, retireAge } = p
  const { rm } = monthlyRates(inflation, annualReturn)
  const years = Math.max(0, Math.round(lifeExpectancy - age))
  const rows = []
  let balance = savings
  let runOutAge = null

  for (let y = 0; y < years; y++) {
    const curAge = age + y
    const infl = Math.pow(1 + inflation, y)
    const working = curAge < retireAge
    const gross = working ? salary * Math.pow(1 + salaryGrowth, y) : 0
    const net = working ? netIncomeInYear(gross, province, infl) : 0
    const spendMonthly = (working ? spendWorking : spendRetired) * infl // 当年每月花费（按年上调）
    // 如果这一年开始退休，需要多少本金（按退休后的花费算）
    const required = requiredSavings({ monthlySpend: spendRetired * infl, age: curAge, lifeExpectancy, inflation, annualReturn }).total
    const row = { age: curAge, balance: Math.max(0, balance), required, working, gross, net, spendMonthly, saved: 0 }

    for (let m = 0; m < 12; m++) {
      const flow = net / 12 - spendMonthly
      balance += flow
      row.saved += flow
      // 工作期间余额可以暂时为负（相当于欠钱），只在退休后判断钱是否用完
      if (!working && balance < -1e-6 && runOutAge === null) runOutAge = curAge + m / 12
      balance = balance > 0 ? balance * (1 + rm) : balance
    }
    rows.push(row)
  }
  rows.push({ age: age + years, balance: Math.max(0, balance), required: 0, working: false, gross: 0, net: 0, spendMonthly: 0, saved: 0 })
  return { rows, endBalance: balance, runOutAge }
}

// 找最早可以退休的年龄：从那一年起不再工作，钱也能撑到 lifeExpectancy。
export function earliestRetirement(p) {
  const last = Math.round(p.lifeExpectancy) - 1
  for (let r = Math.round(p.age); r <= last; r++) {
    const sim = simulateLife({ ...p, retireAge: r })
    if (sim.runOutAge === null) {
      const row = sim.rows.find((x) => x.age === r)
      return { age: r, balanceAtRetire: row.balance, sim }
    }
  }
  return null
}
