// 2026 加拿大个人所得税估算（工资收入，单身，不含 RRSP 等其他抵扣）。
// 来源：CRA 2026 税率表、Revenu Québec 2026 税率表、TaxTips.ca 2026 基本免税额、
// CRA 2026 CPP/EI 参数。之后的年份假设税档随通胀上调。

export const TAX_YEAR = 2026

// 计划从明年开始算。2027 年上限来自 CRA：TFSA $7,500，RRSP $35,390（上一年工资的 18%，不超过这个数）。
export const START_YEAR = 2027
export const TFSA_LIMIT = 7500
export const RRSP_LIMIT = 35390
export const RRSP_RATE = 0.18

const FEDERAL = {
  brackets: [
    [58523, 0.14],
    [117045, 0.205],
    [181440, 0.26],
    [258482, 0.29],
    [Infinity, 0.33],
  ],
  bpaMax: 16452,
  bpaMin: 14829,
  employmentAmount: 1501,
}

export const PROVINCES = {
  BC: { name: 'British Columbia', bpa: 13216, brackets: [[50363, 0.056], [100728, 0.077], [115648, 0.105], [140430, 0.1229], [190405, 0.147], [265545, 0.168], [Infinity, 0.205]] },
  AB: { name: 'Alberta', bpa: 22769, brackets: [[61200, 0.08], [154259, 0.1], [185111, 0.12], [246813, 0.13], [370220, 0.14], [Infinity, 0.15]] },
  SK: { name: 'Saskatchewan', bpa: 20381, brackets: [[54532, 0.105], [155805, 0.125], [Infinity, 0.145]] },
  MB: { name: 'Manitoba', bpa: 15780, brackets: [[47564, 0.108], [101200, 0.1275], [Infinity, 0.174]] },
  ON: { name: 'Ontario', bpa: 12989, brackets: [[53891, 0.0505], [107785, 0.0915], [150000, 0.1116], [220000, 0.1216], [Infinity, 0.1316]] },
  QC: { name: 'Quebec', bpa: 18952, brackets: [[54345, 0.14], [108680, 0.19], [132245, 0.24], [Infinity, 0.2575]] },
  NB: { name: 'New Brunswick', bpa: 13664, brackets: [[52333, 0.094], [104666, 0.14], [193861, 0.16], [Infinity, 0.195]] },
  NS: { name: 'Nova Scotia', bpa: 11932, brackets: [[30995, 0.0879], [61991, 0.1495], [97417, 0.1667], [157124, 0.175], [Infinity, 0.21]] },
  PE: { name: 'Prince Edward Island', bpa: 15000, brackets: [[33928, 0.095], [65820, 0.1347], [106890, 0.166], [142520, 0.1762], [200000, 0.19], [Infinity, 0.2]] },
  NL: { name: 'Newfoundland and Labrador', bpa: 11188, brackets: [[44678, 0.087], [89354, 0.145], [159528, 0.158], [223340, 0.178], [285319, 0.198], [570638, 0.208], [1141275, 0.213], [Infinity, 0.218]] },
  YT: { name: 'Yukon', bpa: 16452, brackets: [[58523, 0.064], [117045, 0.09], [181440, 0.109], [500000, 0.128], [Infinity, 0.15]] },
  NT: { name: 'Northwest Territories', bpa: 18198, brackets: [[53003, 0.059], [106009, 0.086], [172346, 0.122], [Infinity, 0.1405]] },
  NU: { name: 'Nunavut', bpa: 19659, brackets: [[55801, 0.04], [111602, 0.07], [181439, 0.09], [Infinity, 0.115]] },
}

function bracketTax(income, brackets) {
  let tax = 0
  let lower = 0
  for (const [upper, rate] of brackets) {
    if (income <= lower) break
    tax += (Math.min(income, upper) - lower) * rate
    lower = upper
  }
  return tax
}

// 工资上的 CPP/QPP、EI、QPIP（员工部分）
function payroll(gross, prov) {
  const qc = prov === 'QC'
  const ympe = 74600
  const yampe = 85000
  const baseRate = qc ? 0.063 : 0.0595
  const pension = Math.max(0, Math.min(gross, ympe) - 3500) * baseRate
  const pension2 = Math.max(0, Math.min(gross, yampe) - ympe) * 0.04
  // CPP 中 1% 的"增强部分"和 CPP2 是收入扣除，其余是税收抵免
  const enhanced = pension * (0.01 / baseRate)
  const ei = Math.min(gross, 68900) * (qc ? 0.013 : 0.0163)
  const qpip = qc ? Math.min(gross, 103000) * 0.0043 : 0
  return { pension, pension2, enhanced, ei, qpip }
}

function ontarioExtras(basicTax, taxable) {
  const surtax = 0.2 * Math.max(0, basicTax - 5818) + 0.36 * Math.max(0, basicTax - 7446)
  const t = taxable
  let health = 0
  if (t > 200000) health = Math.min(900, 750 + 0.25 * (t - 200000))
  else if (t > 72000) health = Math.min(750, 600 + 0.25 * (t - 72000))
  else if (t > 48000) health = Math.min(600, 450 + 0.25 * (t - 48000))
  else if (t > 36000) health = Math.min(450, 300 + 0.06 * (t - 36000))
  else if (t > 20000) health = Math.min(300, 0.06 * (t - 20000))
  return surtax + health
}

// 按 2026 年的规则算一年的税。
// deduction：从应税收入里减掉的钱（RRSP 供款）。
// employment=false：不是工资（比如退休后从 RRSP 取钱），没有 CPP/EI，也没有工作抵免。
export function incomeTax(gross, prov, { deduction = 0, employment = true } = {}) {
  const p = PROVINCES[prov]
  if (!p || gross <= 0) {
    return { gross: Math.max(0, gross), taxable: 0, federal: 0, provincial: 0, pension: 0, ei: 0, net: Math.max(0, gross), avgRate: 0 }
  }
  const pr = employment ? payroll(gross, prov) : { pension: 0, pension2: 0, enhanced: 0, ei: 0, qpip: 0 }
  const taxable = Math.max(0, gross - pr.enhanced - pr.pension2 - deduction)
  const creditBase = pr.pension - pr.enhanced + pr.ei + pr.qpip

  // 联邦
  const f = FEDERAL
  const lo = f.brackets[2][0]
  const hi = f.brackets[3][0]
  const bpa = taxable <= lo ? f.bpaMax : taxable >= hi ? f.bpaMin : f.bpaMax - ((taxable - lo) / (hi - lo)) * (f.bpaMax - f.bpaMin)
  const fedCredits = 0.14 * (bpa + creditBase + (employment ? Math.min(f.employmentAmount, gross) : 0))
  let federal = Math.max(0, bracketTax(taxable, f.brackets) - fedCredits)
  if (prov === 'QC') federal *= 1 - 0.165 // 魁北克联邦减免

  // 省
  const low = p.brackets[0][1]
  const provCredits = low * (p.bpa + (prov === 'QC' ? 0 : creditBase))
  let provincial = Math.max(0, bracketTax(taxable, p.brackets) - provCredits)
  if (prov === 'ON') provincial += ontarioExtras(provincial, taxable)

  const pension = pr.pension + pr.pension2
  const ei = pr.ei + pr.qpip
  const net = gross - federal - provincial - pension - ei
  return { gross, taxable, federal, provincial, pension, ei, net, avgRate: (gross - net) / gross }
}

// 未来某年的税：假设税档随通胀上调，所以先折回 2026 年的钱算，再换回当年的钱。
export function taxInYear(gross, prov, inflationFactor, { deduction = 0, employment = true } = {}) {
  const r = incomeTax(gross / inflationFactor, prov, { deduction: deduction / inflationFactor, employment })
  const k = inflationFactor
  return { ...r, gross, taxable: r.taxable * k, federal: r.federal * k, provincial: r.provincial * k, pension: r.pension * k, ei: r.ei * k, net: r.net * k }
}

// 退休后想从 RRSP 拿到 wantNet 税后的钱，要取出多少（税前）。用二分法反推。
export function rrspGrossForNet(wantNet, prov, inflationFactor) {
  if (wantNet <= 0) return 0
  const net = (g) => taxInYear(g, prov, inflationFactor, { employment: false }).net
  let lo = wantNet
  let hi = wantNet * 2.5
  while (net(hi) < wantNet) hi *= 2
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2
    if (net(mid) < wantNet) lo = mid
    else hi = mid
  }
  return hi
}
