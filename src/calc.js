import { RRSP_LIMIT, RRSP_RATE, TFSA_LIMIT, rrspGrossForNet, taxInYear } from './tax.js'

// 第 0 年 = START_YEAR（2027）。所有"今天的钱"按通胀每年上调一次。
// 三个账户：TFSA（免税）、RRSP（供款抵税，取出交税）、普通账户（按不交税简化）。

function monthlyRate(annualReturn) {
  return Math.pow(1 + annualReturn, 1 / 12) - 1
}

// 从现在退休，钱全在免税账户里，到 lifeExpectancy 正好用完要多少。
// 每月月初取钱；每月花费一年内不变，每年按通胀上调一次。
export function requiredSavings({ monthlySpend, age, lifeExpectancy, inflation, annualReturn }) {
  const years = Math.max(0, Math.round(lifeExpectancy - age))
  const rm = monthlyRate(annualReturn)
  let a = 0
  for (let m = 0; m < 12; m++) a += Math.pow(1 + rm, -m)
  const g = (1 + inflation) / (1 + annualReturn)
  const yearly = Math.abs(g - 1) < 1e-12 ? years : (1 - Math.pow(g, years)) / (1 - g)
  return { total: monthlySpend * a * yearly, months: years * 12 }
}

// 当年的 TFSA 上限：从 $7,500 起随通胀涨，取整到 $500（CRA 的做法）
export function tfsaLimitInYear(y, inflation) {
  return Math.round((TFSA_LIMIT * Math.pow(1 + inflation, y)) / 500) * 500
}

// 当年能放进 RRSP 的上限：上一年工资的 18%，不超过当年的上限
export function rrspRoomInYear(prevGross, y, inflation) {
  return Math.min(RRSP_RATE * prevGross, RRSP_LIMIT * Math.pow(1 + inflation, y))
}

// 逐年规划、逐月复利的一生模拟。
export function simulateLife(p) {
  const {
    age, lifeExpectancy, salary, salaryGrowth, province,
    spendWorking, spendRetired, inflation, annualReturn, retireAge,
    rrspContrib, tfsaContrib,
  } = p
  const rm = monthlyRate(annualReturn)
  const years = Math.max(0, Math.round(lifeExpectancy - age))
  const bal = { tfsa: p.tfsa, rrsp: p.rrsp, nonreg: p.nonreg }
  const rows = []
  let runOutAge = null
  let prevGross = salary

  const snapshot = () => ({ tfsa: Math.max(0, bal.tfsa), rrsp: Math.max(0, bal.rrsp), nonreg: bal.nonreg })

  for (let y = 0; y < years; y++) {
    const curAge = age + y
    const infl = Math.pow(1 + inflation, y)
    const working = curAge < retireAge
    // 算"还差多少"时用：在某一年年初往普通账户里多放一笔钱
    if (p.extraAt && p.extraAt.age === curAge) bal.nonreg += p.extraAt.amount
    // infl：当年的钱 ÷ infl = 今天的钱（提示框里换算用）
    const row = { age: curAge, y, working, infl, ...snapshot(), spendMonthly: 0 }
    const flow = { tfsa: 0, rrsp: 0, nonreg: 0 } // 当年每个账户的进出（正 = 存入）

    if (working && p.mode === 'simple') {
      // 简单模式：不算工资和税，直接按填的数每年存（今天的钱，随通胀涨）。RRSP / TFSA 仍然不超过当年上限
      const rrspC = Math.min(rrspContrib * infl, RRSP_LIMIT * infl)
      const tfsaC = Math.min(tfsaContrib * infl, tfsaLimitInYear(y, inflation))
      const nonregC = (p.nonregContrib || 0) * infl
      flow.rrsp = rrspC
      flow.tfsa = tfsaC
      flow.nonreg = nonregC
      Object.assign(row, {
        rrspC, tfsaC, toNonreg: nonregC, spendMonthly: 0,
        rrspCapped: rrspC < rrspContrib * infl - 1, tfsaCapped: tfsaC < tfsaContrib * infl - 1,
      })
    } else if (working) {
      const gross = salary * Math.pow(1 + salaryGrowth, y)
      const spend = spendWorking * 12 * infl
      let rrspC = Math.min(rrspContrib * infl, rrspRoomInYear(prevGross, y, inflation))
      let tax = taxInYear(gross, province, infl, { deduction: rrspC })
      let free = tax.net - spend
      if (free < rrspC) {
        // 钱不够存这么多 RRSP，就少存一点
        rrspC = Math.max(0, free)
        tax = taxInYear(gross, province, infl, { deduction: rrspC })
        free = tax.net - spend
      }
      const tfsaC = Math.min(tfsaContrib * infl, tfsaLimitInYear(y, inflation), Math.max(0, free - rrspC))
      const noRrsp = taxInYear(gross, province, infl)
      flow.rrsp = rrspC
      flow.tfsa = tfsaC
      flow.nonreg = free - rrspC - tfsaC
      Object.assign(row, {
        gross, net: tax.net, spendMonthly: spend / 12, rrspC, tfsaC, toNonreg: flow.nonreg,
        taxSaved: tax.net - noRrsp.net, rrspCapped: rrspC < rrspContrib * infl - 1, tfsaCapped: tfsaC < tfsaContrib * infl - 1,
      })
      prevGross = gross
    } else {
      // 退休：先用普通账户，再取 RRSP（要交税），最后用 TFSA
      const need = spendRetired * 12 * infl
      const fromNonreg = Math.min(need, Math.max(0, bal.nonreg))
      let rem = need - fromNonreg
      const rrspGross = rrspGrossCapped(rem, bal.rrsp, province, infl)
      const rrspNet = rrspGross > 0 ? taxInYear(rrspGross, province, infl, { employment: false }).net : 0
      rem = Math.max(0, rem - rrspNet)
      const fromTfsa = Math.min(rem, Math.max(0, bal.tfsa))
      const short = rem - fromTfsa
      if (short > 1 && runOutAge === null) runOutAge = curAge + (1 - short / need)
      flow.nonreg = -fromNonreg
      flow.rrsp = -rrspGross
      flow.tfsa = -fromTfsa
      Object.assign(row, {
        spendMonthly: need / 12, fromNonreg, rrspGross, rrspTax: rrspGross - rrspNet, fromTfsa, short,
      })
    }

    // 一年分 12 个月：月初存入/取出，然后复利
    for (let m = 0; m < 12; m++) {
      for (const k of ['tfsa', 'rrsp', 'nonreg']) {
        bal[k] += flow[k] / 12
        if (k !== 'nonreg') bal[k] = Math.max(0, bal[k])
        if (bal[k] > 0) bal[k] *= 1 + rm
      }
    }
    row.total = row.tfsa + row.rrsp + row.nonreg
    rows.push(row)
  }
  const end = { age: age + years, y: years, working: false, infl: Math.pow(1 + inflation, years), ...snapshot(), spendMonthly: 0 }
  end.total = end.tfsa + end.rrsp + end.nonreg
  rows.push(end)
  return { rows, runOutAge }
}

function rrspGrossCapped(wantNet, rrspBalance, province, infl) {
  if (wantNet <= 0 || rrspBalance <= 0) return 0
  return Math.min(rrspBalance, rrspGrossForNet(wantNet, province, infl))
}

// 找出让 ok(x) 成立的最小 x（x 越大越容易成立），精确到 $1
function smallestAmount(ok) {
  if (ok(0)) return 0
  let hi = 100000
  while (!ok(hi)) {
    hi *= 2
    if (hi > 1e12) return null
  }
  let lo = 0
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2
    if (ok(mid)) hi = mid
    else lo = mid
  }
  return Math.ceil(hi)
}

// 想在 retireAge 退休但钱不够时，差多少：
// now：今天一次性多存多少；atRetire：到退休那年年初还要多准备多少（当年的钱）
export function shortfall(p, retireAge) {
  const enough = (q) => simulateLife({ ...q, retireAge }).runOutAge === null
  if (enough(p)) return null
  return {
    now: smallestAmount((x) => enough({ ...p, nonreg: p.nonreg + x })),
    atRetire: smallestAmount((x) => enough({ ...p, extraAt: { age: retireAge, amount: x } })),
  }
}

// 保本的每月花费（今天的钱）：退休后每月最多花多少，到 lifeExpectancy 时本金扣掉通胀后
// 还不少于退休那年的本金。和页面用同一套模拟，所以 RRSP 取钱的税和取钱顺序都算在内。
export function breakevenSpend(p, retireAge) {
  if (retireAge >= p.lifeExpectancy) return null
  const run = (s) => simulateLife({ ...p, spendRetired: s, retireAge })
  const real = (row) => row.total / (row.infl ?? Math.pow(1 + p.inflation, row.y))
  const start = run(0).rows.find((r) => r.age === retireAge)
  if (!start || start.total <= 0) return { monthly: 0, startReal: 0 }
  const target = real(start)
  const ok = (s) => {
    const sim = run(s)
    return sim.runOutAge === null && real(sim.rows.at(-1)) >= target
  }
  // 上限：先按"真实回报 × 本金"估一个，不够就翻倍
  const realRate = (1 + p.annualReturn) / (1 + p.inflation) - 1
  let hi = Math.max(100, (target * Math.max(realRate, 0.01)) / 12) * 2
  while (ok(hi) && hi < 1e9) hi *= 2
  let lo = 0
  if (!ok(lo)) return { monthly: 0, startReal: target }
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2
    if (ok(mid)) lo = mid
    else hi = mid
  }
  return { monthly: Math.floor(lo), startReal: target, realRate }
}

// 最早可以退休的年龄：从那一年起不再工作，钱也能撑到 lifeExpectancy。
export function earliestRetirement(p) {
  const last = Math.round(p.lifeExpectancy) - 1
  for (let r = Math.round(p.age); r <= last; r++) {
    const sim = simulateLife({ ...p, retireAge: r })
    if (sim.runOutAge === null) {
      return { age: r, row: sim.rows.find((x) => x.age === r), sim }
    }
  }
  return null
}
